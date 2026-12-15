import html
import importlib.metadata
from collections.abc import Callable, Mapping
from datetime import datetime
from pathlib import PurePosixPath
from typing import Any

from lumeo_harness import theme

Run = Mapping[str, Any]
Section = Callable[[Run], str]

PROMPT_LIMIT = 140
SUMMARY_LIMIT = 320
OUTLINE_LIMIT = 6
WORDMARK = "LUMEO"
CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"
NAV_LINKS = (("summary", "Summary"), ("documents", "Documents"), ("steps", "Steps"), ("evidence", "Evidence"))
FLAGGED_STATUSES = frozenset({"warn", "fail"})
THEME_SCRIPT = (
    "const root=document.documentElement;"
    'document.querySelector(".icon-btn").addEventListener("click",()=>{'
    'root.dataset.theme=root.dataset.theme==="light"?"dark":"light"})'
)
PAGE_CSS = """
.wordmark{flex-shrink:0;font-family:var(--font-display);font-size:20px;letter-spacing:-0.02em;color:var(--fg)}
.links{display:flex;gap:24px;min-width:0;overflow-x:auto;scrollbar-width:none}
.links::-webkit-scrollbar{display:none}
.links a{white-space:nowrap}
.icon-btn{flex-shrink:0}
h1,h2,.sub{overflow-wrap:anywhere}
.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;margin-top:48px}
.card{display:flex;flex-direction:column;align-items:flex-start;gap:16px;min-width:0}
.card h3{margin:0;overflow-wrap:anywhere}
.card .btn{margin-top:auto}
.meta{margin:0;font-family:var(--font-mono);font-size:12px;line-height:1.5;color:var(--faint);overflow-wrap:anywhere}
.outline{margin:0;padding:0;list-style:none;align-self:stretch;color:var(--muted);font-size:14px}
.outline li{padding:8px 0;border-top:1px solid var(--line);overflow-wrap:anywhere}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:24px;margin:56px 0 0;font-variant-numeric:tabular-nums}
.stats div{min-width:0}
.stats dd{margin:8px 0 0;font-family:var(--font-display);font-size:32px;line-height:1.1;color:var(--fg)}
.verdict{margin:32px 0 0;max-width:46ch}
.scroll{overflow-x:auto}
.chain{display:grid;gap:16px;margin:48px 0 24px;font-family:var(--font-mono);font-size:13px;overflow-wrap:anywhere}
.chain div{display:grid;gap:4px}
.chain dd{margin:0}
.foot{padding-block:40px;border-top:1px solid var(--line)}
@media (max-width:900px){.cards{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:520px){.cards{grid-template-columns:minmax(0,1fr)}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.nav{gap:12px}.links{gap:14px;-webkit-mask-image:linear-gradient(90deg,#000 80%,transparent);mask-image:linear-gradient(90deg,#000 80%,transparent)}.links a{font-size:11px;letter-spacing:.08em}}
"""


def _e(value: object) -> str:
    return html.escape("" if value is None else str(value))


def _text(source: Run, key: str) -> str:
    return str(source.get(key) or "")


def _clip(text: str, limit: int) -> str:
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _artifacts(run: Run) -> list[Run]:
    return list(run.get("artifacts") or [])


def _steps_of(run: Run) -> list[Run]:
    return list(run.get("steps") or [])


def _noun(count: int) -> str:
    return "document" if count == 1 else "documents"


def _verified(artifact: Run) -> bool:
    return (artifact.get("verify") or {}).get("passed") is True


def _verdict(run: Run, artifacts: list[Run]) -> tuple[str, str]:
    verified = sum(_verified(artifact) for artifact in artifacts)
    if run.get("status") == "completed" and artifacts and verified == len(artifacts):
        return "ok", f"{verified} {_noun(verified)} verified"
    parts = [_text(run, "status") or "unknown", _text(run, "stop_reason") or "unknown"]
    if not artifacts:
        parts.append("no documents produced")
    elif verified < len(artifacts):
        parts.append(f"{len(artifacts) - verified} not verified")
    return "no", " · ".join(parts)


def _duration(run: Run) -> str:
    try:
        started = datetime.fromisoformat(_text(run, "started_at"))
        finished = datetime.fromisoformat(_text(run, "finished_at"))
    except (TypeError, ValueError):
        return "-"
    return f"{(finished - started).total_seconds():.1f} s"


def _refusals(steps: list[Run]) -> int:
    return sum(1 for step in steps if step.get("ok") is not True)


def _artifact_href(path: str) -> str | None:
    pure = PurePosixPath(path)
    if pure.is_absolute() or len(pure.parts) != 2 or pure.parts[0] != "files" or ".." in pure.parts:
        return None
    return pure.as_posix()


def _version() -> str:
    try:
        return importlib.metadata.version("lumeo-harness")
    except importlib.metadata.PackageNotFoundError:
        return "dev"


def _header() -> str:
    links = "".join(f'<a href="#{anchor}">{label}</a>' for anchor, label in NAV_LINKS)
    return (
        '<header class="nav solid">'
        f'<span class="wordmark">{WORDMARK}</span>'
        f'<nav class="links" aria-label="Run sections">{links}</nav>'
        '<button class="icon-btn" type="button" aria-label="Toggle theme">'
        '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">'
        '<circle cx="12" cy="12" r="8.25" fill="none" stroke="currentColor" stroke-width="1.5"/>'
        '<path d="M12 3.75a8.25 8.25 0 0 1 0 16.5z" fill="currentColor"/>'
        "</svg></button>"
        "</header>"
    )


def _stats(run: Run, artifacts: list[Run], steps: list[Run]) -> str:
    items = (
        ("Documents", str(len(artifacts))),
        ("Tool calls", str(len(steps))),
        ("Refusals", str(_refusals(steps))),
        ("Duration", _duration(run)),
    )
    cells = "".join(
        f'<div><dt class="label">{_e(label)}</dt><dd>{_e(value)}</dd></div>' for label, value in items
    )
    return f'<dl class="stats">{cells}</dl>'


def _summary(run: Run) -> str:
    artifacts = _artifacts(run)
    steps = _steps_of(run)
    verdict_class, verdict_text = _verdict(run, artifacts)
    eyebrow = " · ".join(part for part in ("RUN", _text(run, "started_at")[:10], _text(run, "id")) if part)
    return (
        '<section id="summary" class="section wrap">'
        f'<p class="label">{_e(eyebrow)}</p>'
        f"<h1>{_e(_clip(_text(run, 'prompt'), PROMPT_LIMIT))}</h1>"
        f'<p class="sub">{_e(_clip(_text(run, "final_text"), SUMMARY_LIMIT))}</p>'
        f'<p class="verdict {verdict_class}">{_e(verdict_text)}</p>'
        f"{_stats(run, artifacts, steps)}"
        "</section>"
    )


def _card(artifact: Run) -> str:
    path = _text(artifact, "path")
    passed = _verified(artifact)
    chip_class = "ok" if passed else "no"
    verdict_word = "verified" if passed else "not verified"
    warnings = (artifact.get("verify") or {}).get("warnings", 0)
    meta = f"{_e(artifact.get('bytes'))} bytes · sha256 {_e(_text(artifact, 'sha256')[:12])} · rev {_e(artifact.get('revision'))}"
    outline = "".join(f"<li>{_e(item)}</li>" for item in list(artifact.get("outline") or [])[:OUTLINE_LIMIT])
    href = _artifact_href(path)
    link = f'<a class="btn btn-line" href="{_e(href)}">Open file</a>' if href else ""
    return (
        '<article class="panel card">'
        f'<span class="chip {chip_class}">{_e(_text(artifact, "format").upper())}</span>'
        f"<h3>{_e(PurePosixPath(path).name)}</h3>"
        f'<p class="meta">{meta}</p>'
        f'<ul class="outline">{outline}</ul>'
        f'<p class="meta">{verdict_word} · {_e(warnings)} warnings</p>'
        f"{link}"
        "</article>"
    )


def _documents(run: Run) -> str:
    artifacts = _artifacts(run)
    if not artifacts:
        return ""
    cards = "".join(_card(artifact) for artifact in artifacts)
    return (
        '<section id="documents" class="section wrap">'
        '<p class="label">Output</p><h2>Documents</h2>'
        f'<div class="cards">{cards}</div>'
        "</section>"
    )


def _step_row(step: Run) -> str:
    ok = step.get("ok") is True
    result = "ok" if ok else (_text(step, "refusal_kind") or "error")
    row_class = "" if ok else ' class="refused"'
    cells = (
        f'<td class="num">{_e(step.get("n"))}</td>'
        f"<td>{_e(step.get('tool'))}</td>"
        f"<td>{_e(step.get('path') or '-')}</td>"
        f"<td>{_e(result)}</td>"
        f'<td class="num">{_e(step.get("ms"))}</td>'
    )
    return f"<tr{row_class}>{cells}</tr>"


def _steps(run: Run) -> str:
    steps = _steps_of(run)
    if not steps:
        return ""
    rows = "".join(_step_row(step) for step in steps)
    return (
        '<section id="steps" class="section wrap">'
        '<p class="label">Trace</p><h2>Steps</h2>'
        '<div class="scroll"><table class="table">'
        '<thead><tr><th class="num">#</th><th>Tool</th><th>File</th><th>Result</th><th class="num">ms</th></tr></thead>'
        f"<tbody>{rows}</tbody></table></div>"
        "</section>"
    )


def _flagged_checks(run: Run) -> list[str]:
    items = []
    for artifact in _artifacts(run):
        name = PurePosixPath(_text(artifact, "path")).name
        for check in list((artifact.get("verify") or {}).get("checks") or []):
            if check.get("status") in FLAGGED_STATUSES:
                items.append(
                    f'<li><span class="chip no">{_e(check.get("status"))}</span> '
                    f"{_e(name)} · {_e(check.get('name'))} {_e(check.get('detail'))}</li>"
                )
    return items


def _evidence(run: Run) -> str:
    chain = (
        '<dl class="chain panel">'
        f'<div><dt class="label">Event hash</dt><dd>{_e(_text(run, "event_hash") or "-")}</dd></div>'
        f'<div><dt class="label">Previous hash</dt><dd>{_e(_text(run, "previous_hash") or "-")}</dd></div>'
        "</dl>"
    )
    flagged = _flagged_checks(run)
    if flagged:
        notes = f'<ul class="outline">{"".join(flagged)}</ul>'
    else:
        notes = '<p class="sub">No document checks flagged.</p>'
    return (
        '<section id="evidence" class="section wrap">'
        '<p class="label">Audit</p><h2>Evidence</h2>'
        f"{chain}"
        f"{notes}"
        '<p><a class="btn btn-line" href="run.json">Open run.json</a></p>'
        "</section>"
    )


def _footer() -> str:
    return f'<footer class="wrap foot"><p class="label">lumeo-harness {_e(_version())} · local file, no network requests</p></footer>'


def _document(run: Run, body: str) -> str:
    title = f"{_text(run, 'id')} · {WORDMARK}"
    return (
        "<!doctype html>"
        '<html lang="en">'
        "<head>"
        '<meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f'<meta http-equiv="Content-Security-Policy" content="{CSP}">'
        f"<title>{_e(title)}</title>"
        f"<style>{theme.css()}{PAGE_CSS}</style>"
        "</head>"
        "<body>"
        f"{_header()}<main>{body}</main>{_footer()}"
        f"<script>{THEME_SCRIPT}</script>"
        "</body></html>"
    )


SECTIONS: tuple[Section, ...] = (_summary, _documents, _steps, _evidence)


def render(run: Run) -> str:
    body = "".join(section(run) for section in SECTIONS)
    return _document(run, body)
