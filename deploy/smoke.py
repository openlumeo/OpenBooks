"""Smoke-test engine readiness, the financial contract, and positioned OCR output."""
from __future__ import annotations

import argparse
import json
import os
import re
import uuid
from pathlib import Path
from urllib.request import Request, urlopen

_SHA256_RE = re.compile(r"^[0-9a-f]{64}$")


def _check_model_identity(identity: dict) -> None:
    assert isinstance(identity, dict), identity
    weights = identity.get("weights_sha256")
    calibration = identity.get("calibration_sha256")
    assert isinstance(weights, str) and _SHA256_RE.fullmatch(weights), identity
    assert isinstance(calibration, str) and _SHA256_RE.fullmatch(calibration), identity
    expected_weights = os.environ.get("OPENBOOKS_EXPECT_WEIGHTS_SHA256")
    if expected_weights:
        assert weights == expected_weights, (weights, expected_weights)
    expected_cal = os.environ.get("OPENBOOKS_EXPECT_CALIBRATION_SHA256")
    if expected_cal:
        assert calibration == expected_cal, (calibration, expected_cal)


def send(url: str, *, key: str, body: bytes | None = None, content_type: str | None = None):
    headers = {"x-openbooks-key": key} if key else {}
    if content_type:
        headers["Content-Type"] = content_type
    request = Request(url, data=body, headers=headers)
    with urlopen(request, timeout=180) as response:
        return response.headers.get("Content-Type", ""), response.read()


def multipart(fields: dict[str, str], file_field: str, filename: str, media_type: str, payload: bytes) -> tuple[bytes, str]:
    boundary = "openbooks-" + uuid.uuid4().hex
    chunks = []
    for name, value in fields.items():
        chunks.extend((f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n".encode(),
                       value.encode(), b"\r\n"))
    chunks.extend((f"--{boundary}\r\nContent-Disposition: form-data; name=\"{file_field}\"; filename=\"{filename}\"\r\n"
                   f"Content-Type: {media_type}\r\n\r\n".encode(), payload, f"\r\n--{boundary}--\r\n".encode()))
    return b"".join(chunks), f"multipart/form-data; boundary={boundary}"


def parse_events(payload: bytes) -> list[dict]:
    events = []
    for frame in payload.decode("utf-8").replace("\r\n", "\n").split("\n\n"):
        values = dict(line.split(":", 1) for line in frame.splitlines() if ":" in line)
        if "event" in values and "data" in values:
            events.append({"event": values["event"].strip(), "data": json.loads(values["data"].lstrip())})
    return events


def receipt(base: str, key: str, filename: str, payload: bytes) -> dict:
    params = json.dumps({"currency": "INR", "date_order": "dmy", "model": True})
    body, content_type = multipart({"params": params}, "files", filename, "application/pdf", payload)
    result_type, result_body = send(base + "/v1/runs", key=key, body=body, content_type=content_type)
    assert result_type.startswith("text/event-stream"), result_type
    events = parse_events(result_body)
    assert events and events[-1]["event"] == "run.done"
    documents = [frame["data"]["doc"] for frame in events if frame["event"] == "file.done"]
    assert len(documents) == 1
    return documents[0]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--engine", required=True)
    parser.add_argument("image", nargs="?")
    parser.add_argument("--scan-pair", nargs=3, type=Path, metavar=("ORIGINAL", "TAMPERED", "ORACLE"),
                        help="scan PDFs and a JSON array of expected transaction fields")
    args = parser.parse_args()
    base = args.engine.rstrip("/")
    key = os.environ.get("OPENBOOKS_ENGINE_KEY", "")
    _, health_body = send(base + "/v1/health", key=key)
    health = json.loads(health_body)
    assert health["model_ready"] and health["ocr_available"] and health["model_identity"]
    _check_model_identity(health["model_identity"])

    _, pdf = send(base + "/v1/samples/ok_pdf_text", key=key)
    document = receipt(base, key, "statement.pdf", pdf)
    assert document["status"] == "ok", document.get("error")
    assert document["file"]["model"] == health["model_identity"]
    transactions = document["data"]["transactions"]
    assert len(transactions) == 10
    assert transactions[0]["date"] == "2026-01-01"
    assert transactions[0]["amount"] == {"amount": "2226.70", "currency": "INR"}
    print(f"Verified {len(transactions)} statement transactions against the deployed model.")

    if args.scan_pair:
        original, tampered, oracle = args.scan_pair
        expected = json.loads(oracle.read_text(encoding="utf-8"))
        scanned = receipt(base, key, "statement-scan.pdf", original.read_bytes())
        assert scanned["status"] == "ok", scanned.get("error")
        assert scanned["file"]["method"] in {"ocr", "ocr+model"}
        assert scanned["file"]["model"] == health["model_identity"]
        fields = ("date", "direction", "amount", "balance_after")
        rows = scanned["data"]["transactions"]
        assert expected and [{field: row[field] for field in fields} for row in rows] == expected
        for row in rows:
            for field in ("date", "amount", "balance_after"):
                evidence = scanned["evidence"][f'{row["id"]}.{field}']
                assert evidence["page"] > 0 and len(evidence["bbox"]) == 4
        assert scanned["assertions"] and all(check["passed"] for check in scanned["assertions"])
        refused = receipt(base, key, "tampered-scan.pdf", tampered.read_bytes())
        assert refused["status"] == "refused" and refused["error"]["code"] == "BALANCE_MISMATCH"
        assert refused.get("data") is None
        print(f"Verified {len(rows)} scanned transactions with positioned evidence and the tamper refusal.")

    if args.image:
        image_path = Path(args.image)
        payload = image_path.read_bytes()
        media_type = "image/jpeg" if image_path.suffix.lower() in {".jpg", ".jpeg"} else "image/png"
        body, content_type = multipart({"params": json.dumps({"currency": "INR", "date_order": "dmy", "model": True})},
                                       "file", image_path.name, media_type, payload)
        _, reading_body = send(base + "/v1/roles", key=key, body=body, content_type=content_type)
        reading = json.loads(reading_body)
        assert reading["schema_version"] == "openbooks.roles.v1"
        expected_method = os.environ.get("OPENBOOKS_OCR_EXPECTED_METHOD", "ocria")
        assert reading["method"] == expected_method, reading["method"]
        assert reading["model"] == health["model_identity"]
        assert reading["summary"]["tokens"] > 0
        assert any(isinstance(token.get("ocr_confidence"), (int, float))
                   for page in reading["pages"] for token in page["tokens"])
        print(f"OCR model read {reading['summary']['tokens']} positioned tokens with {reading['method']}.")


if __name__ == "__main__":
    main()
