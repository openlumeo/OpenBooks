import sys
from pathlib import Path

from openbooks.core import iso4217

out = Path(sys.argv[1])
current, _ = iso4217._indexes()
lines = ["pub static CURRENT: &[(&str, Option<u32>)] = &["]
for code in sorted(current):
    record = current[code]
    unit = "None" if record.minor_unit is None else f"Some({record.minor_unit})"
    lines.append(f'    ("{code}", {unit}),')
lines.append("];")
out.write_text("\n".join(lines) + "\n", encoding="utf-8")
print(len(current), "codes written to", out)
