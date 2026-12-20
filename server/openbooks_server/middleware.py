"""Pure ASGI middleware: engine-key gate, request-id echo, pre-body refusal, status counter and access log.

Pure ASGI so server-sent events are streamed, not buffered.
"""
from __future__ import annotations

import logging
import math
import os
import re
import threading
import time
import uuid
from collections.abc import Mapping

from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from . import admission as adm
from .auth import engine_key_from_env, is_authorised
from .metrics import registry
from .responses import reject_response, unauthorised_response

log = logging.getLogger("openbooks_server")
REQUEST_ID_HEADER = b"x-request-id"
REQUEST_ID_PATTERN = re.compile(r"[A-Za-z0-9._-]{1,128}")
GUARDED_ROUTES = frozenset({("POST", "/v1/runs"), ("POST", "/v1/roles")})
ROUTE_LABELS = frozenset({"/v1/runs", "/v1/roles", "/v1/link", "/v1/health", "/v1/formats", "/v1/samples",
                          "/healthz", "/readyz", "/metrics"})
RATE_EXEMPT_PATHS = frozenset({"/healthz", "/readyz", "/metrics"})
SECURITY_HEADERS = (
    (b"x-content-type-options", b"nosniff"),
    (b"x-frame-options", b"DENY"),
    (b"referrer-policy", b"no-referrer"),
)
SAMPLE_ROUTE_PREFIX = "/v1/samples/"
SAMPLE_ROUTE_LABEL = "/v1/samples/{id}"
UNKNOWN_ROUTE_LABEL = "other"
_MAX_BUCKETS = 4096


class _ClientRateLimiter:
    """Bounded in-memory per-client token bucket (shortcut: single worker process; move to shared store if horizontally scaled)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: dict[str, tuple[float, float]] = {}

    def _rpm(self) -> int:
        try:
            return max(0, int(os.environ.get("OPENBOOKS_RATE_LIMIT_RPM", "120")))
        except ValueError:
            return 120

    def allow(self, key: str) -> tuple[bool, int, int, int]:
        rpm = self._rpm()
        if rpm <= 0:
            return True, 0, 0, 0
        rate, now = rpm / 60.0, time.monotonic()
        with self._lock:
            if len(self._buckets) >= _MAX_BUCKETS and key not in self._buckets:
                cutoff = now - 120.0
                for k, (_, ts) in list(self._buckets.items()):
                    if ts < cutoff:
                        self._buckets.pop(k, None)
                if len(self._buckets) >= _MAX_BUCKETS:
                    self._buckets.pop(next(iter(self._buckets)), None)
            tokens, last = self._buckets.get(key, (float(rpm), now))
            tokens = min(float(rpm), tokens + (now - last) * rate)
            if tokens < 1.0:
                self._buckets[key] = (tokens, now)
                return False, rpm, 0, max(1, math.ceil((1.0 - tokens) / rate))
            tokens -= 1.0
            self._buckets[key] = (tokens, now)
            return True, rpm, int(tokens), 0


def _client_key(scope: Scope, headers: Headers) -> str:
    forwarded = headers.get(b"cf-connecting-ip") or headers.get(b"x-forwarded-for", b"").split(b",")[-1]
    raw = forwarded.decode("latin-1").strip()
    if raw:
        return raw[:64]
    client = scope.get("client")
    return client[0] if client else "unknown"

Headers = Mapping[bytes, bytes]


def valid_request_id(raw: str) -> str:
    """Echo a caller's request id only if it is 1-128 safe characters; otherwise mint a fresh one."""
    return raw if REQUEST_ID_PATTERN.fullmatch(raw) else uuid.uuid4().hex


def route_label(path: str) -> str:
    """Bounded metric label for a path, so arbitrary URLs cannot explode cardinality."""
    if path.startswith(SAMPLE_ROUTE_PREFIX):
        return SAMPLE_ROUTE_LABEL
    return path if path in ROUTE_LABELS else UNKNOWN_ROUTE_LABEL


def declared_length(headers: Headers) -> int:
    """The Content-Length the caller declared; a missing or malformed value counts as zero."""
    try:
        return int(headers.get(b"content-length", b"0") or 0)
    except ValueError:
        return 0


def early_refusal(method: str, path: str, headers: Headers) -> JSONResponse | None:
    """A 429/503 response for a guarded route that would be refused on admission, else None."""
    if (method, path) not in GUARDED_ROUTES:
        return None
    reason = adm.current.precheck(declared_length(headers))
    return reject_response(reason) if reason else None


class OpsMiddleware:
    """Wraps the app: authenticates, tags each request with an id, refuses early and records each request."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.key = engine_key_from_env()
        self.limiter = _ClientRateLimiter()

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers: dict[bytes, bytes] = dict(scope["headers"])
        if not is_authorised(self.key, scope["path"], headers):
            return await unauthorised_response()(scope, receive, send)
        rid = valid_request_id(headers.get(REQUEST_ID_HEADER, b"").decode("latin-1"))
        scope.setdefault("state", {})["request_id"] = rid
        status, t0 = [500], time.perf_counter()
        rate_headers: list[tuple[bytes, bytes]] = []

        async def send_with_id(message: Message) -> None:
            if message["type"] == "http.response.start":
                status[0] = message["status"]
                message = {**message, "headers": [*message.get("headers", []), *SECURITY_HEADERS, *rate_headers, (REQUEST_ID_HEADER, rid.encode())]}
            await send(message)

        try:
            if scope["path"] not in RATE_EXEMPT_PATHS:
                allowed, limit, remaining, retry_after = self.limiter.allow(_client_key(scope, headers))
                if limit > 0:
                    rate_headers.extend([(b"x-ratelimit-limit", str(limit).encode()), (b"x-ratelimit-remaining", str(remaining).encode())])
                if not allowed:
                    registry.inc("openbooks_rate_limited_total", route=route_label(scope["path"]))
                    resp = JSONResponse(
                        {"error": "rate_limited", "message": "Too many requests. Retry after the delay.", "retry_after": retry_after},
                        status_code=429,
                        headers={"Retry-After": str(retry_after)},
                    )
                    return await resp(scope, receive, send_with_id)
            refusal = early_refusal(scope["method"], scope["path"], headers)
            if refusal is not None:
                return await refusal(scope, receive, send_with_id)
            await self.app(scope, receive, send_with_id)
        finally:
            self._record(scope, rid, status[0], t0)

    @staticmethod
    def _record(scope: Scope, rid: str, status: int, t0: float) -> None:
        route = route_label(scope["path"])
        registry.inc("openbooks_requests_total", route=route, status=str(status))
        log.info("request_id=%s %s %s status=%s ms=%.1f", rid, scope["method"], route, status,
                 (time.perf_counter() - t0) * 1000)
