"""FastAPI app. Bind to 127.0.0.1 only; the Next.js server is the sole client.

uvicorn openbooks_server.app:app --host 127.0.0.1 --port 8765
"""

from __future__ import annotations

import asyncio
import gc
import logging
import os
import signal
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .catalog import model_status
from .drain import begin_drain
from .execution import router as execution_router
from .middleware import OpsMiddleware
from .operations import router as operations_router
from .office_export import router as office_export_router

log = logging.getLogger("openbooks_server")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    status = await asyncio.to_thread(model_status)
    _app.state.model_ready = bool(status["model_ready"])
    if os.environ.get("OPENBOOKS_FREEZE_STARTUP_GC") == "1":
        # Model/import objects live for this worker's lifetime; keep them out of request collections.
        gc.collect()
        gc.freeze()
    loop = asyncio.get_running_loop()
    prev = signal.getsignal(signal.SIGTERM)
    try:
        signal.signal(signal.SIGTERM, lambda n, _f: begin_drain(loop, prev, n))
    except ValueError:
        log.warning("SIGTERM drain handler not installed: the lifespan is not on the main thread")
    yield


app = FastAPI(title="Open Books engine service", version="0.1.0", lifespan=lifespan)
app.add_middleware(OpsMiddleware)
app.state.model_ready = False


def _error_payload(request: Request, code: str, message: str) -> dict:
    payload = {"error": code, "message": message, "detail": message}
    rid = getattr(request.state, "request_id", None)
    if rid:
        payload["request_id"] = rid
    return payload


@app.exception_handler(HTTPException)
async def _http_error(request: Request, exc: HTTPException) -> JSONResponse:
    msg = exc.detail if isinstance(exc.detail, str) else "Request failed."
    code = {400: "bad_request", 401: "unauthorized", 403: "forbidden", 404: "not_found",
            413: "too_large", 422: "invalid_request", 429: "rate_limited", 503: "unavailable"}.get(exc.status_code, "http_error")
    return JSONResponse(_error_payload(request, code, msg), status_code=exc.status_code, headers=exc.headers)


@app.exception_handler(RequestValidationError)
async def _validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    first = exc.errors()[0] if exc.errors() else {}
    msg = str(first.get("msg") or "Invalid request payload.")
    return JSONResponse(_error_payload(request, "invalid_request", msg), status_code=422)


@app.exception_handler(Exception)
async def _unhandled_error(request: Request, exc: Exception) -> JSONResponse:
    log.exception("unhandled_error request_id=%s", getattr(request.state, "request_id", "-"))
    return JSONResponse(_error_payload(request, "internal_error", "Internal server error."), status_code=500)


app.include_router(operations_router)
app.include_router(execution_router)
app.include_router(office_export_router)
