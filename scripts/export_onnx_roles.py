"""Export RoleNet with an experimental role head to ONNX, quantize to int8, and check parity against torch on held-out PDFs."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import torch
from onnxruntime.quantization import QuantType, quantize_dynamic

from eval_agami import BASE
from openbooks.core.params import Params
from openbooks.statements.encoder import MAXLEN, NOT_MONEY, tensors, windows
from openbooks.statements.pdf_front import read_words
from openbooks.statements.roles import RoleModel

INPUTS = ["W", "S", "X", "pad", "R", "H"]
HELD_OUT_FILES = 8


def export(net, sample, path):
    torch.onnx.export(net, sample, str(path), input_names=INPUTS, output_names=["role_logits", "type_logits"],
                      opset_version=17, dynamo=False)


def window_inputs(files):
    for path in files:
        pages, _ = read_words(path, Params(ocr=False))
        words = [word for page in pages for word in page]
        for group in windows(words):
            yield tensors(words, group, torch.device("cpu"))


def padded(batch):
    tokens = batch[0].shape[1]
    fill = (0, 0, 0, True, NOT_MONEY, 0)
    out = []
    for tensor, value in zip(batch, fill):
        tensor = tensor.cpu()
        shape = (1, MAXLEN - tokens, *tensor.shape[2:])
        if tensor.ndim == 3 and value == NOT_MONEY:
            extra = torch.zeros(shape, dtype=tensor.dtype)
            extra[..., 0] = NOT_MONEY
        else:
            extra = torch.full(shape, value, dtype=tensor.dtype)
        out.append(torch.cat([tensor, extra], dim=1))
    return tuple(out)


def export_dynamic(net, sample, path):
    fastpath = torch.backends.mha.get_fastpath_enabled()
    try:
        torch.backends.mha.set_fastpath_enabled(False)
        tokens = torch.export.Dim("tokens", min=2, max=MAXLEN)
        torch.onnx.export(net, sample, str(path), input_names=INPUTS, output_names=["role_logits", "type_logits"],
                          dynamic_shapes=tuple({1: tokens} for _ in INPUTS), opset_version=18,
                          dynamo=True, external_data=False, verbose=False)
    finally:
        torch.backends.mha.set_fastpath_enabled(fastpath)


def synthetic_window():
    return (
        torch.tensor([[0, 1]], dtype=torch.int64),
        torch.tensor([[0, 1]], dtype=torch.int64),
        torch.tensor([[[0, 0, 100, 100], [100, 100, 200, 200]]], dtype=torch.int64),
        torch.tensor([[False, False]], dtype=torch.bool),
        torch.tensor([[[NOT_MONEY, 0], [NOT_MONEY, 0]]], dtype=torch.int64),
        torch.zeros((1, 2, 3), dtype=torch.int64),
    )


def parity_batches(net, session, model, batches):
    compared = 0
    reports = [{"argmax_equal": 0, "sets_equal": 0, "max_abs_logit_diff": 0.0} for _ in range(2)]
    for batch in batches:
        with torch.no_grad():
            references = net(*batch)
        length = batch[0].shape[1]
        produced = session.run(None, {name: value.numpy() for name, value in zip(INPUTS, batch)})
        compared += length
        for stats, expected, actual, calibrator in zip(reports, references, produced,
                                                         (model.role_cal, model.type_cal)):
            reference = expected[0].numpy()
            result = actual[0][:length]
            stats["argmax_equal"] += int((reference.argmax(axis=1) == result.argmax(axis=1)).sum())
            stats["sets_equal"] += sum(a == b for a, b in zip(calibrator.sets(reference), calibrator.sets(result)))
            stats["max_abs_logit_diff"] = max(stats["max_abs_logit_diff"], float(np.abs(reference - result).max()))
    return {"tokens": compared,
            "argmax_agreement": reports[0]["argmax_equal"] / compared if compared else None,
            "max_abs_logit_diff": reports[0]["max_abs_logit_diff"],
            "role_head": reports[0], "type_head": reports[1]}


def parity(net, session, model, files, *, dynamic=False):
    compared = 0
    reports = [{"argmax_equal": 0, "sets_equal": 0, "max_abs_logit_diff": 0.0} for _ in range(2)]
    for batch in window_inputs(files):
        with torch.no_grad():
            references = net(*batch)
        length = batch[0].shape[1]
        values = batch if dynamic else padded(batch)
        produced = session.run(None, {name: value.numpy() for name, value in zip(INPUTS, values)})
        compared += length
        for stats, expected, actual, calibrator in zip(reports, references, produced, (model.role_cal, model.type_cal)):
            reference = expected[0].numpy()
            result = actual[0][:length]
            stats["argmax_equal"] += int((reference.argmax(axis=1) == result.argmax(axis=1)).sum())
            stats["sets_equal"] += sum(a == b for a, b in zip(calibrator.sets(reference), calibrator.sets(result)))
            stats["max_abs_logit_diff"] = max(stats["max_abs_logit_diff"], float(np.abs(reference - result).max()))
    return {"tokens": compared,
            "argmax_agreement": reports[0]["argmax_equal"] / compared if compared else None,
            "max_abs_logit_diff": reports[0]["max_abs_logit_diff"],
            "role_head": reports[0], "type_head": reports[1]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--head", type=Path, default=None)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--dynamic", action="store_true", help="Export a variable-length FP32 candidate using onnxscript")
    parser.add_argument("--fixtures", type=Path, nargs="+", help="Positioned native PDFs for both-head parity")
    parser.add_argument("--synthetic", action="store_true", help="Use a deterministic synthetic window without document fixtures")
    args = parser.parse_args()
    if args.dynamic and args.head is not None:
        parser.error("--dynamic exports the shipped head and its matching calibration")
    if args.synthetic and (not args.dynamic or args.fixtures):
        parser.error("--synthetic requires --dynamic and cannot be combined with --fixtures")
    model = RoleModel.load()
    if model is None:
        parser.error("Shipped model assets are required")
    net = model.net.cpu().eval()
    if args.head is not None:
        net.role.load_state_dict(torch.load(args.head, map_location="cpu"))
    files = args.fixtures or sorted((BASE / "India_Bank_Statement_Digital_Type1").glob("*.pdf"))[:HELD_OUT_FILES]
    batches = [synthetic_window()] if args.synthetic else None
    sample = batches[0] if batches else next(window_inputs(files), None)
    if sample is None:
        parser.error("No PDF words available. Supply --fixtures with native bank-statement PDFs.")
    args.out.mkdir(parents=True, exist_ok=True)
    if args.dynamic:
        path = args.out / "role-net.dynamic.onnx"
        export_dynamic(net, sample, path)
        graph = onnx.load(path)
        onnx.helper.set_model_props(graph, model.identity)
        onnx.save(graph, path)
        session = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
        report = parity_batches(net, session, model, batches) if batches is not None else parity(net, session, model, files, dynamic=True)
        report["source_model"] = model.identity
        (args.out / "onnx-dynamic-parity.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(report, indent=2))
        return int(not report["tokens"] or any(
            report[key][metric] != report["tokens"]
            for key in ("role_head", "type_head") for metric in ("argmax_equal", "sets_equal")
        ))
    fp32, int8 = args.out / "role-net.onnx", args.out / "role-net.int8.onnx"
    export(net, padded(sample), fp32)
    quantize_dynamic(str(fp32), str(int8), weight_type=QuantType.QInt8)
    report = {"fp32_bytes": fp32.stat().st_size, "int8_bytes": int8.stat().st_size}
    for label, path in (("fp32", fp32), ("int8", int8)):
        session = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
        report[label] = parity(net, session, model, files)
    (args.out / "onnx-parity.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
