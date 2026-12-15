import hashlib
import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path

import lumeo_docx
import lumeo_xlsx
from lumeo_harness.tools import TOOLS, dispatch

DOCX_OPS = [{"op": "insert_paragraph", "after": "p1", "text": "Hello board"}]
XLSX_OPS = [
    {"op": "set", "target": "Summary!A1", "value": "Total"},
    {"op": "set_formula", "target": "Summary!B1", "formula": "=1+2"},
]


class WorkspaceCase(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(directory.cleanup)
        self.workspace = Path(directory.name)

    def files(self) -> list[str]:
        folder = self.workspace / "files"
        return sorted(os.listdir(folder)) if folder.is_dir() else []

    def create_docx(self, name: str = "memo.docx", ops: list | None = None, **extra: object) -> dict:
        payload = {"path": name, "ops": ops or DOCX_OPS, **extra}
        return dispatch("create_docx", payload, self.workspace)

    def require_symlink(self, link: Path, target: Path, is_directory: bool = False) -> None:
        try:
            os.symlink(str(target), str(link), target_is_directory=is_directory)
        except OSError as error:
            self.skipTest(f"symlinks unavailable: {error}")


class CreateTests(WorkspaceCase):
    def test_docx_reopens_and_verifies_with_matching_digest(self) -> None:
        result = self.create_docx()

        self.assertTrue(result["ok"], result)
        self.assertEqual(result["path"], "files/memo.docx")
        saved = self.workspace / "files" / "memo.docx"
        self.assertTrue(lumeo_docx.open(str(saved)).verify()["passed"])
        self.assertEqual(result["sha256"], hashlib.sha256(saved.read_bytes()).hexdigest())
        self.assertEqual(result["bytes"], saved.stat().st_size)
        self.assertTrue(result["verify"]["passed"])

    def test_xlsx_reopens_with_formula_value(self) -> None:
        result = dispatch(
            "create_xlsx",
            {"path": "book.xlsx", "sheets": ["Summary"], "ops": XLSX_OPS},
            self.workspace,
        )

        self.assertTrue(result["ok"], result)
        book = lumeo_xlsx.open(str(self.workspace / "files" / "book.xlsx"))
        self.assertTrue(book.verify()["passed"])
        cells = book.read("Summary!A1:B1")["rows"][0]["cells"]
        self.assertEqual(cells[1]["formula"], "=1+2")


class DocumentOpsTests(WorkspaceCase):
    def test_docx_filter_returns_the_named_package_ops(self) -> None:
        result = dispatch(
            "document_ops",
            {"format": "docx", "ops": ["insert_paragraph", "replace_text"]},
            self.workspace,
        )

        self.assertTrue(result["ok"], result)
        self.assertCountEqual([entry["op"] for entry in result["ops"]], ["insert_paragraph", "replace_text"])

    def test_xlsx_listing_without_filter_includes_set_formula(self) -> None:
        result = dispatch("document_ops", {"format": "xlsx"}, self.workspace)

        self.assertIn("set_formula", [entry["op"] for entry in result["ops"]])

    def test_unknown_op_name_is_refused(self) -> None:
        result = dispatch("document_ops", {"format": "docx", "ops": ["no_such_op"]}, self.workspace)

        self.assertFalse(result["ok"])
        self.assertEqual(result["refusal"]["kind"], "unknown_op")


class ReadInspectTests(WorkspaceCase):
    def test_read_without_target_returns_outline(self) -> None:
        self.create_docx()

        result = dispatch("read_document", {"path": "memo.docx"}, self.workspace)

        self.assertTrue(result["ok"], result)
        self.assertIn("stories", result["content"])

    def test_read_with_target_returns_paragraph_text(self) -> None:
        self.create_docx()

        result = dispatch("read_document", {"path": "memo.docx", "target": "body"}, self.workspace)

        self.assertIn("Hello board", json.dumps(result["content"]))

    def test_inspect_reports_digest_verification_and_outline(self) -> None:
        created = self.create_docx()

        result = dispatch("inspect_document", {"path": "memo.docx"}, self.workspace)

        self.assertTrue(result["ok"], result)
        self.assertEqual(result["sha256"], created["sha256"])
        self.assertTrue(result["verify"]["passed"])
        self.assertIn("stories", result["outline"])


class RefusalTests(WorkspaceCase):
    def test_unsafe_names_are_refused_and_write_nothing(self) -> None:
        names = ["../x.docx", "/x.docx", "C:x.docx", "C:\\x.docx", "CON.docx", "sub/x.docx", "..\\x.docx", "con.tar.docx"]
        for name in names:
            with self.subTest(name=name):
                result = self.create_docx(name)

                self.assertFalse(result["ok"])
                self.assertIn("kind", result["refusal"])
                self.assertEqual(self.files(), [])

    def test_wrong_extension_is_refused(self) -> None:
        result = dispatch("create_xlsx", {"path": "memo.docx", "sheets": ["S"], "ops": XLSX_OPS}, self.workspace)

        self.assertFalse(result["ok"])
        self.assertEqual(self.files(), [])

    def test_symlink_inside_files_is_not_followed(self) -> None:
        outside = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, outside, True)
        victim = outside / "victim.docx"
        victim.write_bytes(b"keep")
        (self.workspace / "files").mkdir()
        self.require_symlink(self.workspace / "files" / "link.docx", victim)

        result = self.create_docx("link.docx", overwrite=True)

        self.assertFalse(result["ok"])
        self.assertEqual(victim.read_bytes(), b"keep")

    def test_symlinked_files_folder_is_refused(self) -> None:
        outside = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, outside, True)
        self.require_symlink(self.workspace / "files", outside, is_directory=True)

        result = self.create_docx()

        self.assertFalse(result["ok"])
        self.assertEqual(os.listdir(outside), [])

    def test_failed_commit_leaves_no_temp_file(self) -> None:
        result = self.create_docx(ops=[{"op": "no_such_op"}])

        self.assertEqual(result["refusal"]["kind"], "invalid_op")
        self.assertEqual(self.files(), [])

    def test_more_than_300_ops_is_refused_before_any_write(self) -> None:
        result = self.create_docx(ops=DOCX_OPS * 301)

        self.assertEqual(result["refusal"]["kind"], "invalid_input")
        self.assertFalse((self.workspace / "files").exists())

    def test_oversized_ops_are_refused_before_any_write(self) -> None:
        big = [{"op": "insert_paragraph", "after": "p1", "text": "x" * (600 * 1024)}]

        result = self.create_docx(ops=big)

        self.assertEqual(result["refusal"]["kind"], "invalid_input")
        self.assertFalse((self.workspace / "files").exists())

    def test_existing_file_is_kept_unless_overwrite_is_true(self) -> None:
        self.create_docx()
        kept = (self.workspace / "files" / "memo.docx").read_bytes()
        replacement = [{"op": "insert_paragraph", "after": "p1", "text": "Second version"}]

        refused = self.create_docx(ops=replacement)
        replaced = self.create_docx(ops=replacement, overwrite=True)

        self.assertEqual(refused["refusal"]["kind"], "exists")
        self.assertTrue(replaced["ok"])
        self.assertNotEqual((self.workspace / "files" / "memo.docx").read_bytes(), kept)
        self.assertEqual(self.files(), ["memo.docx"])

    def test_extra_input_keys_are_refused(self) -> None:
        result = self.create_docx(unexpected=1)

        self.assertEqual(result["refusal"]["kind"], "invalid_input")


class ToolSchemaTests(unittest.TestCase):
    def test_every_tool_schema_forbids_extra_keys(self) -> None:
        for tool in TOOLS:
            with self.subTest(tool=tool["name"]):
                self.assertIs(tool["input_schema"]["additionalProperties"], False)


if __name__ == "__main__":
    unittest.main()
