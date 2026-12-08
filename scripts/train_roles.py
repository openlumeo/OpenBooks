"""Train, calibrate and evaluate the typed heads (token column role + value type) on synthetic statements.

Data: random bank-statement layouts rendered to PDF (text layer) and to scans read by OCR, every word labelled by the
cell it came from. Splits use different layout seeds: train / calibration / test (same generator) / shifted test
(font sizes, header words and date formats never seen in training). Trains a ~19M-parameter encoder FROM SCRATCH (no CORD-derived weights) on synthetic data only, saves int8 at rest, and
writes a separate candidate bundle with weights, calibration, metrics and provenance.
Real statements and real scans are not covered here: see docs/HANDOFF.md.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import inspect
import json
import math
import os
import random
import platform
import tempfile
import time
from functools import partial
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from role_candidates import sha256, split_sha256, write_json

ROOT = Path(__file__).resolve().parents[1]

from openbooks_lab.calibration_fit import ece, fit_calibrator  # noqa: E402
from openbooks.core.output import write_atomic  # noqa: E402
from openbooks.statements.calibration import Calibrator  # noqa: E402
from openbooks.statements.encoder import RoleNet, dequantize_state, h_shape, h_word, n_params, quantize_state, row_features, windows  # noqa: E402
from openbooks.statements.encoder import NB, column_heads  # noqa: E402
from openbooks_lab.golden_docs import _pdf_rows  # noqa: E402
from openbooks.statements import labels, ocr_providers, pdf_backend, pdf_words, scan_decimals  # noqa: E402
from openbooks.statements.pdf_front import read_words  # noqa: E402
from openbooks.pipeline import Params  # noqa: E402
from openbooks.statements.roles import AMOUNT, VTYPES, vtype_of  # noqa: E402
from openbooks_lab.synth import (FAMILIES, NOISY_SCAN, ROLES, SKEW_MERCHANTS, label_words, merchant_rows, random_layout,  # noqa: E402
                             render, to_scan, with_failed_rows)

RID, TID = {r: i for i, r in enumerate(ROLES)}, {t: i for i, t in enumerate(VTYPES)}
ALPHA = 0.01
PARAM_BUDGET = 25_000_000


def items_of(pages, cells) -> list[dict]:
    out = []
    for pg in pages:
        if not pg:
            continue
        roles = label_words(pg, cells)
        for idx in windows(pg):
            ws = [pg[i] for i in idx]
            clamp = lambda v: min(1000, max(0, int(v)))  # noqa: E731
            out.append({"w": [h_word(w.text) for w in ws], "s": [h_shape(w.text) for w in ws],
                        "b": [[clamp(w.x0 * 1000 / w.pw), clamp(w.y0 * 1000 / w.ph), clamp(w.x1 * 1000 / w.pw),
                               clamp(w.y1 * 1000 / w.ph)] for w in ws],
                        "y": [RID[roles[i]] for i in idx], "t": [TID[vtype_of(pg[i].text)] for i in idx]})
    return out


def split_documents(seed: int, n_text: int, n_ocr: int, shifted: bool = False, wide: bool = False,
                    family: str | None = None):
    rng = random.Random(seed)
    for k in range(n_text + n_ocr):
        rich = shifted or rng.random() < 0.6
        lay = random_layout(rng, shifted, rich, wide=wide, family=family)
        lay.has_header = rng.random() < 0.9
        rows = _pdf_rows(random.Random(seed + k), rng.randint(8, 40))
        if family == "skew":
            rows = merchant_rows(rows, rng, SKEW_MERCHANTS)
        if rich and rng.random() < 0.3:
            rows = with_failed_rows(rows, rng, rng.choice([1, 2]))
        pdf, cells = render(rows, "1000.00", lay, rng, closing=rows[-1][4])
        scan = k >= n_text
        scan_kw = NOISY_SCAN if family == "branch" else {}
        source = to_scan(pdf, rng, **scan_kw) if scan else pdf
        yield seed + k, scan, source, cells


def windowed_documents(seed: int, n_text: int, n_ocr: int, shifted: bool = False, wide: bool = False,
                       family: str | None = None, *, capture=None):
    for doc_seed, scan, source, cells in split_documents(seed, n_text, n_ocr, shifted, wide, family):
        pages, method = read_words(source, Params(ocr=True))
        if capture is not None:
            capture(doc_seed, source, method, pages, cells)
        yield items_of(pages, cells)
        k = doc_seed - seed
        if scan and (k - n_text) % 20 == 0:
            print(f"  seed {seed}: {k - n_text + 1}/{n_ocr} scans", flush=True)


def make_split(seed: int, n_text: int, n_ocr: int, shifted: bool = False, wide: bool = False,
               family: str | None = None, *, capture=None) -> list[dict]:
    """Generate ordered token windows from one synthetic statement split."""
    return [item for document in windowed_documents(seed, n_text, n_ocr, shifted, wide, family, capture=capture)
            for item in document]


def base_recipe(n_text: int, n_ocr: int) -> dict:
    scaled = max(1, n_text // 10)
    ocr_scaled = ocr_scale(n_ocr, 10)
    return {
        "train": (0, n_text, n_ocr),
        "calib": (10_000, scaled * 2, ocr_scaled * 5),
        "test": (20_000, scaled * 2, ocr_scaled * 4),
        "shifted": (30_000, scaled, ocr_scaled * 3),
    }


def make_base_splits(n_text: int, n_ocr: int, *, capture=None) -> dict:
    """Generate the shared base recipe, optionally retaining a document before windowing."""
    splits = {}
    for name, (seed, n_pdf, n_scan) in base_recipe(n_text, n_ocr).items():
        splits[name] = make_split(seed, n_pdf, n_scan, shifted=name == "shifted",
                                  capture=partial(capture, name) if capture is not None else None)
    return splits


WIDE_AUG = os.environ.get("OB_WIDE") == "1"
TEXT_TYPES = {TID["text"], TID["code"]}
_AUG = random.Random(123)


def swap_vocab(it: dict) -> tuple[list[int], list[list[int]]]:
    """Unseen-wording augmentation: consistently replace some text words in one window (header words included, also
    where they appear as column-head features) with random buckets, as a statement in another vocabulary would look.
    Money and dates keep their identity. The model then learns to lean on geometry and to doubt words it never saw."""
    p = _AUG.choice([0.3, 0.6, 1.0])
    words = {h for h, t in zip(it["w"], it["t"]) if t in TEXT_TYPES}
    mp = {h: _AUG.randrange(1, NB) for h in words if _AUG.random() < p}
    return [mp.get(h, h) for h in it["w"]], [[mp.get(h, h) for h in r] for r in it["H"]]


def collate(items: list[dict], dev, aug: bool = False):
    n = max(len(i["w"]) for i in items)
    W, S = torch.zeros(len(items), n, dtype=torch.long), torch.zeros(len(items), n, dtype=torch.long)
    X = torch.zeros(len(items), n, 4, dtype=torch.long)
    R = torch.zeros(len(items), n, 2, dtype=torch.long)
    H = torch.zeros(len(items), n, 3, dtype=torch.long)
    Y, T = torch.full((len(items), n), -100), torch.full((len(items), n), -100)
    pad = torch.ones(len(items), n, dtype=torch.bool)
    for k, it in enumerate(items):
        m = len(it["w"])
        W[k, :m], S[k, :m], X[k, :m] = torch.tensor(it["w"]), torch.tensor(it["s"]), torch.tensor(it["b"])
        if "R" not in it:
            money = [t == TID["money"] for t in it["t"]]
            it["R"], it["H"] = row_features(it["b"], money), column_heads(it["b"], it["w"], money)
        ws, hs = swap_vocab(it) if aug and _AUG.random() < 0.5 else (it["w"], it["H"])
        W[k, :m] = torch.tensor(ws)
        R[k, :m], H[k, :m] = torch.tensor(it["R"]), torch.tensor(hs)
        Y[k, :m], T[k, :m], pad[k, :m] = torch.tensor(it["y"]), torch.tensor(it["t"]), False
    return [t.to(dev) for t in (W, S, X, pad, R, H, Y, T)]


@torch.no_grad()
def logits_of(net, items, dev, bs=16):
    net.eval()
    ro, ty, yr, yt = [], [], [], []
    for i in range(0, len(items), bs):
        W, S, X, pad, R, H, Y, T = collate(items[i:i + bs], dev)
        r, t = net(W, S, X, pad, R, H)
        keep = ~pad
        ro.append(r.float()[keep].cpu().numpy())
        ty.append(t.float()[keep].cpu().numpy())
        yr.append(Y[keep].cpu().numpy())
        yt.append(T[keep].cpu().numpy())
    return np.concatenate(ro), np.concatenate(ty), np.concatenate(yr), np.concatenate(yt)


SEED = int(os.environ.get("OB_SEED", "1"))
LOSS = os.environ.get("OB_LOSS", "ce")


def task_loss(logits: torch.Tensor, y: torch.Tensor) -> torch.Tensor:
    logits, y = logits.float().reshape(-1, logits.shape[-1]), y.reshape(-1)
    if LOSS == "ls":
        return F.cross_entropy(logits, y, ignore_index=-100, label_smoothing=0.1)
    ce = F.cross_entropy(logits, y, ignore_index=-100, reduction="none")
    if LOSS.startswith("focal"):
        ce = ce * (1 - torch.exp(-ce)).pow(float(LOSS[5:]))
    return ce[y != -100].mean()


def train(train_items, dev, epochs: int, seed: int, *, batch_size: int = 16, amp: bool = True) -> RoleNet:
    torch.manual_seed(seed)
    _AUG.seed(seed)
    net = RoleNet(len(ROLES), len(VTYPES))
    net.to(dev)
    lr_enc = 3e-4
    opt = torch.optim.AdamW([{"params": net.enc.parameters(), "lr": lr_enc},
                             {"params": list(net.role.parameters()) + list(net.vtype.parameters()), "lr": 1e-3}], weight_decay=0.01)
    base = [g["lr"] for g in opt.param_groups]
    amp = amp and dev.type == "cuda"
    scaler = torch.amp.GradScaler("cuda", enabled=amp)
    rng, bs = random.Random(seed), batch_size
    total, step = epochs * math.ceil(len(train_items) / bs), 0
    for ep in range(epochs):
        net.train()
        order = list(range(len(train_items)))
        rng.shuffle(order)
        run = 0.0
        for i in range(0, len(order), bs):
            W, S, X, pad, R, H, Y, T = collate([train_items[j] for j in order[i:i + bs]], dev, aug=WIDE_AUG)
            scale = min(1.0, (step + 1) / 50) * 0.5 * (1 + math.cos(math.pi * step / total))
            for g, b in zip(opt.param_groups, base):
                g["lr"] = b * scale
            with torch.autocast("cuda", dtype=torch.float16, enabled=amp):
                r, t = net(W, S, X, pad, R, H)
            loss = task_loss(r, Y) + 0.5 * task_loss(t, T)
            if not torch.isfinite(loss):
                raise RuntimeError(f"Non-finite training loss at epoch {ep + 1}, step {step + 1}")
            opt.zero_grad(set_to_none=True)
            scaler.scale(loss).backward()
            scaler.unscale_(opt)
            torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            scaler.step(opt)
            scaler.update()
            run += loss.detach().item()
            step += 1
        print(f"  epoch {ep + 1}/{epochs} loss {run / math.ceil(len(order) / bs):.4f}", flush=True)
    return net


def report(role_l, type_l, yr, yt, cal_r: Calibrator, cal_t: Calibrator) -> dict:
    amount_ids = [RID[role] for role in AMOUNT]
    money = np.isin(yr, amount_ids)
    pr = cal_r.probs(role_l)
    sets = cal_r.sets(role_l)
    committed = np.array([s[0] if len(s) == 1 else -1 for s in sets], dtype=int)
    single = committed >= 0
    covered = np.array([y in s for y, s in zip(yr, sets)])
    wrong = single & (committed != yr)
    predicted_amount = np.isin(committed, amount_ids)
    by_role = {}
    for role, role_id in RID.items():
        actual = yr == role_id
        predicted = committed == role_id
        by_role[role] = {
            "tokens": int(actual.sum()),
            "covered": int((actual & covered).sum()),
            "singletons_on_true_role": int((actual & single).sum()),
            "predicted_singletons": int(predicted.sum()),
            "correct_singletons": int((actual & predicted).sum()),
        }
    pt = cal_t.probs(type_l)
    type_sets = cal_t.sets(type_l)
    if not money.any():
        raise ValueError("Evaluation split has no amount tokens")
    return {"tokens": int(len(yr)), "role_accuracy": round(float((pr.argmax(1) == yr).mean()), 4),
            "amount_tokens": int(money.sum()), "amount_role_accuracy": round(float((pr.argmax(1)[money] == yr[money]).mean()), 4),
            "type_accuracy": round(float((pt.argmax(1) == yt).mean()), 4),
            "type_coverage": round(sum(y in s for y, s in zip(yt, type_sets)) / len(yt), 4),
            "type_singleton_rate": round(sum(len(s) == 1 for s in type_sets) / len(yt), 4),
            "role_ece_after_temperature": round(ece(pr, yr), 4),
            "role_coverage": round(float(covered.mean()), 4), "role_singleton_rate": round(float(single.mean()), 4),
            "amount_singleton_rate": round(float(single[money].mean()), 4),
            "amount_singleton_wrong": int((money & wrong).sum()),
            "amount_abstain_rate": round(float((~single[money]).mean()), 4),
            "amount_role_coverage": round(float(covered[money].mean()), 4),
            "predicted_amount_singletons": int(predicted_amount.sum()),
            "predicted_amount_singletons_wrong": int((predicted_amount & wrong).sum()),
            "non_amount_predicted_as_amount": int((~money & predicted_amount).sum()),
            "by_role": by_role}


def family_arg() -> tuple[str, ...] | None:
    """Unset skips family splits. `none` scores all families without training on them."""
    raw = os.environ.get("OB_FAMILIES")
    if raw is None:
        return None
    fams = tuple(f for f in raw.split(",") if f and f != "none")
    if bad := set(fams) - set(FAMILIES):
        raise SystemExit(f"unknown OB_FAMILIES {sorted(bad)}; choose from {FAMILIES}")
    return fams


def ocr_scale(n: int, divisor: int) -> int:
    return max(1, n // divisor) if n else 0


def training_recipe(n_tr: int, n_oc: int, *, wide: bool, families: bool) -> dict:
    recipe = {name: {"seed": seed, "n_text": text, "n_ocr": scans, "shifted": name == "shifted"}
              for name, (seed, text, scans) in base_recipe(n_tr, n_oc).items()}
    if wide:
        recipe["wide.train"] = {"seed": 40_000, "n_text": max(1, n_tr // 3), "n_ocr": ocr_scale(n_oc, 4), "wide": True}
        recipe["wide.calib"] = {"seed": 50_000, "n_text": max(1, n_tr // 20), "n_ocr": ocr_scale(n_oc, 10), "wide": True}
    if families:
        for i, family in enumerate(FAMILIES):
            base = 100_000 + 3_000 * i
            for part, offset, text_divisor, scan_divisor in (("train", 0, 6, 5), ("calib", 1_000, 20, 6),
                                                            ("test", 2_000, 20, 6)):
                recipe[f"{family}.{part}"] = {"seed": base + offset, "n_text": max(1, n_tr // text_divisor),
                                              "n_ocr": ocr_scale(n_oc, scan_divisor), "family": family}
    return recipe


def data_runtime(scans: bool) -> dict:
    versions = {"python": platform.python_version(), "platform": platform.system()}
    for package in ("pymupdf", "pypdfium2", "numpy", "pillow", "torch", "easyocr", "liteparse"):
        try:
            versions[package] = importlib.metadata.version(package)
        except importlib.metadata.PackageNotFoundError:
            versions[package] = None
    if scans:
        config = ocr_providers._find_providers_file(os.environ)
        versions["ocr_configuration_sha256"] = sha256(config) if config is not None else None
        versions["ocr_provider"] = os.environ.get(ocr_providers.PROVIDER_ENV)
        versions["tesseract"] = ocr_providers.tesseract_available()[1]
    return versions


def validated_splits(documents: dict, recipe: dict, families: tuple[str, ...]) -> dict:
    if not isinstance(documents, dict) or documents.keys() != recipe.keys():
        raise ValueError("cached splits do not match the training recipe")
    phases = {}
    flattened = {}
    for name, params in recipe.items():
        docs = documents[name]
        if not isinstance(docs, list) or not docs or len(docs) != params["n_text"] + params["n_ocr"]:
            raise ValueError(f"{name}: expected one document per generated input")
        part = name.rsplit(".", 1)[-1]
        active = not params.get("family") or params["family"] in families or part == "test"
        phase = "eval" if part in {"test", "shifted"} else part
        flattened[name] = []
        for doc in docs:
            if not isinstance(doc, list) or not doc:
                raise ValueError(f"{name}: document has no labeled windows")
            for item in doc:
                if not isinstance(item, dict) or any(not isinstance(item.get(k), list) for k in ("w", "s", "b", "y", "t")):
                    raise ValueError(f"{name}: window has missing features or labels")
                if not item["w"] or len({len(item[k]) for k in ("w", "s", "b", "y", "t")}) != 1:
                    raise ValueError(f"{name}: feature and label lengths differ")
                if any(type(label) is not int or not 0 <= label < limit
                       for key, limit in (("y", len(RID)), ("t", len(TID))) for label in item[key]):
                    raise ValueError(f"{name}: invalid token label")
            if active:
                # Compare whole normalized documents so repeated short headers and footers are harmless.
                source = [[item["w"], item["s"], item["b"]] for item in doc]
                digest = hashlib.sha256(json.dumps(source, separators=(",", ":")).encode()).digest()
                if phases.setdefault(digest, phase) != phase:
                    raise ValueError(f"{name}: identical normalized document overlaps training, calibration or evaluation")
            flattened[name].extend(doc)
    return flattened


def prepare_training_data(cache_root: Path, recipe: dict, source_hashes: dict, families: tuple[str, ...],
                          *, refresh: bool) -> tuple[dict, Path, str, str]:
    provenance = {"recipe": recipe, "source_sha256": source_hashes,
                  "runtime": data_runtime(any(params["n_ocr"] for params in recipe.values()))}
    key = hashlib.sha256(json.dumps(provenance, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    path = cache_root / "roles-training-v1" / key / "windows.json"
    if path.exists() and not refresh:
        cache_bytes = path.read_bytes()
        cache = json.loads(cache_bytes)
        if not isinstance(cache, dict) or cache.get("provenance") != provenance:
            raise ValueError("cache provenance does not match its recipe, sources and runtime")
        splits = validated_splits(cache.get("documents"), recipe, families)
    else:
        documents = {}
        for name, params in recipe.items():
            print(f"generating {name} data", flush=True)
            documents[name] = list(windowed_documents(**params))
        splits = validated_splits(documents, recipe, families)
        cache_bytes = json.dumps({"provenance": provenance, "documents": documents}, separators=(",", ":")).encode()
        path.parent.mkdir(exist_ok=True, parents=True)
        write_atomic(path, cache_bytes.decode())
    return splits, path, key, hashlib.sha256(cache_bytes).hexdigest()


def main() -> None:
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("text_pages", type=int, nargs="?", default=1200)
    cli.add_argument("ocr_pages", type=int, nargs="?", default=150)
    cli.add_argument("epochs", type=int, nargs="?", default=6)
    cli.add_argument("--out", type=Path, help="New candidate directory (default: unique directory in out/roles)")
    cli.add_argument("--device", choices=("auto", "cpu", "cuda"), default="auto")
    cli.add_argument("--threads", type=int, help="PyTorch CPU thread count")
    cli.add_argument("--batch-size", type=int, default=16, help="Training windows per step")
    cli.add_argument("--fp32", action="store_true", help="Disable CUDA mixed precision during training")
    cli.add_argument("--alpha", type=float, default=ALPHA, help="Conformal miscoverage target")
    cli.add_argument("--refresh-data", action="store_true", help="Regenerate the local synthetic split caches")
    args = cli.parse_args()
    n_tr, n_oc, epochs = args.text_pages, args.ocr_pages, args.epochs
    if not 0 < args.alpha < 1:
        cli.error("--alpha must be between 0 and 1")
    if args.batch_size < 1:
        cli.error("--batch-size must be positive")
    if not (0 < n_tr and 0 <= n_oc and n_tr + n_oc <= 10_000 and epochs > 0):
        cli.error("require text_pages > 0, ocr_pages >= 0, at most 10000 training pages and epochs > 0")
    if args.threads is not None:
        if args.threads < 1:
            cli.error("--threads must be positive")
        torch.set_num_threads(args.threads)
    if args.device == "cuda" and not torch.cuda.is_available():
        cli.error("CUDA was requested but is unavailable")
    dev = torch.device(("cuda" if torch.cuda.is_available() else "cpu") if args.device == "auto" else args.device)
    if args.out and args.out.exists():
        cli.error("--out must name a new directory")
    fams = family_arg()
    if fams is not None and max(1, n_tr // 6) + ocr_scale(n_oc, 5) > 1_000:
        cli.error("family training split would overlap calibration seeds; reduce the page counts")
    sources = {Path(inspect.getfile(obj)).resolve() for obj in
               (main, random_layout, _pdf_rows, RoleNet, vtype_of, labels, read_words, pdf_words, pdf_backend,
                ocr_providers, scan_decimals, fit_calibrator)}
    source_hashes = {str(p.relative_to(ROOT) if p.is_relative_to(ROOT) else p.name): sha256(p) for p in sorted(sources)}
    t0 = time.time()
    recipe = training_recipe(n_tr, n_oc, wide=WIDE_AUG, families=fams is not None)
    try:
        cached, cache_path, cache_key, cache_sha = prepare_training_data(
            ROOT / "data", recipe, source_hashes, fams or (), refresh=args.refresh_data,
        )
    except (OSError, ValueError) as error:
        cli.error(f"training data: {error}")
    splits = {name: cached[name] for name in ("train", "calib", "test", "shifted")}
    for name in ("train", "calib"):
        splits[name] += cached.get(f"wide.{name}", [])
        for family in fams or ():
            splits[name] += cached[f"{family}.{name}"]
    family_test = {family: cached[f"{family}.test"] for family in FAMILIES} if fams is not None else {}
    if fams is not None:
        print(f"family run: trained on {fams or 'no families'}; held out {[f for f in FAMILIES if f not in fams]}", flush=True)
    print({k: len(v) for k, v in splits.items()}, f"windows, data ready in {time.time() - t0:.0f}s", flush=True)
    on_cuda = dev.type == "cuda"
    data_seconds = time.time() - t0
    if on_cuda:
        torch.cuda.reset_peak_memory_stats(dev)
        print(f"Training on {torch.cuda.get_device_name(dev)}", flush=True)
    train_started = time.perf_counter()
    net = train(splits["train"], dev, epochs, seed=SEED, batch_size=args.batch_size, amp=not args.fp32)
    if on_cuda:
        torch.cuda.synchronize(dev)
    train_seconds = time.perf_counter() - train_started
    training_peak = torch.cuda.max_memory_allocated(dev) if on_cuda else None
    evaluation_hashes = {name: split_sha256(splits[name]) for name in ("test", "shifted")}
    params = n_params(net)
    if params > PARAM_BUDGET:
        raise SystemExit(f"{params / 1e6:.1f}M parameters is over the {PARAM_BUDGET / 1e6:.0f}M budget")

    def evaluate(model) -> tuple[dict, Calibrator, Calibrator]:
        cl = logits_of(model, splits["calib"], dev)
        cal_r = fit_calibrator(cl[0], cl[2], args.alpha)
        cal_t = fit_calibrator(cl[1], cl[3], args.alpha)
        res = {"calibration": {"role_temperature": round(cal_r.temperature, 3), "role_qhat": cal_r.qhat if math.isfinite(cal_r.qhat) else None, "alpha": args.alpha}}
        for name in ("calib", "test", "shifted"):
            lg = cl if name == "calib" else logits_of(model, splits[name], dev)
            res[name] = report(lg[0], lg[1], lg[2], lg[3], cal_r, cal_t)
            if name in evaluation_hashes:
                res[name]["split_sha256"] = evaluation_hashes[name]
        for f, items in family_test.items():
            lg = logits_of(model, items, dev)
            res[f"family_{f}"] = {**report(lg[0], lg[1], lg[2], lg[3], cal_r, cal_t), "trained_on": f in (fams or ())}
        return res, cal_r, cal_t

    eval_started = time.perf_counter()
    fp32, _, _ = evaluate(net)
    blob = quantize_state({k: v.detach().cpu() for k, v in net.state_dict().items()})
    qnet = RoleNet(len(ROLES), len(VTYPES))
    qnet.load_state_dict(dequantize_state(blob))
    qnet.to(dev)
    int8, cal_r, cal_t = evaluate(qnet)
    print("fp32 test", json.dumps(fp32["test"]), flush=True)
    print("int8 test", json.dumps(int8["test"]), flush=True)
    if args.out:
        out_dir = args.out.resolve()
        out_dir.mkdir(parents=True, exist_ok=False)
    else:
        runs = ROOT / "out" / "roles"
        runs.mkdir(parents=True, exist_ok=True)
        out_dir = Path(tempfile.mkdtemp(prefix="candidate-", dir=runs))
    weights = out_dir / "roles_head.pt"
    torch.save({"int8_state": blob}, weights)
    cal_json = {k: {"temperature": c.temperature, "qhat": None if math.isinf(c.qhat) else c.qhat, "alpha": c.alpha}
                for k, c in (("role", cal_r), ("vtype", cal_t))}
    cal_json["weights_sha256"] = sha256(weights)
    write_json(out_dir / "roles_calibration.json", cal_json)
    size_mb = round(weights.stat().st_size / 1e6, 2)
    window_counts = {k: len(v) for k, v in splits.items()}
    manifest = {
        "model": "RoleNet (typed heads: column role + value type) over a LayoutLM-style encoder",
        "parameters": params, "parameters_m": round(params / 1e6, 2), "budget_m": PARAM_BUDGET // 1_000_000,
        "weights_file": weights.name, "families_in_training": list(fams or ()), "weights_mb_int8_at_rest": size_mb,
        "init": "random (scratch). No pretrained weights are loaded: models/jepa_encoder.pt (50M) was pretrained on FUNSD+CORD and is internal-only.",
        "training_data": {"origin": "SYNTHETIC only, generated by openbooks_lab.synth and openbooks_lab.golden_docs",
                          "files_read_from_data_raw": [], "windows_per_split": window_counts,
                          "cache_sha256": {cache_path.relative_to(ROOT).as_posix(): cache_sha},
                          "cache_recipe_sha256": cache_key,
                          "layout_seeds": {"train": 0, "calibration": 10000, "test": 20000, "shifted_test": 30000,
                                           "wide_train": 40000, "wide_calibration": 50000},
                          "augmentation": "unseen-wording: per-window random remap of text-word hashes (synthetic, no external data)",
                          "text_layer_and_ocr_pages": {"train": [n_tr, n_oc]}},
        "excluded_from_training_and_shipping": ["CORD (CC BY-SA 4.0, share-alike unsettled for weights)",
                                                "nikitpatel/invoice-ner-dataset (CC-BY-NC-SA-4.0, non-commercial)",
                                                "models/jepa_encoder.pt (pretrained on CORD)"],
        "config": {"epochs": epochs, "loss": LOSS, "seed": SEED, "wide_aug": WIDE_AUG, "batch_size": args.batch_size, "lr_encoder": 3e-4, "lr_heads": 1e-3, "weight_decay": 0.01, "alpha": args.alpha,
                   "precision": "fp16 autocast" if on_cuda and not args.fp32 else "fp32", "quantization": "per-row symmetric int8 for 2D weights >= 4096 elements"},
        "runtime": {"python": platform.python_version(), "torch": torch.__version__, "numpy": np.__version__,
                    "pymupdf": importlib.metadata.version("pymupdf"), "device": str(dev), "threads": torch.get_num_threads(),
                    "cuda": torch.version.cuda if on_cuda else None,
                    "gpu": torch.cuda.get_device_name(dev) if on_cuda else None},
        "source_sha256": source_hashes,
        "metrics_file": "roles_metrics.json", "trained_at_unix": int(time.time()),
    }
    results = {"fp32": fp32, "int8_shipped": int8, "parameters": params, "weights_mb_int8": size_mb, "epochs": epochs,
               "seconds": round(time.time() - t0),
               "performance": {"data_seconds": round(data_seconds, 2), "train_seconds": round(train_seconds, 2),
                               "train_windows_per_second": round(len(splits["train"]) * epochs / train_seconds, 2),
                               "train_peak_allocated_bytes": training_peak,
                               "evaluation_and_packaging_seconds": round(time.perf_counter() - eval_started, 2)},
               "note": ("synthetic statements only; 'shifted' = unseen font sizes, header words, date "
                        "formats. Coverage guarantees need exchangeable data, so expect them to weaken on shifted/real layouts. "
                        "No real statements were used or scored.")}
    write_json(out_dir / manifest["metrics_file"], results)
    manifest["artifacts_sha256"] = {name: sha256(out_dir / name) for name in
                                   (weights.name, "roles_calibration.json", manifest["metrics_file"])}
    write_json(out_dir / "roles_manifest.json", manifest)
    print(f"Candidate: {out_dir} ({params / 1e6:.2f}M parameters, {size_mb} MB int8, {time.time() - t0:.0f}s)")


if __name__ == "__main__":
    main()
