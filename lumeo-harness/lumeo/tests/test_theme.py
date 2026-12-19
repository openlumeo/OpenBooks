import re
import unittest

from lumeo_harness import theme

EXPECTED_DARK = {
    "bg": "#0b0f08",
    "surface": "#1e2820",
    "surface-2": "#2d3f31",
    "fg": "#eef0f3",
    "muted": "rgba(238,240,243,.64)",
    "faint": "rgba(238,240,243,.62)",
    "line": "rgba(238,240,243,.08)",
    "line-strong": "rgba(238,240,243,.22)",
    "verified": "#ade6c4",
    "accent-2": "#ad8fd5",
    "refused": "#e6adad",
    "pending": "#ad8fd5",
    "on-accent": "#0b0f08",
    "verified-soft": "rgba(173,230,196,.12)",
    "refused-soft": "rgba(230,173,173,.12)",
    "plum": "#231d29",
    "plum-2": "#352c41",
}

EXPECTED_LIGHT = {
    "bg": "#f7f9f6",
    "surface": "#ffffff",
    "surface-2": "#eef2ed",
    "fg": "#0b0f08",
    "muted": "#52605a",
    "faint": "#5e6b65",
    "line": "rgba(11,15,8,.1)",
    "line-strong": "rgba(11,15,8,.3)",
    "verified": "#0e6a47",
    "accent-2": "#6e4fa6",
    "refused": "#ae453d",
    "on-accent": "#ffffff",
    "verified-soft": "rgba(14,106,71,.1)",
    "refused-soft": "rgba(174,69,61,.1)",
}

EXPECTED_FONTS = {
    "display": "Geist, system-ui, sans-serif",
    "body": "Inter, system-ui, sans-serif",
    "mono": "Geist Mono, ui-monospace, monospace",
}

EXPECTED_TYPE = {
    "h1": {"font": "display", "size": "clamp(40px,6.4vw,80px)", "weight": 400, "tracking": "-0.04em"},
    "h2": {"font": "display", "size": "clamp(30px,4.2vw,48px)", "weight": 400, "tracking": "-0.035em"},
    "h3": {"font": "body", "size": "clamp(20px,2.2vw,24px)", "weight": 500},
    "body": {"font": "body", "size": "16px", "line": "1.6", "weight": 400},
    "label": {"font": "mono", "size": "12px", "line": "1.4", "weight": 500, "tracking": "0.14em", "transform": "uppercase"},
}

EXPECTED_LAYOUT = {
    "max": "1280px",
    "gutter": "max(20px, env(safe-area-inset-left))",
    "nav-height": "68px",
    "section-padding": "clamp(88px,13vw,160px)",
}

EXPECTED_BREAKPOINTS = [900, 820, 760, 520, 480]

ROOT_BLOCK = re.compile(r"^:root \{\n.*?\n\}\n", re.MULTILINE | re.DOTALL)
LIGHT_BLOCK = re.compile(r'^:root\[data-theme="light"\] \{\n.*?\n\}\n', re.MULTILINE | re.DOTALL)
HEX = re.compile(r"#[0-9a-fA-F]{3,8}\b")


def _relative_luminance(hex_color: str) -> float:
    channels = [int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    linear = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    red, green, blue = linear
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue


def _contrast_ratio(first: str, second: str) -> float:
    lighter, darker = sorted(
        (_relative_luminance(first), _relative_luminance(second)), reverse=True
    )
    return (lighter + 0.05) / (darker + 0.05)


class ThemeTokenTests(unittest.TestCase):
    def setUp(self) -> None:
        self.theme = theme.load_theme()
        self.css = theme.css()

    def test_dark_tokens_match_design_system(self) -> None:
        self.assertEqual(self.theme["dark"], EXPECTED_DARK)

    def test_light_tokens_match_design_system(self) -> None:
        self.assertEqual(self.theme["light"], EXPECTED_LIGHT)

    def test_fonts_type_layout_breakpoints_and_radius_match_design_system(self) -> None:
        self.assertEqual(self.theme["fonts"], EXPECTED_FONTS)
        self.assertEqual(self.theme["type"], EXPECTED_TYPE)
        self.assertEqual(self.theme["layout"], EXPECTED_LAYOUT)
        self.assertEqual(self.theme["breakpoints"], EXPECTED_BREAKPOINTS)
        self.assertEqual(self.theme["radius"]["glass"], "20px")
        self.assertEqual(self.theme["motion"]["ease"], "cubic-bezier(0.16,1,0.3,1)")

    def test_root_block_declares_every_dark_token_and_layout_value(self) -> None:
        root = ROOT_BLOCK.search(self.css)
        self.assertIsNotNone(root)
        for name, value in EXPECTED_DARK.items():
            self.assertIn(f"  --{name}: {value};", root.group(0))
        for name, value in EXPECTED_FONTS.items():
            self.assertIn(f"  --font-{name}: {value};", root.group(0))
        for name, value in EXPECTED_LAYOUT.items():
            self.assertIn(f"  --{name}: {value};", root.group(0))
        self.assertIn("  --glass-radius: 20px;", root.group(0))

    def test_light_block_declares_every_light_token(self) -> None:
        light = LIGHT_BLOCK.search(self.css)
        self.assertIsNotNone(light)
        for name, value in EXPECTED_LIGHT.items():
            self.assertIn(f"  --{name}: {value};", light.group(0))

    def test_border_radius_is_zero_or_glass_radius_only(self) -> None:
        values = re.findall(r"border-radius:\s*([^;}]+)", self.css)
        self.assertTrue(values)
        for value in values:
            self.assertIn(value.strip(), {"0", "var(--glass-radius)"})

    def test_font_weight_never_exceeds_500(self) -> None:
        values = re.findall(r"font-weight:\s*([^;}]+)", self.css)
        self.assertTrue(values)
        for value in values:
            self.assertTrue(value.strip().isdigit(), value)
            self.assertLessEqual(int(value.strip()), 500)

    def test_no_hex_color_outside_the_two_token_blocks(self) -> None:
        outside = ROOT_BLOCK.sub("", self.css)
        outside = LIGHT_BLOCK.sub("", outside)
        self.assertEqual(HEX.findall(outside), [])

    def test_light_verified_on_light_bg_meets_contrast_floor(self) -> None:
        light = LIGHT_BLOCK.search(self.css).group(0)
        verified = re.search(r"--verified: (#[0-9a-fA-F]{6});", light).group(1)
        background = re.search(r"--bg: (#[0-9a-fA-F]{6});", light).group(1)
        self.assertGreaterEqual(_contrast_ratio(verified, background), 4.5)


if __name__ == "__main__":
    unittest.main()
