"""Private Python v3 entry point. Host checks must never come from document text."""

from dataclasses import dataclass
from typing import Callable

from ..verify.viterbi_chain import solve
from .active_crop import open_page, reread
from .lattice import CandidateLattice, minor, validate


@dataclass(frozen=True)
class Reader:
    provider: str
    checkpoint: str
    recognize: Callable[[bytes], str]


def verify(
    source: bytes,
    data: CandidateLattice,
    *,
    enabled=False,
    row_count=None,
    roles_checked=False,
    visible_checked=False,
    security=None,
    reader=None,
):
    result = {"version": "openbooks.chain.v3", "status": "refused", "affected": []}
    if enabled is not True:
        return dict(result, code="DISABLED")
    if security in ("FORENSIC_TAMPER_DETECTED", "RENDER_TEXT_DIVERGENCE"):
        return dict(result, code=security)
    if security != "clear" or roles_checked is not True or visible_checked is not True:
        return dict(result, code="MISSING_ATTESTATION")
    try:
        page = open_page(source)
        values = validate(data, source, page.size, row_count)
    except OverflowError:
        return dict(result, code="INTEGER_OVERFLOW")
    except Exception:
        return dict(result, code="INVALID_EVIDENCE")

    evidence = [
        dict(
            id=c.evidence_id,
            page=1,
            box=list(c.box),
            role=c.role,
            observations=[
                dict(
                    raw=raw,
                    minor=str(v),
                    provider=data.provider,
                    checkpoint=data.checkpoint,
                    score=None,
                )
                for raw, v in zip(c.raw, options)
            ],
        )
        for c, options in zip(data.cells, values)
    ]
    result.update(
        document_hash=data.document_hash,
        currency=data.currency,
        scale=2,
        transform=[1, 0, 0, 1, 0, 0],
        evidence=evidence,
    )
    answer = solve(values[::2], values[1::2])
    observed = {}
    if answer["status"] == "refused":
        indices = sorted({2 * i + j for i in answer["rows"] for j in range(3)})
        result["affected"] = [evidence[i]["id"] for i in indices]
        if answer["code"] != "BALANCE_MISMATCH" or reader is None:
            return {**result, **answer}
        if (
            not isinstance(reader, Reader)
            or not isinstance(reader.provider, str)
            or not isinstance(reader.checkpoint, str)
            or not reader.provider.strip()
            or not reader.checkpoint.strip()
            or reader.provider == data.provider
            or reader.checkpoint == data.checkpoint
        ):
            return dict(result, code="INDEPENDENT_READER_REQUIRED")
        try:
            reads = reread(page, [data.cells[i] for i in indices], reader.recognize)
            for i, raw in zip(indices, reads, strict=True):
                value = minor(raw)
                observed[i] = value
                evidence[i]["observations"].append(
                    dict(
                        raw=raw,
                        minor=str(value),
                        provider=reader.provider,
                        checkpoint=reader.checkpoint,
                        score=None,
                    )
                )
                if value not in values[i]:
                    values[i].append(value)
        except Exception:
            return dict(result, code="RETRY_UNAVAILABLE")
        answer = solve(values[::2], values[1::2])
        if answer["status"] == "refused":
            affected = sorted({2 * i + j for i in answer["rows"] for j in range(3)})
            result["affected"] = [evidence[i]["id"] for i in affected]
            return {**result, **answer}
    chosen = answer["balances"][:1]
    for delta, balance in zip(answer["deltas"], answer["balances"][1:]):
        chosen.extend((delta, balance))
    if any(chosen[i] != value for i, value in observed.items()):
        return dict(result, code="AMBIGUOUS_VALUE")
    return dict(
        result, status="verified", affected=[], minor_units=list(map(str, chosen))
    )
