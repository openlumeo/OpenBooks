import contextlib
import io
import json
import os
import tempfile
import unittest
import urllib.error
from pathlib import Path
from typing import Any
from unittest import mock

from lumeo_harness import run as run_cli
from lumeo_harness.agent import AnthropicModel, ScriptedModel, run_agent
from lumeo_harness.harness import history, store

FIXTURES = Path(__file__).resolve().parent / "fixtures"
SENTINEL = "sk-test-SENTINEL-123"
API_URL = "https://api.anthropic.com/v1/messages"
DOCX_OPS = [{"op": "insert_paragraph", "after": "p1", "text": "Hello board"}]
END_TURN = {"stop_reason": "end_turn", "content": [{"type": "text", "text": "done"}]}


def _tool_turn(call_id: str, name: str, payload: dict[str, object]) -> dict[str, object]:
    return {"stop_reason": "tool_use", "content": [{"type": "tool_use", "id": call_id, "name": name, "input": payload}]}


def _listing(workspace: Path) -> list[str]:
    folder = workspace / "files"
    return sorted(os.listdir(folder)) if folder.is_dir() else []


def _failing_urlopen() -> Any:
    error = urllib.error.HTTPError(API_URL, 500, f"upstream echoed {SENTINEL}", None, None)
    return mock.patch("urllib.request.urlopen", side_effect=error)


class TempCase(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(directory.cleanup)
        self.workspace = Path(directory.name)
        self.home = self.workspace / "home"
        patcher = mock.patch.object(Path, "home", return_value=self.home)
        patcher.start()
        self.addCleanup(patcher.stop)

    def run_script(self, arguments: list[str]) -> tuple[int, Path]:
        buffer = io.StringIO()
        with contextlib.redirect_stdout(buffer):
            code = run_cli.main(arguments)
        return code, Path(buffer.getvalue().strip())


class BoardPackTests(TempCase):
    def test_script_run_completes_with_two_artifacts(self) -> None:
        result = run_agent(
            "Prepare a Q4 board pack",
            ScriptedModel.from_file(FIXTURES / "board_pack.script.json"),
            self.workspace,
        )

        self.assertEqual(result["status"], "completed")
        self.assertEqual(result["stop_reason"], "end_turn")
        self.assertEqual(len(result["artifacts"]), 2)
        self.assertEqual(_listing(self.workspace), ["budget.xlsx", "memo.docx"])

    def test_cli_writes_run_folder_with_files_record_and_page(self) -> None:
        with mock.patch.dict(os.environ, {"ANTHROPIC_API_KEY": SENTINEL}):
            code, folder = self.run_script(
                ["Prepare a Q4 board pack", "--company", "demo", "--script", str(FIXTURES / "board_pack.script.json")]
            )

        self.assertEqual(code, 0)
        self.assertEqual(_listing(folder), ["budget.xlsx", "memo.docx"])
        record = json.loads((folder / "run.json").read_text(encoding="utf8"))
        sample = json.loads((FIXTURES / "run_sample.json").read_text(encoding="utf8"))
        self.assertEqual(record["schema"], "lumeo.run.v1")
        self.assertEqual(set(sample) - set(record), set())
        self.assertEqual(record["status"], "completed")
        self.assertNotIn("model", record)
        self.assertEqual(len(record["artifacts"]), 2)
        self.assertTrue((folder / "index.html").is_file())

    def test_outputs_omit_the_api_key(self) -> None:
        with mock.patch.dict(os.environ, {"ANTHROPIC_API_KEY": SENTINEL}):
            _, folder = self.run_script(
                ["Prepare a Q4 board pack", "--company", "demo", "--script", str(FIXTURES / "board_pack.script.json")]
            )

        for name in ("run.json", "index.html"):
            with self.subTest(name=name):
                self.assertNotIn(SENTINEL, (folder / name).read_text(encoding="utf8"))

    def test_audit_chain_gains_one_event_with_only_run_facts(self) -> None:
        _, folder = self.run_script(
            ["Prepare a Q4 board pack", "--company", "demo", "--script", str(FIXTURES / "board_pack.script.json")]
        )

        with contextlib.closing(store("demo")) as db:
            events = history(db)
        record = json.loads((folder / "run.json").read_text(encoding="utf8"))
        self.assertEqual(len(events), 1)
        self.assertEqual(
            set(events[0]) - {"hash", "previous"},
            {"run_id", "status", "turns", "tool_calls", "artifacts"},
        )
        self.assertEqual(events[0]["hash"], record["event_hash"])
        self.assertNotIn("Prepare a Q4 board pack", json.dumps(events[0]))


class LimitTests(TempCase):
    def test_endless_tool_use_stops_after_24_turns(self) -> None:
        turn = _tool_turn("toolu_loop", "document_ops", {"format": "docx"})

        result = run_agent("loop", ScriptedModel([turn] * 30), self.workspace)

        self.assertEqual(result["status"], "stopped")
        self.assertEqual(result["stop_reason"], "turn_limit")
        self.assertEqual(result["turns"], 24)

    def test_tool_call_budget_stops_at_60_calls(self) -> None:
        turns = [
            {
                "stop_reason": "tool_use",
                "content": [
                    {"type": "tool_use", "id": f"toolu_{turn}_{slot}", "name": "document_ops", "input": {"format": "docx"}}
                    for slot in range(3)
                ],
            }
            for turn in range(30)
        ]

        result = run_agent("many calls", ScriptedModel(turns), self.workspace)

        self.assertEqual(result["stop_reason"], "tool_call_limit")
        self.assertEqual(result["tool_calls"], 60)

    def test_ninth_artifact_is_not_written(self) -> None:
        turns = [_tool_turn(f"toolu_{n}", "create_docx", {"path": f"m{n}.docx", "ops": DOCX_OPS}) for n in range(9)]

        result = run_agent("nine memos", ScriptedModel(turns), self.workspace)

        self.assertEqual(result["stop_reason"], "artifact_limit")
        self.assertEqual(len(result["artifacts"]), 8)
        self.assertEqual(len(_listing(self.workspace)), 8)

    def test_oversized_ops_are_refused_and_write_nothing(self) -> None:
        oversized = [{"op": "insert_paragraph", "after": "p1", "text": "x"}] * 301
        turns = [_tool_turn("toolu_big", "create_docx", {"path": "big.docx", "ops": oversized}), END_TURN]

        result = run_agent("too many ops", ScriptedModel(turns), self.workspace)

        self.assertFalse(result["steps"][0]["ok"])
        self.assertEqual(result["steps"][0]["refusal_kind"], "invalid_input")
        self.assertEqual(_listing(self.workspace), [])

    def test_unknown_tool_is_reported_as_an_error_step(self) -> None:
        turns = [_tool_turn("toolu_x", "send_email", {"to": "nobody"}), END_TURN]

        result = run_agent("unknown", ScriptedModel(turns), self.workspace)

        self.assertEqual(result["steps"][0]["refusal_kind"], "unknown_tool")
        self.assertEqual(result["status"], "completed")


class SecretTests(TempCase):
    def test_model_error_text_omits_the_api_key(self) -> None:
        environment = {"LUMEO_MODEL": "test-model", "ANTHROPIC_API_KEY": SENTINEL}
        with mock.patch.dict(os.environ, environment), _failing_urlopen():
            with self.assertRaises(RuntimeError) as caught:
                AnthropicModel().turn("system", [], [])

        self.assertNotIn(SENTINEL, str(caught.exception))
        self.assertIn("[redacted]", str(caught.exception))

    def test_run_record_and_page_omit_the_api_key(self) -> None:
        environment = {"LUMEO_MODEL": "test-model", "ANTHROPIC_API_KEY": SENTINEL}
        with mock.patch.dict(os.environ, environment), _failing_urlopen():
            code, folder = self.run_script(["Prepare a memo", "--company", "demo"])

        self.assertEqual(code, 1)
        for name in ("run.json", "index.html"):
            with self.subTest(name=name):
                self.assertNotIn(SENTINEL, (folder / name).read_text(encoding="utf8"))


@unittest.skipUnless(os.environ.get("LUMEO_LIVE") == "1", "live Anthropic test needs LUMEO_LIVE=1")
class LiveTests(unittest.TestCase):
    def setUp(self) -> None:
        if not (os.environ.get("ANTHROPIC_API_KEY") and os.environ.get("LUMEO_MODEL")):
            self.skipTest("live Anthropic test needs ANTHROPIC_API_KEY and LUMEO_MODEL")

    def test_live_model_returns_a_turn(self) -> None:
        reply = AnthropicModel().turn("Answer briefly.", [{"role": "user", "content": "Say ok."}], [])

        self.assertIn(reply["stop_reason"], {"end_turn", "max_tokens"})
        self.assertTrue(reply["content"])
