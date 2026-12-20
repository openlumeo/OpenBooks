import json, sys
from decimal import Decimal
from pathlib import Path
from openbooks.core.process import process
from openbooks.core.params import Params

def params_from_flags(flags):
    kw = {}
    it = iter(flags)
    for f in it:
        v = next(it)
        if f == "--currency":
            kw["currency"] = v
        elif f == "--opening":
            kw["opening"] = Decimal(v)
        elif f == "--date-order":
            kw["date_order"] = v
        else:
            raise SystemExit(f"unsupported flag {f}")
    return Params(**kw)

def project(doc):
    if doc["status"] != "ok":
        return {"status": doc["status"], "code": doc["error"]["code"]}
    return {"status": "ok", "code": None, "data": doc["data"], "assertions": doc["assertions"],
            "verification": doc["verification"], "coverage": doc["coverage"]}

if __name__ == "__main__":
    root = Path(sys.argv[1])
    cases = json.loads((root / "cases.json").read_text(encoding="utf-8"))
    out = root / "oracle"
    out.mkdir(exist_ok=True)
    for c in cases:
        doc = process(root / c["file"], params_from_flags(c["flags"]))
        (out / f"{c['id']}.json").write_text(json.dumps(project(doc), indent=2, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8")
        print(c["id"], c["file"], "->", doc["status"], doc.get("error", {}).get("code") if doc["status"] != "ok" else doc["verification"])
