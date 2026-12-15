import json
import re
import unittest
from pathlib import Path

from lumeo_harness import page, theme

FIXTURE = Path(__file__).with_name("fixtures") / "run_sample.json"
GRAPH = Path(page.__file__).with_name("graph.html")
CSP_META = (
    '<meta http-equiv="Content-Security-Policy" '
    "content=\"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'\">"
)
REQUIRED_KEYS = {
    "schema",
    "id",
    "company",
    "prompt",
    "started_at",
    "finished_at",
    "status",
    "stop_reason",
    "final_text",
    "event_hash",
    "previous_hash",
    "steps",
    "artifacts",
}
HEX_64 = re.compile(r"^[0-9a-f]{64}$")
URL_ATTRIBUTE = re.compile(r"""(?:src|href)\s*=\s*["']?\s*(?:https?:)?//""", re.IGNORECASE)


def _sample_run() -> dict:
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


class FixtureTests(unittest.TestCase):
    def test_sample_is_a_valid_run_v1_with_three_verified_artifacts(self) -> None:
        run = _sample_run()
        self.assertEqual(run["schema"], "lumeo.run.v1")
        self.assertTrue(REQUIRED_KEYS.issubset(run))
        self.assertEqual(run["status"], "completed")
        self.assertRegex(run["event_hash"], HEX_64)
        self.assertRegex(run["previous_hash"], HEX_64)
        self.assertEqual(
            sorted(artifact["format"] for artifact in run["artifacts"]), ["docx", "pptx", "xlsx"]
        )
        for artifact in run["artifacts"]:
            self.assertRegex(artifact["sha256"], HEX_64)
            self.assertTrue(artifact["verify"]["passed"])


class RenderTests(unittest.TestCase):
    def setUp(self) -> None:
        self.run = _sample_run()

    def test_header_has_four_anchors_and_theme_toggle(self) -> None:
        html = page.render(self.run)
        header = re.search(r"<header.*?</header>", html, re.DOTALL)
        self.assertIsNotNone(header)
        anchors = re.findall(r'<a href="#([a-z]+)">', header.group(0))
        self.assertEqual(anchors, ["summary", "documents", "steps", "evidence"])
        self.assertIn('class="icon-btn"', header.group(0))

    def test_one_card_per_artifact(self) -> None:
        html = page.render(self.run)
        self.assertEqual(html.count('class="panel card"'), len(self.run["artifacts"]))
        self.assertEqual(html.count('class="panel card"'), 3)

    def test_prompt_containing_script_tag_is_escaped(self) -> None:
        self.run["prompt"] = '<script>alert("x")</script>'
        html = page.render(self.run)
        self.assertIn("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;", html)
        self.assertNotIn('<script>alert("x")', html)
        self.assertEqual(html.count("<script>"), 1)

    def test_verified_run_renders_ok_verdict(self) -> None:
        html = page.render(self.run)
        self.assertIn('class="verdict ok"', html)
        self.assertIn("3 documents verified", html)
        self.assertNotIn('class="verdict no"', html)

    def test_zero_artifact_run_renders_no_verdict_and_omits_documents(self) -> None:
        self.run["artifacts"] = []
        self.run["steps"] = []
        html = page.render(self.run)
        self.assertIn('class="verdict no"', html)
        self.assertNotIn('class="verdict ok"', html)
        self.assertNotIn('id="documents"', html)
        self.assertNotIn('id="steps"', html)
        self.assertIn('id="evidence"', html)

    def test_failed_run_renders_no_verdict(self) -> None:
        self.run["status"] = "failed"
        self.run["stop_reason"] = "error"
        html = page.render(self.run)
        self.assertIn('class="verdict no"', html)
        self.assertNotIn('class="verdict ok"', html)

    def test_page_has_no_external_urls(self) -> None:
        html = page.render(self.run)
        self.assertNotIn("http://", html)
        self.assertNotIn("https://", html)
        self.assertIsNone(URL_ATTRIBUTE.search(html))

    def test_csp_meta_is_present(self) -> None:
        self.assertIn(CSP_META, page.render(self.run))

    def test_artifact_path_outside_files_is_not_linked(self) -> None:
        self.run["artifacts"][0]["path"] = "../escape.docx"
        html = page.render(self.run)
        self.assertNotIn('href="../escape.docx"', html)
        self.assertEqual(html.count('>Open file</a>'), 2)

    def test_artifact_cards_link_only_to_files_directory(self) -> None:
        html = page.render(self.run)
        self.assertIn('href="files/memo.docx"', html)
        self.assertEqual(html.count('>Open file</a>'), 3)

    def test_refused_step_row_is_marked(self) -> None:
        html = page.render(self.run)
        self.assertIn('<tr class="refused">', html)
        self.assertIn("unsupported_structure", html)

    def test_document_titles_use_the_run_id(self) -> None:
        html = page.render(self.run)
        self.assertIn(f"<title>{self.run['id']} · LUMEO</title>", html)


class GraphTests(unittest.TestCase):
    def test_graph_html_embeds_theme_css_verbatim_and_keeps_placeholder(self) -> None:
        graph = GRAPH.read_text(encoding="utf-8")
        self.assertIn(theme.css(), graph)
        self.assertIn("__EVENTS__", graph)

    def test_graph_html_keeps_its_csp(self) -> None:
        self.assertIn(CSP_META, GRAPH.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
