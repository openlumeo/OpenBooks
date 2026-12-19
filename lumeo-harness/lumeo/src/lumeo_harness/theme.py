import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any

THEME_PATH = Path(__file__).with_name("theme.json")
ROOT_SELECTOR = ":root"
LIGHT_SELECTOR = ':root[data-theme="light"]'
REDUCED_MOTION_RULE = """@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
"""


def load_theme() -> dict[str, Any]:
    return json.loads(THEME_PATH.read_text(encoding="utf-8"))


def _variables(tokens: Mapping[str, object], prefix: str = "") -> dict[str, object]:
    return {f"--{prefix}{name}": value for name, value in tokens.items()}


def _rule(selector: str, declarations: Mapping[str, object]) -> str:
    body = "".join(f"  {prop}: {value};\n" for prop, value in declarations.items())
    return f"{selector} {{\n{body}}}\n"


def _root_rule(theme: dict[str, Any]) -> str:
    variables = {
        **_variables(theme["dark"]),
        **_variables(theme["fonts"], prefix="font-"),
        **_variables(theme["layout"]),
        **_variables({"glass-radius": theme["radius"]["glass"], "ease": theme["motion"]["ease"]}),
    }
    return _rule(ROOT_SELECTOR, variables)


def _light_rule(theme: dict[str, Any]) -> str:
    return _rule(LIGHT_SELECTOR, _variables(theme["light"]))


def _type_style(style: Mapping[str, Any]) -> dict[str, object]:
    return {
        "font-family": f"var(--font-{style['font']})",
        "font-size": style["size"],
        "font-weight": str(style["weight"]),
        "letter-spacing": style.get("tracking", "normal"),
        "line-height": style.get("line", "normal"),
        "text-transform": style.get("transform", "none"),
    }


def _typography(theme: dict[str, Any]) -> str:
    scale = theme["type"]
    label = _type_style(scale["label"])
    return "".join(
        [
            _rule("html", {"color-scheme": "dark"}),
            _rule('html[data-theme="light"]', {"color-scheme": "light"}),
            _rule("*, *::before, *::after", {"box-sizing": "border-box"}),
            _rule(
                "body",
                {
                    **_type_style(scale["body"]),
                    "margin": "0",
                    "background": "var(--bg)",
                    "color": "var(--fg)",
                    "-webkit-font-smoothing": "antialiased",
                },
            ),
            _rule("h1", _type_style(scale["h1"])),
            _rule("h2", _type_style(scale["h2"])),
            _rule("h3", _type_style(scale["h3"])),
            _rule(".label", {**label, "color": "var(--faint)"}),
            _rule(".sub", {"max-width": "46ch", "color": "var(--muted)"}),
        ]
    )


def _chrome(theme: dict[str, Any]) -> str:
    label = _type_style(theme["type"]["label"])
    return "".join(
        [
            _rule(
                ":root:not([data-theme=\"light\"]) body::before",
                {
                    "content": '""',
                    "position": "fixed",
                    "right": "0",
                    "bottom": "0",
                    "width": "60vw",
                    "height": "60vh",
                    "background": "radial-gradient(closest-side, var(--plum-2), var(--plum) 70%, transparent)",
                    "pointer-events": "none",
                    "z-index": "-1",
                },
            ),
            _rule(".wrap", {"max-width": "var(--max)", "margin": "0 auto", "padding": "0 var(--gutter)"}),
            _rule(".section", {"padding-block": "var(--section-padding)"}),
            _rule(
                ".nav",
                {
                    "position": "fixed",
                    "inset": "0 0 auto 0",
                    "height": "var(--nav-height)",
                    "display": "flex",
                    "align-items": "center",
                    "justify-content": "space-between",
                    "gap": "24px",
                    "padding": "0 var(--gutter)",
                    "border-bottom": "1px solid transparent",
                    "border-radius": "0",
                    "z-index": "10",
                    "transition": "background-color .3s var(--ease), border-color .3s var(--ease)",
                },
            ),
            _rule(
                ".nav.solid",
                {
                    "background": "var(--bg)",
                    "backdrop-filter": "blur(12px)",
                    "border-bottom-color": "var(--line)",
                },
            ),
            _rule(".nav a", {**label, "color": "var(--muted)", "text-decoration": "none"}),
            _rule(".nav a:hover", {"color": "var(--fg)"}),
            _rule(
                ".icon-btn",
                {
                    "display": "inline-grid",
                    "place-items": "center",
                    "width": "36px",
                    "height": "36px",
                    "border": "1px solid var(--line)",
                    "border-radius": "0",
                    "background": "transparent",
                    "color": "var(--fg)",
                    "cursor": "pointer",
                },
            ),
            _rule(".icon-btn:hover", {"border-color": "var(--line-strong)"}),
            _rule(
                ".panel",
                {
                    "background": "var(--surface)",
                    "border": "1px solid var(--line)",
                    "border-radius": "0",
                    "padding": "24px",
                },
            ),
            _rule(".panel.glass", {"border-radius": "var(--glass-radius)"}),
            _rule(
                ".btn",
                {
                    "display": "inline-flex",
                    "align-items": "center",
                    "gap": "10px",
                    "padding": "12px 20px",
                    "border": "1px solid var(--line-strong)",
                    "border-radius": "0",
                    "background": "transparent",
                    "color": "var(--fg)",
                    "font-family": "var(--font-body)",
                    "font-weight": "500",
                    "text-decoration": "none",
                    "cursor": "pointer",
                    "transition": "transform .3s var(--ease)",
                },
            ),
            _rule(".btn::after", {"content": '"\\2197"', "transition": "transform .3s var(--ease)"}),
            _rule(".btn:hover::after", {"transform": "translate(2px,-2px)"}),
            _rule(
                ".btn-ink",
                {"background": "var(--fg)", "color": "var(--on-accent)", "border-color": "var(--fg)"},
            ),
            _rule(".btn-line", {"background": "transparent", "color": "var(--fg)"}),
            _rule(
                ".chip",
                {
                    **label,
                    "display": "inline-flex",
                    "align-items": "center",
                    "gap": "8px",
                    "padding": "4px 10px",
                    "border": "1px solid var(--line)",
                    "border-radius": "0",
                    "color": "var(--muted)",
                },
            ),
            _rule(
                ".chip::before",
                {
                    "content": '""',
                    "width": "6px",
                    "height": "6px",
                    "background": "currentColor",
                    "clip-path": "circle(50%)",
                },
            ),
            _rule(".chip.ok", {"color": "var(--verified)"}),
            _rule(".chip.no", {"color": "var(--refused)"}),
            _rule(
                ".verdict",
                {
                    "padding": "12px 16px",
                    "border": "1px solid var(--line)",
                    "border-radius": "0",
                    "background": "var(--surface)",
                    "color": "var(--fg)",
                },
            ),
            _rule(".verdict.ok", {"border-color": "var(--verified)", "background": "var(--verified-soft)"}),
            _rule(".verdict.no", {"border-color": "var(--refused)", "background": "var(--refused-soft)"}),
            _rule(
                ".table",
                {"width": "100%", "border-collapse": "collapse", "font-variant-numeric": "tabular-nums"},
            ),
            _rule(
                ".table th, .table td",
                {
                    "padding": "12px 8px 12px 0",
                    "text-align": "left",
                    "border-bottom": "1px solid var(--line)",
                    "font-weight": "400",
                },
            ),
            _rule(".table th", {"color": "var(--faint)", "font-weight": "500"}),
            _rule(".table .num", {"text-align": "right"}),
            _rule(".table tr.refused td", {"color": "var(--refused)"}),
            _rule(":focus-visible", {"outline": "2px solid var(--verified)", "outline-offset": "2px"}),
            REDUCED_MOTION_RULE,
        ]
    )


def css() -> str:
    theme = load_theme()
    return "\n".join(
        [
            _root_rule(theme),
            _light_rule(theme),
            _typography(theme),
            _chrome(theme),
        ]
    )
