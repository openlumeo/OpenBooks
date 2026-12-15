"""Installed Python core dependency closure plus the local raster smoke dependencies."""

import json
from importlib.metadata import PackageNotFoundError, distribution
from pathlib import Path

from packaging.requirements import Requirement
from packaging.utils import canonicalize_name

pending = ["jsonschema", "jsonschema-rs", "openpyxl", "pypdfium2", "Pillow"]
components = {}
while pending:
    name = canonicalize_name(pending.pop())
    if name in components:
        continue
    try:
        dist = distribution(name)
    except PackageNotFoundError:
        components[name] = dict(status="missing")
        continue
    meta = dist.metadata
    license_text = (
        meta.get("License-Expression") or meta.get("License") or "NOASSERTION"
    )
    components[name] = dict(
        version=dist.version, declared_license=license_text.splitlines()[0][:120]
    )
    for raw in dist.requires or []:
        req = Requirement(raw)
        if req.marker is None or req.marker.evaluate({"extra": ""}):
            pending.append(req.name)
Path("docs/evidence/v3-python-sbom.json").write_text(
    json.dumps(components, sort_keys=True, indent=2) + "\n"
)
