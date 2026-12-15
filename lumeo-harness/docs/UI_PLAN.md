# lumeo-harness: end-to-end agent run, website look, Lumeo Open Office documents

Status: plan only, 2026-12-15. Every builder brief must carry the no-comment rule (only shebangs and tool pragmas). Nothing here is committed, pushed or merged.

## a) Current state (read, and probed where marked)

Harness repo (branch `feat/harness-restructure`)
- The restructure landed while this plan was written (0c8f97a, then 7548fdb): code is in `lumeo/src/lumeo_harness/` (`harness.py`, `cli.py`, `__main__.py`, `connectors.py`, `catalog.json`, `graph.html`), tests in `lumeo/tests/`, a uv workspace (`pyproject.toml`, `lumeo/pyproject.toml`, entry point `lumeo = lumeo_harness.cli:main`, wheel artifacts `catalog.json` and `graph.html`), plus `AGENTS.md` (no comments, Pydantic at untrusted boundaries including model output, uv, Ruff, stdlib logging). `docs/PLAN.md` is another agent's connectors plan.
- `harness.py`: hash-chained `events` and content-addressed `objects` in `~/.lumeo/companies/SLUG/audit.db`; `cli.py` actions `import query show graph sync catalog`. `graph` fills `graph.html` by replacing `__EVENTS__`. Connectors are imported as `lumeo_harness.connectors`.
- There is no model, no agent loop and no tool registry anywhere in lumeo-harness. Goal 4 is entirely new work.
- The only output page is `graph.html` (19 lines): CSP `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'`, a searchable event list with a JSON detail pane. Its palette (`#101619`, `#80d3b7`, `border-radius:8px`, `system-ui`) does not match the website.
- `install.sh` now builds a venv and `pip install`s the package (line 92), so packaged files are those in the wheel `artifacts` list.
- Default interpreter is Python 3.13.5; neither `openbooks` nor `lumeo_docx` imports in it (probed).

Main website design system (`C:\Desktop\Lumeo\Main Website`)
- Source of truth: `app/globals.css` lines 8-54 and `design/DESIGN-SYSTEM.md` (§1-5). The header is `components/site/site-header.tsx`; the Lumeo Office post styles are `components/blog/lumeo-office/office.css` and `hero.css`.
- Dark (default) tokens: `--bg #0b0f08`, `--surface #1e2820`, `--surface-2 #2d3f31`, `--fg #eef0f3`, `--muted rgba(238,240,243,.64)`, `--faint rgba(238,240,243,.56)`, `--line rgba(238,240,243,.08)`, `--line-strong rgba(238,240,243,.22)`, `--verified #ade6c4`, `--accent-2 #ad8fd5`, `--refused #e6adad`, `--pending #ad8fd5`, `--on-accent #0b0f08`, `--verified-soft rgba(173,230,196,.12)`, `--refused-soft rgba(230,173,173,.12)`, `--plum #231d29`, `--plum-2 #352c41`.
- Light (`[data-theme="light"]`): `--bg #f7f9f6`, `--surface #ffffff`, `--surface-2 #eef2ed`, `--fg #0b0f08`, `--muted #52605a`, `--faint #5e6b65`, `--line rgba(11,15,8,.1)`, `--line-strong rgba(11,15,8,.3)`, `--verified #0e6a47`, `--accent-2 #6e4fa6`, `--refused #ae453d`, `--on-accent #ffffff`, soft tints at .1.
- Type: Geist (display, weight 400, h1 `clamp(40px,6.4vw,80px)` tracking -0.04em, h2 `clamp(30px,4.2vw,48px)` -0.035em), Inter body `400 16px/1.6`, h3 Inter 500 `clamp(20px,2.2vw,24px)`, Geist Mono labels `500 12px/1.4`, tracking .14em, uppercase. Never above weight 500. All figures `tabular-nums`.
- Layout: `--max 1280px`, gutter `max(20px, safe-area)`, nav height 68px, section padding `clamp(88px,13vw,160px)`, grids `minmax(0,Nfr)`. Breakpoints in use: 900, 820, 760, 520, 480 px.
- Components: radius 0 everywhere (glass 20px only), hairlines and no shadows, `.panel`, `.btn-ink`/`.btn-line` with up-right arrow nudge, `.chip` with the 6px dot (the only circle), `.verdict` with a 2px left border, tables with horizontal rules only and right-aligned numbers, 8px square bars, plum bloom bottom-right in dark only, `--ease cubic-bezier(0.16,1,0.3,1)`.
- Header: fixed `.nav`, logo left, nav links (Research, Method, Products, Manifesto, Writing) right, theme toggle `.icon-btn`, CTA `.btn-ink`; solid blurred background after scroll.
- Fonts come from `next/font/google`. No font files, logos or images will be copied; the harness uses font stacks naming Geist, Inter and Geist Mono with system fallbacks.

Lumeo Open Office (`.tmp/lumeo-office-sdk`, installed copies, all 0.1.0; READMEs and `docs/API.md` read from `.tmp/lumeo-office-upstream/{docx,pptx,xlsx}.zip`; the upstream folders themselves are empty)
- Shared Python surface: `open(path) -> Document`; `create(...)`; `Document.outline(budget=2000)`, `read(target, offset=0, limit=200)`, `find(query)`, `explain(target)`, `plan(ops)`, `commit(ops, expect=None)`, `verify() -> {passed, checks[]}`, `undo(steps=1)`, `save(path=None)`, `op_schema()`; properties `revision`, `format`, `path`. Every failure raises `Refusal` with `kind`, `where_`, `why`, `retryable`, `options`, and `to_dict()`.
- `lumeo_docx.create(path, overwrite=False, created=None)`: probed OK, blank doc has one paragraph `p1`, `verify()["passed"]` True. 40 ops including `insert_paragraph`, `insert_blocks` (headings, paragraphs, lists, tables), `set_header`, `set_footer`, `add_comment`, `set_cell`.
- `lumeo_xlsx.create(path, sheets=None, overwrite=False, created=None)`: probed OK. 25 ops including `set`, `set_range`, `set_formula`, `add_sheet`, `set_number_format`, `set_style`, `set_column_width`, `freeze_panes`, `add_chart` (column, bar, line, pie). Values recalculate through IronCalc.
- `lumeo_pptx`: exports `create`, but the probe returned `Refusal unsupported_structure: creating new 'pptx' files is not supported; this build edits existing pptx files and creates none`. Its API.md lists no `create`. It edits existing decks: 27 ops including `add_slide` (from a named layout, `title`, `body`), `duplicate_slide`, `delete_slide`, `set_text`, `set_notes`, `apply_layout`, `import_slide`, `append_deck`, `set_chart_data`, `replace_image`.
- Each package also ships a CLI and an MCP server (`open, outline, read, find, explain, plan, commit, verify, undo, save, close, op_schema`, plus `create` for docx and xlsx). All run locally, no network, and refuse hostile zips per their READMEs (not re-tested here).
- Distribution: only `cp39-abi3-win_amd64` wheels exist locally (`.tmp/lumeo-office-wheels`). PyPI availability of `lumeo-docx`, `lumeo-pptx`, `lumeo-xlsx` is unverified.

## b) Target design: the run page

One run produces `~/.lumeo/companies/SLUG/runs/RUN_ID/` with `files/`, `run.json` and `index.html`. The page is rendered only from `run.json`; no other input.

`run.json` contract (`"schema": "lumeo.run.v1"`)
```
{"schema":"lumeo.run.v1","id":"20261215T101500Z-3f9a","company":"demo","prompt":"...","model":"<LUMEO_MODEL>",
 "started_at":"...","finished_at":"...","status":"done|stopped|failed","stop_reason":"end_turn|max_turns|error",
 "final_text":"...","event_hash":"<64 hex>","previous_hash":"<64 hex>",
 "steps":[{"n":1,"tool":"create_docx","path":"files/memo.docx","ok":true,"refusal_kind":null,"ms":41}],
 "artifacts":[{"path":"files/memo.docx","format":"docx","bytes":10422,"sha256":"<64 hex>","revision":"...",
   "verify":{"passed":true,"warnings":0},"outline":["Heading text", "..."]}]}
```

Page structure, mirroring the website section vocabulary (eyebrow label, Geist heading, body, panels, hairline dividers)
1. Header `.nav.solid`, fixed, 68px: text wordmark "LUMEO" left; anchors `Summary`, `Documents`, `Steps`, `Evidence` right; theme toggle `.icon-btn` that flips `data-theme` on `<html>`. No CTA, no outbound links.
2. `#summary` hero: `.label` eyebrow `RUN · DATE · ID`; `h1` the prompt (first 140 chars, escaped); `.sub` the model's final text (first 320 chars, 46ch measure); one `.verdict.ok` ("3 documents verified") or `.verdict.no` (stop reason); a stats row in mono tabular figures: documents, tool calls, refusals, duration.
3. `#documents`: grid `repeat(3, minmax(0,1fr))`, 2 columns under 900px, 1 under 520px. Each card is a `.panel`: `.chip` with dot and DOCX/PPTX/XLSX, `h3` file name, mono meta (bytes, sha256 first 12, revision), outline list (docx headings, pptx slide titles, xlsx sheet names, max 6 items), verify verdict, `.btn-line` "Open file" with a relative `href` to `files/NAME`.
4. `#steps`: data table, columns `#`, tool, file, result, ms; horizontal rules only, numbers right-aligned, refused rows coloured `--refused`.
5. `#evidence`: event hash and previous hash in mono, link to `run.json`, any verify checks with status warn or fail.
6. Footer: hairline top, mono label naming the harness version and "local file, no network requests".

Rules
- Tokens live once in `theme.json`; `theme.css()` renders `:root` and `:root[data-theme="light"]` custom properties plus base, nav, panel, btn, chip, verdict, table rules. Components use only `var(--...)`, never hex.
- CSP stays `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'`. The only script is the theme toggle. The plum bloom (radial gradients) is kept; the grain (a data: SVG) is dropped so no `img-src` is needed.
- Every string from `run.json` goes through `html.escape`; hrefs are built only from artifact paths that already passed workspace confinement.
- Sections render from a fixed tuple of section builders; an empty section is omitted, so a run with zero artifacts or zero steps still renders.
- `graph.html` is restyled with the same tokens (pasted output of `theme.css()`, enforced equal by a test), keeping `__EVENTS__` and its CSP, so the existing `graph` action needs no change.
- Reduced motion respected; focus ring `2px solid var(--verified)`; contrast floors from DESIGN-SYSTEM.md §8 (mint never carries text in light).

## c) Tool design: the model calls Lumeo Open Office itself

`tools.py` exposes `TOOLS` (a list of `{name, description, input_schema}`) and `dispatch(name, input, workspace) -> dict`. The agent loop (`agent.py`) sends `TOOLS` to the model, executes whatever tool calls the model returns, and sends results back. The harness contains no document flow: which files exist, their content, ops and order are chosen by the model. Tool results never raise to the loop; refusals come back as data so the model can act on `options`.

Schemas (JSON Schema, `additionalProperties: false` on every object)
- `create_docx`: `{"path": string pattern ^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.docx$, "ops": array of object, 1..300 items, "overwrite": boolean default false}`
- `create_xlsx`: `{"path": ...\.xlsx$, "sheets": array of string 1..32, each 1..31 chars, "ops": array 1..300, "overwrite": boolean}`
- `create_pptx`: `{"path": ...\.pptx$, "template": enum ["lumeo-base"] default "lumeo-base", "ops": array 1..300, "overwrite": boolean}`
- `document_ops`: `{"format": enum ["docx","pptx","xlsx"], "ops": array of string, optional, max 20}` returns `op_schema()` entries (filtered when names are given), so the model learns ops from the packages, not from harness prose.
- `read_document`: `{"path": string, "target": string max 120, optional, "offset": integer >= 0, "limit": integer 1..200}` returns `Document.read(...)`, or `outline(budget=2000)` when no target.
- `inspect_document`: `{"path": string, "budget": integer 200..4000 default 1500}` returns `{format, bytes, sha256, revision, verify, outline}`.

Execution of a create tool
1. Confine `path` (section f). Refuse if the target exists and `overwrite` is false.
2. docx and xlsx: `create()` at `files/.tmp-<uuid>.<ext>`. pptx: copy `templates/lumeo-base.pptx` to that temp path and `open()` it.
3. `commit(ops, expect=doc.revision)`, then `verify()`. On `passed`, `save()` and `os.replace` the temp file onto the target. On a `Refusal` or a failed verify, delete the temp file and return `{"ok": false, "refusal": r.to_dict()}` (or the failing checks).
4. Success returns `{"ok": true, "path": "files/memo.docx", "format", "bytes", "sha256", "revision", "verify": {"passed": true, "warnings": n}, "changed": <receipt summary, max 2 KB>}`. Paths returned to the model are always workspace-relative; the home directory never appears.

Agent loop (`agent.py`)
- `Model` protocol with `next(system, messages, tools) -> {"stop_reason", "content": [blocks]}`; two implementations: `AnthropicModel` (stdlib `urllib`, POST `https://api.anthropic.com/v1/messages`, headers `x-api-key` from `ANTHROPIC_API_KEY` and `anthropic-version`, model id from required env `LUMEO_MODEL`, 120 s timeout, 2 retries on 429 or 5xx honouring `retry-after` up to 30 s) and `ScriptedModel` (replays a JSON list of turns, for offline tests). Request and response shapes (`tool_use`, `tool_result`, `is_error`, `stop_reason`) must be checked against current API docs before the build; no model id is pinned in code.
- Loop limits: 24 turns, 60 tool calls, 8 artifacts, 300 ops per call; on any limit the run ends with `status: stopped`. Each tool call becomes a step; the run becomes one chained harness event with `inputs: [sha256(prompt)]`, `outputs: [artifact sha256...]`.
- System prompt (fixed text): the user's request, the six tools, "call document_ops before writing ops for a format", "every file you make must come from a create tool", "finish with a short plain-text summary". It names no document types to produce.

## d) End-to-end definition

Command: `python -m lumeo_harness.run "Prepare a Q4 board pack: a memo, a five-slide deck and a budget workbook" --company demo` (with `--script FILE` to use `ScriptedModel`). It creates the run folder, runs the loop, writes `run.json` and `index.html`, appends the harness event, and prints one JSON line `{"run", "status", "artifacts", "page"}`.

Test `lumeo/tests/test_e2e.py`, offline and deterministic:
- `HOME`/`USERPROFILE` patched to a temp dir; `ScriptedModel` replays `lumeo/tests/fixtures/board_pack.script.json`, a recorded transcript of a model calling `document_ops`, `create_docx`, `create_pptx`, `create_xlsx`, `inspect_document`, then ending. The script is test data, not harness code.
- Asserts: exactly one `.docx`, `.pptx`, `.xlsx` exist under `files/`; each is a zip (`zipfile.is_zipfile`); each reopens with `lumeo_docx.open`, `lumeo_pptx.open`, `lumeo_xlsx.open` and `verify()["passed"]` is True; the xlsx reads back a formula value; `run.json` validates against the v1 keys with three artifacts and matching sha256; `index.html` contains each file name, the CSP meta tag, no `http://` or `https://` in any `src` or `href`; the audit chain still verifies via `history()`.
- A second case scripts `create_docx` with path `../escape.docx` and asserts a refusal step, no file outside `files/`, and `status: done`.
- `test_live_e2e` runs the same assertions with `AnthropicModel`, skipped unless `LUMEO_LIVE=1` and `ANTHROPIC_API_KEY` are set. This is the only test that proves a real model chooses the tools; it is not part of CI.

## e) Work packages (Haiku builders, disjoint files, run from `lumeo-harness`)

Every acceptance command below is run from `lumeo-harness`, and `python -m unittest X` is shorthand for `uv run python -m unittest discover -s lumeo/tests -t lumeo/tests -p X.py` (the documented test command, narrowed), with `PYTHONPATH` set to `../.tmp/lumeo-office-sdk` until the integrator adds the office packages as dependencies. Each builder also runs `uv run ruff check lumeo/src lumeo/tests`. Tool and model-output parsing uses Pydantic per `AGENTS.md`; the integrator adds `pydantic` and the three office packages to `lumeo/pyproject.toml` before WP3 merges. Builders must not touch `harness.py`, `connectors.py`, `catalog.json`, `install.sh`, `README.md`, `docs/PLAN.md` or anything outside `lumeo-harness`.

WP0 (done, owned by the haiku-restructure agent): the package layout above. Builders also must not touch `cli.py`, `harness.py`, both `pyproject.toml` files or `AGENTS.md`.

WP1 Theme tokens
- Owns: `lumeo/src/lumeo_harness/theme.json`, `lumeo/src/lumeo_harness/theme.py`, `lumeo/tests/test_theme.py`.
- Builds: `theme.json` with `dark`, `light`, `fonts`, `type`, `layout` (max, gutter, nav height, section padding), `breakpoints` [900,820,760,520,480], values copied from section a; `css() -> str` producing custom properties and the component rules listed in section b.
- Accept: `python -m unittest test_theme` covers: every token in section a present with the exact value; `css()` contains no `border-radius` other than `0` and `var(--glass-radius)`; no `font-weight` above 500; no hex outside the two token blocks; light `--verified` on light `--bg` has contrast >= 4.5:1 (computed in the test).

WP2 Run page and graph restyle
- Owns: `lumeo/src/lumeo_harness/page.py`, `lumeo/src/lumeo_harness/graph.html`, `lumeo/tests/test_page.py`, `lumeo/tests/fixtures/run_sample.json`.
- Builds: `render(run: dict) -> str` per section b; restyle `graph.html` with `theme.css()` output, keeping `__EVENTS__` and its CSP.
- Accept: `python -m unittest test_page` covers: header with four anchors and toggle; one card per artifact; a prompt containing `<script>` appears escaped; zero-artifact and `failed` runs render with `.verdict.no`; no external URL; CSP meta present; `graph.html` contains `theme.css()` verbatim and still has `__EVENTS__`.
- Starts after WP1 lands, or in parallel against the contract `theme.css() -> str`.

WP3 Document tools
- Owns: `lumeo/src/lumeo_harness/tools.py`, `lumeo/src/lumeo_harness/templates/lumeo-base.pptx`, `lumeo/src/lumeo_harness/templates/NOTICE`, `lumeo/tests/test_tools.py`.
- Builds: `TOOLS`, `dispatch`, `confine(workspace, path, ext)`, the six tools in section c. Template: produce `lumeo-base.pptx` once, outside the repo, by opening the MIT-licensed `pptx--template-format-audit--account-template.pptx` from `pptx.zip` with `lumeo_pptx` and deleting its slides (keep one title slide if the engine refuses to delete the last); record the source and MIT notice in `NOTICE`.
- Accept: `python -m unittest test_tools` covers: each create tool produces a file that reopens and verifies; `document_ops` returns real op names for all three formats; refusals come back as `{"ok": false, "refusal": {...}}` and leave no temp file; refused paths: `../x.docx`, absolute, drive-letter, `CON.docx`, wrong extension, symlink inside `files/` pointing out; existing file kept unless `overwrite`; 301 ops refused before any write.

WP4 Agent loop, CLI and end-to-end test
- Owns: `lumeo/src/lumeo_harness/agent.py`, `lumeo/src/lumeo_harness/run.py`, `lumeo/tests/test_e2e.py`, `lumeo/tests/fixtures/board_pack.script.json`.
- Builds: section c loop, `run.py` CLI and run-folder writing, harness event append through the existing `store()`/`history()` functions (imported, not edited), section d tests.
- Accept: `python -m unittest test_e2e` (live case skips without env). Also: `ANTHROPIC_API_KEY` value never appears in any exception text, log or `run.json` (asserted with a sentinel value); limits end the run with `status: stopped`.
- Escalate to a Sonnet builder if the Haiku builder fails the loop twice; it is the one package with real judgment.

Sequencing
1. Integrator dependency step (item 6, first half). 2. WP1 and WP3 in parallel. 3. WP2 after WP1. 4. WP4 after WP2 and WP3 (may build earlier against the `render` and `dispatch` contracts). 5. Gate: `python -m unittest discover -s lumeo/tests` green, then one live run by the outer agent and a manual look at `index.html` in both themes at 1280, 820 and 375 px.
6. Integrator, before WP3 and after the gate: dependencies in `lumeo/pyproject.toml` (pydantic, lumeo-docx, lumeo-pptx, lumeo-xlsx), wheel `artifacts` for `theme.json` and `templates/lumeo-base.pptx`, `run` added to `cli.py` choices, and `install.sh` if it still copies a file list. These files are outside every package above on purpose.

## f) Risks, gaps and scope

Gaps the packages cannot close
- pptx creation is not supported by `lumeo_pptx` 0.1.0 (verified refusal). `create_pptx` therefore depends on a template deck. The interim template derives from a third-party MIT fixture, so it carries that fixture's layouts and look, not Lumeo's. Real fixes: ask upstream for pptx `create` (`crates/lumeo-office/src/blank.rs` already does docx and xlsx), or have a designer supply a Lumeo-branded `lumeo-base.pptx`. This is the biggest risk.
- Whether `lumeo_pptx` opens a zero-slide deck and whether `delete_slide` accepts the last slide is unverified; WP3 checks it first.
- xlsx ops cannot add whole-row or column styles, new conditional-format rules or chart series edits (xlsx README). docx and pptx cannot render to images or PDF, so the page shows outlines, not thumbnails.
- Only Windows wheels exist locally; Linux and macOS installs need upstream wheels or a Rust build. PyPI publication is unverified. `install.sh` does not install the office packages or OpenBooks today.
- Fonts render as Geist, Inter and Geist Mono only when installed locally; otherwise system fonts. Embedding font files is out of scope.

Security of generated files
- `confine`: relative name only, single segment under `files/`, regex in section c, reject reserved Windows device names, resolve and require `is_relative_to(files_dir)`, refuse when the target or any parent is a symlink, write via temp file plus `os.replace`, process umask 077 so files are 0600 on POSIX. Max 8 artifacts and 25 MB per file per run.
- Ops come from the model and are untrusted: size-capped before parsing, passed only to `commit`, never to a shell, path API or `eval`. Package `trusted_limits` stays at defaults. Document text read back is data, never instructions to the harness.
- Data egress: goal 4 sends the prompt and tool results (outlines of files the agent made) to the model provider. `docs/PLAN.md` section e lists "LLM calls from the harness" as out of scope; the principal must decide which plan wins before WP4 ships. Under this plan the loop never sends audit-chain events, company objects, OpenBooks imports or environment values.
- The API key is read from the environment at call time and never written to `run.json`, events or errors. No `.env` file is read by the harness.

Out of scope
- Editing existing user documents (an `edit_document` tool is a later addition on the same `commit` path), PDF export, slide thumbnails, a live server or web UI, multi-user access, porting the Next.js site, copying website assets, model choice logic, and any change to the OpenBooks or Lumeo Office packages.
