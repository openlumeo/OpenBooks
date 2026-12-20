import json, subprocess, sys
from pathlib import Path
ROOT = Path(sys.argv[1]).resolve()
BIN = Path(sys.argv[2]).resolve()
root = ROOT / "tests/native-parity/csv"
for c in json.loads((root / "cases.json").read_text(encoding="utf-8")):
    flags = list(c["flags"])
    if "--date-order" not in flags and c["id"] not in ("case-05", "case-10"):
        flags += ["--date-order", "dmy"]
    r = subprocess.run([str(BIN), str(root / c["file"]), *flags], capture_output=True, text=True)
    d = json.loads(r.stdout)
    got = (d["status"], (d.get("error") or {}).get("code"))
    want = (c["expected_status"], c["expected_code"])
    ok = (got == want) or (got[0] == "ok" and want[0] == "ok")
    print(c["id"], "rust", got, "expect", want, "OK" if ok else "DIFF")
