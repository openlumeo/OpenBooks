import functools
import hashlib
import json
import os
import re
import shutil
import tempfile
import uuid
from pathlib import Path
from typing import Annotated, Any, Callable, Literal, TypeVar

import lumeo_docx
import lumeo_pptx
import lumeo_xlsx
from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationError,
)

_MAX_OPS = 300
_MAX_OPS_BYTES = 512 * 1024
_MAX_OP_NAMES = 20
_MAX_FILE_BYTES = 25 * 1024 * 1024
_MAX_CHANGED_BYTES = 2048
_OUTLINE_BUDGET = 2000
_NAME_STEM = r"[A-Za-z0-9][A-Za-z0-9._-]{0,80}"
_RESERVED_NAMES = frozenset(
    {"CON", "PRN", "AUX", "NUL"}
    | {f"COM{number}" for number in range(1, 10)}
    | {f"LPT{number}" for number in range(1, 10)}
)
_PACKAGES = {"docx": lumeo_docx, "xlsx": lumeo_xlsx}
_REFUSALS = (lumeo_docx.Refusal, lumeo_xlsx.Refusal, lumeo_pptx.Refusal)
_DEFAULT_TEMPLATE = "lumeo-base"
_PPTX_TEMPLATES = {_DEFAULT_TEMPLATE: Path(__file__).resolve().parent / "templates" / "lumeo-base.pptx"}


class _ToolRefusal(Exception):
    def __init__(self, kind: str, why: str, where: str | None = None) -> None:
        super().__init__(why)
        self.kind = kind
        self.why = why
        self.where = where

    def to_dict(self) -> dict[str, Any]:
        return {"kind": self.kind, "where": self.where, "why": self.why, "retryable": False, "options": []}


def _cap_ops(ops: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if len(json.dumps(ops)) > _MAX_OPS_BYTES:
        raise ValueError(f"ops exceed {_MAX_OPS_BYTES} bytes")
    return ops


_Ops = Annotated[
    list[dict[str, Any]],
    Field(min_length=1, max_length=_MAX_OPS),
    AfterValidator(_cap_ops),
]
_SheetName = Annotated[str, StringConstraints(min_length=1, max_length=31)]


class _Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class _CreateInput(_Input):
    path: str
    ops: _Ops
    overwrite: bool = False


class _CreateDocxInput(_CreateInput):
    path: str = Field(pattern=f"^{_NAME_STEM}\\.docx$")


class _CreateXlsxInput(_CreateInput):
    path: str = Field(pattern=f"^{_NAME_STEM}\\.xlsx$")
    sheets: list[_SheetName] = Field(min_length=1, max_length=32)


class _CreatePptxInput(_CreateInput):
    path: str = Field(pattern=f"^{_NAME_STEM}\\.pptx$")
    template: Literal["lumeo-base"] = _DEFAULT_TEMPLATE


class _DocumentOpsInput(_Input):
    format: Literal["docx", "xlsx", "pptx"]
    ops: list[str] = Field(default_factory=list, max_length=_MAX_OP_NAMES)


class _FileInput(_Input):
    path: str = Field(pattern=f"^{_NAME_STEM}\\.(docx|xlsx)$")


class _ReadDocumentInput(_FileInput):
    target: str = Field(default="", max_length=120)
    offset: int = Field(default=0, ge=0)
    limit: int = Field(default=200, ge=1, le=200)


class _InspectDocumentInput(_FileInput):
    budget: int = Field(default=1500, ge=200, le=4000)


def _tool(name: str, description: str, model: type[BaseModel]) -> dict[str, Any]:
    return {"name": name, "description": description, "input_schema": model.model_json_schema()}


TOOLS: list[dict[str, Any]] = [
    _tool(
        "create_docx",
        "Create a Word document in files/ from document ops. Call document_ops with format docx first. "
        "Refuses to replace an existing file unless overwrite is true.",
        _CreateDocxInput,
    ),
    _tool(
        "create_xlsx",
        "Create an Excel workbook in files/ with the named sheets, then apply ops. Call document_ops with "
        "format xlsx first. Refuses to replace an existing file unless overwrite is true.",
        _CreateXlsxInput,
    ),
    _tool(
        "create_pptx",
        "Create a PowerPoint deck in files/ from the lumeo-base template (no slides), then apply ops. "
        "Call document_ops with format pptx first. Refuses to replace an existing file unless overwrite is true.",
        _CreatePptxInput,
    ),
    _tool(
        "document_ops",
        "Return the op schema for format docx, xlsx or pptx, optionally filtered to the named ops. "
        "Read it before writing ops.",
        _DocumentOpsInput,
    ),
    _tool(
        "read_document",
        "Read a document in files/ by file name. Without target, returns an outline. With target, returns "
        "that part, such as body, p4-p9 or a sheet range.",
        _ReadDocumentInput,
    ),
    _tool(
        "inspect_document",
        "Return size, sha256, revision, verification and outline of a document in files/ by file name.",
        _InspectDocumentInput,
    ),
]


def dispatch(name: str, input: dict[str, Any], workspace: Path) -> dict[str, Any]:
    handler = _HANDLERS.get(name)
    if handler is None:
        return {"ok": False, "refusal": _ToolRefusal("unknown_tool", f"no tool named {name}").to_dict()}
    try:
        return handler(input, Path(workspace))
    except (_ToolRefusal, *_REFUSALS) as refusal:
        return {"ok": False, "refusal": refusal.to_dict()}
    except OSError as error:
        return {"ok": False, "refusal": _ToolRefusal("io", f"file operation failed: {type(error).__name__}").to_dict()}


_InputT = TypeVar("_InputT", bound=_Input)


def _parse(model: type[_InputT], payload: dict[str, Any]) -> _InputT:
    try:
        return model.model_validate(payload)
    except ValidationError as error:
        problems = "; ".join(
            f"{'.'.join(str(part) for part in problem['loc']) or 'input'}: {problem['msg']}"
            for problem in error.errors()
        )
        raise _ToolRefusal("invalid_input", problems) from None


def _confine(workspace: Path, name: str, fmt: str) -> Path:
    if not re.fullmatch(rf"{_NAME_STEM}\.{fmt}", name):
        raise _ToolRefusal("path", f"path must be a plain file name ending in .{fmt}", "path")
    if name.split(".", 1)[0].upper() in _RESERVED_NAMES:
        raise _ToolRefusal("path", "path uses a reserved device name", "path")
    files_dir = Path(os.path.realpath(workspace)) / "files"
    target = files_dir / name
    resolved = Path(os.path.realpath(target))
    if resolved != target or not resolved.is_relative_to(files_dir):
        raise _ToolRefusal("path", "files/ or the target is a symbolic link", "path")
    return target


def _relative(name: str) -> str:
    return f"files/{name}"


def _artifact(fmt: str, target: Path) -> dict[str, Any]:
    content = target.read_bytes()
    return {
        "path": _relative(target.name),
        "format": fmt,
        "bytes": len(content),
        "sha256": hashlib.sha256(content).hexdigest(),
    }


def _not_passing(result: dict[str, Any]) -> list[dict[str, Any]]:
    return [check for check in result["checks"] if check["status"] != "pass"]


def _verify_summary(result: dict[str, Any]) -> dict[str, Any]:
    return {"passed": result["passed"], "warnings": len(_not_passing(result))}


def _changed(receipt: dict[str, Any]) -> list[dict[str, Any]]:
    kept: list[dict[str, Any]] = []
    for item in receipt.get("items", []):
        if len(json.dumps(kept + [item], default=str)) > _MAX_CHANGED_BYTES:
            break
        kept.append(item)
    return kept


def _create_package(fmt: str, path: Path, sheets: list[str] | None, template: str = _DEFAULT_TEMPLATE) -> Any:
    if fmt == "xlsx":
        return lumeo_xlsx.create(str(path), sheets=sheets)
    if fmt == "pptx":
        shutil.copyfile(_PPTX_TEMPLATES[template], path)
        return lumeo_pptx.open(str(path))
    return lumeo_docx.create(str(path))


def _create(
    fmt: str,
    workspace: Path,
    name: str,
    ops: list[dict[str, Any]],
    overwrite: bool,
    sheets: list[str] | None,
    template: str = _DEFAULT_TEMPLATE,
) -> dict[str, Any]:
    target = _confine(workspace, name, fmt)
    if target.exists() and not overwrite:
        raise _ToolRefusal("exists", f"{name} already exists; pass overwrite true to replace it", "path")
    target.parent.mkdir(parents=True, exist_ok=True)
    temp = target.parent / f".tmp-{uuid.uuid4().hex}.{fmt}"
    try:
        document = _create_package(fmt, temp, sheets, template)
        receipt = document.commit(ops, expect=document.revision)
        verify = document.verify()
        if not verify["passed"]:
            names = ", ".join(check["name"] for check in _not_passing(verify))
            raise _ToolRefusal("verify_failed", f"verification failed: {names}")
        document.save()
        os.chmod(temp, 0o600)
        if temp.stat().st_size > _MAX_FILE_BYTES:
            raise _ToolRefusal("too_large", f"document exceeds {_MAX_FILE_BYTES} bytes")
        os.replace(temp, target)
    finally:
        temp.unlink(missing_ok=True)
    return {
        "ok": True,
        **_artifact(fmt, target),
        "revision": document.revision,
        "verify": _verify_summary(verify),
        "changed": _changed(receipt),
    }


def _create_docx(payload: dict[str, Any], workspace: Path) -> dict[str, Any]:
    request = _parse(_CreateDocxInput, payload)
    return _create("docx", workspace, request.path, request.ops, request.overwrite, None)


def _create_xlsx(payload: dict[str, Any], workspace: Path) -> dict[str, Any]:
    request = _parse(_CreateXlsxInput, payload)
    return _create("xlsx", workspace, request.path, request.ops, request.overwrite, request.sheets)


def _create_pptx(payload: dict[str, Any], workspace: Path) -> dict[str, Any]:
    request = _parse(_CreatePptxInput, payload)
    result = _create("pptx", workspace, request.path, request.ops, request.overwrite, None, request.template)
    return {**result, "template": request.template}


@functools.cache
def _op_schema(fmt: str) -> dict[str, Any]:
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as scratch:
        document = _create_package(fmt, Path(scratch) / f"schema.{fmt}", None)
        return document.op_schema()


def _document_ops(payload: dict[str, Any], workspace: Path) -> dict[str, Any]:
    request = _parse(_DocumentOpsInput, payload)
    schema = _op_schema(request.format)
    known = {entry["op"] for entry in schema["ops"]}
    unknown = [name for name in request.ops if name not in known]
    if unknown:
        raise _ToolRefusal("unknown_op", f"no {request.format} op named {', '.join(unknown)}")
    selected = [entry for entry in schema["ops"] if not request.ops or entry["op"] in request.ops]
    return {"ok": True, **schema, "ops": selected}


def _open_existing(workspace: Path, name: str) -> tuple[str, Path, Any]:
    fmt = "docx" if name.endswith(".docx") else "xlsx"
    target = _confine(workspace, name, fmt)
    if not target.is_file():
        raise _ToolRefusal("not_found", f"{name} is not in files/", "path")
    return fmt, target, _PACKAGES[fmt].open(str(target))


def _read_document(payload: dict[str, Any], workspace: Path) -> dict[str, Any]:
    request = _parse(_ReadDocumentInput, payload)
    fmt, _, document = _open_existing(workspace, request.path)
    if request.target:
        content = document.read(request.target, offset=request.offset, limit=request.limit)
    else:
        content = document.outline(budget=_OUTLINE_BUDGET)
    return {"ok": True, "path": _relative(request.path), "format": fmt, "content": content}


def _inspect_document(payload: dict[str, Any], workspace: Path) -> dict[str, Any]:
    request = _parse(_InspectDocumentInput, payload)
    fmt, target, document = _open_existing(workspace, request.path)
    return {
        "ok": True,
        **_artifact(fmt, target),
        "revision": document.revision,
        "verify": _verify_summary(document.verify()),
        "outline": document.outline(budget=request.budget),
    }


_HANDLERS: dict[str, Callable[[dict[str, Any], Path], dict[str, Any]]] = {
    "create_docx": _create_docx,
    "create_xlsx": _create_xlsx,
    "create_pptx": _create_pptx,
    "document_ops": _document_ops,
    "read_document": _read_document,
    "inspect_document": _inspect_document,
}
