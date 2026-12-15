"""Source-checked Office downloads for the workspace."""

import asyncio

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from openbooks.core.accounting import EXTENSIONS
from openbooks.core.errors import EngineFault, Refusal
from openbooks.core.export import export_document

from .execution import _admit, _json_field
from .runs import Run, parse_params
from .uploads import stage_multipart

router = APIRouter()


@router.post("/v1/office-export")
async def office_export(request: Request) -> Response:
    run = Run()
    ticket = None
    try:
        form = await stage_multipart(request, run, office=True)
        if len(run.files) != 1:
            raise HTTPException(422, "attach one original file")
        body = _json_field(form.get(b"params"), "params")
        if (not isinstance(body, dict) or not isinstance(body.get("format"), str)
                or body["format"] not in {"docx", "xlsx", "pptx", "ods", *EXTENSIONS}):
            raise HTTPException(422, "unsupported export format")
        try:
            params = parse_params(body.get("params"))
        except ValueError as error:
            raise HTTPException(422, str(error)) from None
        fmt = body["format"]
        ticket, early = await _admit(request, run, params.ocr)
        if early is not None:
            return early
        ext = EXTENSIONS.get(fmt, fmt)
        out = run.root / ("export." + ext)
        await asyncio.to_thread(export_document, body.get("doc"), fmt, out,
                                source=run.files[0].path, params=params, office_engine=None if fmt == "ods" or fmt in EXTENSIONS else "lumeo",
                                mapping=body.get("mapping"))
        return Response(out.read_bytes(), media_type="application/octet-stream",
                        headers={"Content-Disposition": f'attachment; filename="openbooks.{ext}"',
                                 "Cache-Control": "private, no-store"})
    except Refusal as error:
        return JSONResponse({"error": error.code, "message": error.message}, status_code=422)
    except EngineFault:
        return JSONResponse({"error": "engine_fault", "message": "Office export is unavailable."}, status_code=503)
    finally:
        if ticket is not None:
            ticket.release()
        run.cleanup()
