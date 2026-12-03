"""Small stdlib HTTP probes used by the VPS rollout script."""
from __future__ import annotations

import json
import os
import sys
from urllib.request import Request, urlopen


def request(url: str, *, authenticated: bool = False) -> dict:
    key = os.environ.get("OPENBOOKS_ENGINE_KEY", "") if authenticated else ""
    headers = {"x-openbooks-key": key} if key else {}
    with urlopen(Request(url, headers=headers), timeout=8) as response:
        return json.load(response)


def main() -> None:
    command, base = sys.argv[1:]
    if command not in {"ready", "model"}:
        raise SystemExit("expected ready or model")
    try:
        if command == "ready":
            request(base.rstrip("/") + "/readyz")
        else:
            health = request(base.rstrip("/") + "/v1/health", authenticated=True)
            print(json.dumps(health["model_identity"], separators=(",", ":")))
    except Exception as error:
        if command == "ready":
            raise SystemExit(1) from error
        raise SystemExit(f"model probe failed: {type(error).__name__}") from error


if __name__ == "__main__":
    main()
