"""Fails when package versions drift apart or a release tag disagrees with its package.

Usage: python scripts/check_versions.py [TAG]   (TAG like py-v0.2.0, js-v0.2.1; optional)
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
errors: list[str] = []

engine_match = re.search(r'"(.*)"', (ROOT / "packages/py/openbooks/src/openbooks/_version.py").read_text(encoding="utf-8"))
if engine_match is None:
    print("ERROR: no version string in packages/py/openbooks/src/openbooks/_version.py")
    sys.exit(1)
engine = engine_match.group(1)
js = {"cli": json.loads((ROOT / "packages/js/cli/package.json").read_text(encoding="utf-8"))}
js_versions = {pkg["version"] for pkg in js.values()}
if len(js_versions) != 1:
    errors.append("npm packages disagree: " + ", ".join(f"{n}={p['version']}" for n, p in sorted(js.items())))
for name, pkg in js.items():
    for dep, spec in pkg.get("dependencies", {}).items():
        if dep.startswith("@lumeo_hq/") and spec != "workspace:*":
            errors.append(f"{name}: {dep} is '{spec}', expected 'workspace:*'")

wrapper = js["cli"]
platform_pins = wrapper.get("optionalDependencies", {})
if not platform_pins:
    errors.append("packages/js/cli/package.json has no optionalDependencies: the platform packages are not pinned")
for dep, spec in sorted(platform_pins.items()):
    if spec not in (wrapper["version"], f"workspace:{wrapper['version']}"):
        errors.append(f"packages/js/cli optionalDependencies {dep} is '{spec}', expected '{wrapper['version']}' or 'workspace:{wrapper['version']}'")
    manifest = ROOT / "packages/js" / dep.rsplit("/", 1)[-1] / "package.json"
    if not manifest.is_file():
        errors.append(f"platform package {dep} has no manifest at {manifest.relative_to(ROOT).as_posix()}")
    elif json.loads(manifest.read_text(encoding="utf-8")).get("name") != dep:
        errors.append(f"{manifest.relative_to(ROOT).as_posix()} is not named {dep}")

server = json.loads((ROOT / "packages/js/cli/server.json").read_text(encoding="utf-8"))
cli_version = js["cli"]["version"]
for where, value in [("version", server.get("version"))] + [(f"packages[{i}].version", p.get("version")) for i, p in enumerate(server.get("packages", []))]:
    if value != cli_version:
        errors.append(f"packages/js/cli/server.json {where} is {value}, expected {cli_version}")

series = js["cli"].get("openbooks", {}).get("engine")
if not isinstance(series, str) or not re.fullmatch(r"[0-9]+\.[0-9]+", series):
    errors.append('packages/js/cli/package.json needs "openbooks": {"engine": "<major>.<minor>"}, the engine series it runs on')
elif engine != series and not engine.startswith(series + "."):
    errors.append(f"the npm package runs on engine series {series}, but the engine in this repo is {engine}")

if len(sys.argv) > 1:
    tag = sys.argv[1]
    want = {"py-v": engine, "js-v": next(iter(js_versions), "")}
    prefix = next((p for p in want if tag.startswith(p)), None)
    if prefix is None:
        errors.append(f"unknown tag prefix: {tag}")
    elif tag[len(prefix):] != want[prefix]:
        errors.append(f"tag {tag} does not match package version {want[prefix]}")

print(f"engine {engine} | npm {', '.join(sorted(js_versions))}")
for e in errors:
    print("ERROR:", e)
sys.exit(1 if errors else 0)
