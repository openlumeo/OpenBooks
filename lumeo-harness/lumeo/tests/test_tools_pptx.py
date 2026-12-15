import hashlib
import os
import shutil
import tempfile
import unittest
from pathlib import Path

import lumeo_harness
import lumeo_pptx
from lumeo_harness.tools import TOOLS, dispatch

TEMPLATE = Path(lumeo_harness.__file__).resolve().parent / "templates" / "lumeo-base.pptx"
PPTX_OPS = [
    {
        "op": "add_slide",
        "title": "Board update",
        "layout": "Title and Content",
        "body": ["Revenue up", "Hiring on track"],
    }
]


class WorkspaceCase(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(directory.cleanup)
        self.workspace = Path(directory.name)

    def files(self) -> list[str]:
        folder = self.workspace / "files"
        return sorted(os.listdir(folder)) if folder.is_dir() else []

    def create_pptx(self, name: str = "deck.pptx", ops: list | None = None, **extra: object) -> dict:
        payload = {"path": name, "ops": ops or PPTX_OPS, **extra}
        return dispatch("create_pptx", payload, self.workspace)

    def require_symlink(self, link: Path, target: Path, is_directory: bool = False) -> None:
        try:
            os.symlink(str(target), str(link), target_is_directory=is_directory)
        except OSError as error:
            self.skipTest(f"symlinks unavailable: {error}")


class CreateTests(WorkspaceCase):
    def test_pptx_reopens_and_verifies_with_matching_digest(self) -> None:
        result = self.create_pptx()

        self.assertTrue(result["ok"], result)
        self.assertEqual(result["path"], "files/deck.pptx")
        self.assertEqual(result["format"], "pptx")
        self.assertEqual(result["template"], "lumeo-base")
        saved = self.workspace / "files" / "deck.pptx"
        reopened = lumeo_pptx.open(str(saved))
        self.assertTrue(reopened.verify()["passed"])
        self.assertEqual(reopened.outline(budget=500)["slide_count"], 1)
        self.assertEqual(result["sha256"], hashlib.sha256(saved.read_bytes()).hexdigest())
        self.assertEqual(result["bytes"], saved.stat().st_size)
        self.assertTrue(result["verify"]["passed"])

    def test_created_deck_is_a_copy_and_leaves_the_template_unchanged(self) -> None:
        template_before = hashlib.sha256(TEMPLATE.read_bytes()).hexdigest()

        self.create_pptx()

        self.assertEqual(hashlib.sha256(TEMPLATE.read_bytes()).hexdigest(), template_before)

    def test_template_has_no_slides_and_keeps_its_layouts(self) -> None:
        template = lumeo_pptx.open(str(TEMPLATE))

        self.assertTrue(template.verify()["passed"])
        self.assertEqual(template.outline(budget=300)["slide_count"], 0)
        layout_names = [layout["name"] for layout in template.read("layouts")["layouts"]]
        self.assertIn("Title and Content", layout_names)


class DocumentOpsTests(WorkspaceCase):
    def test_pptx_filter_returns_the_named_package_ops(self) -> None:
        result = dispatch(
            "document_ops",
            {"format": "pptx", "ops": ["add_slide", "set_text"]},
            self.workspace,
        )

        self.assertTrue(result["ok"], result)
        self.assertCountEqual([entry["op"] for entry in result["ops"]], ["add_slide", "set_text"])

    def test_pptx_listing_without_filter_includes_delete_slide(self) -> None:
        result = dispatch("document_ops", {"format": "pptx"}, self.workspace)

        self.assertIn("delete_slide", [entry["op"] for entry in result["ops"]])

    def test_unknown_pptx_op_name_is_refused(self) -> None:
        result = dispatch("document_ops", {"format": "pptx", "ops": ["no_such_op"]}, self.workspace)

        self.assertFalse(result["ok"])
        self.assertEqual(result["refusal"]["kind"], "unknown_op")


class RefusalTests(WorkspaceCase):
    def test_unsafe_names_are_refused_and_write_nothing(self) -> None:
        names = [
            "../x.pptx",
            "/x.pptx",
            "C:x.pptx",
            "C:\\x.pptx",
            "CON.pptx",
            "sub/x.pptx",
            "..\\x.pptx",
            "con.tar.pptx",
        ]
        for name in names:
            with self.subTest(name=name):
                result = self.create_pptx(name)

                self.assertFalse(result["ok"])
                self.assertIn("kind", result["refusal"])
                self.assertEqual(self.files(), [])

    def test_wrong_extension_is_refused(self) -> None:
        result = dispatch("create_pptx", {"path": "deck.docx", "ops": PPTX_OPS}, self.workspace)

        self.assertFalse(result["ok"])
        self.assertEqual(self.files(), [])

    def test_unknown_template_is_refused(self) -> None:
        result = self.create_pptx(template="other")

        self.assertEqual(result["refusal"]["kind"], "invalid_input")
        self.assertEqual(self.files(), [])

    def test_symlink_inside_files_is_not_followed(self) -> None:
        outside = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, outside, True)
        victim = outside / "victim.pptx"
        victim.write_bytes(b"keep")
        (self.workspace / "files").mkdir()
        self.require_symlink(self.workspace / "files" / "link.pptx", victim)

        result = self.create_pptx("link.pptx", overwrite=True)

        self.assertFalse(result["ok"])
        self.assertEqual(victim.read_bytes(), b"keep")

    def test_symlinked_files_folder_is_refused(self) -> None:
        outside = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, outside, True)
        self.require_symlink(self.workspace / "files", outside, is_directory=True)

        result = self.create_pptx()

        self.assertFalse(result["ok"])
        self.assertEqual(os.listdir(outside), [])

    def test_failed_commit_leaves_no_temp_file(self) -> None:
        result = self.create_pptx(ops=[{"op": "no_such_op"}])

        self.assertFalse(result["ok"])
        self.assertEqual(self.files(), [])

    def test_more_than_300_ops_is_refused_before_any_write(self) -> None:
        result = self.create_pptx(ops=PPTX_OPS * 301)

        self.assertEqual(result["refusal"]["kind"], "invalid_input")
        self.assertFalse((self.workspace / "files").exists())

    def test_existing_file_is_kept_unless_overwrite_is_true(self) -> None:
        self.create_pptx()
        kept = (self.workspace / "files" / "deck.pptx").read_bytes()
        replacement = [{"op": "add_slide", "title": "Second version", "layout": "Title and Content"}]

        refused = self.create_pptx(ops=replacement)
        replaced = self.create_pptx(ops=replacement, overwrite=True)

        self.assertEqual(refused["refusal"]["kind"], "exists")
        self.assertTrue(replaced["ok"], replaced)
        self.assertNotEqual((self.workspace / "files" / "deck.pptx").read_bytes(), kept)
        self.assertEqual(self.files(), ["deck.pptx"])

    def test_extra_input_keys_are_refused(self) -> None:
        result = self.create_pptx(unexpected=1)

        self.assertEqual(result["refusal"]["kind"], "invalid_input")


class ToolSchemaTests(unittest.TestCase):
    def test_create_pptx_schema_pins_template_and_forbids_extra_keys(self) -> None:
        tool = next(tool for tool in TOOLS if tool["name"] == "create_pptx")

        self.assertIs(tool["input_schema"]["additionalProperties"], False)
        self.assertEqual(tool["input_schema"]["properties"]["template"]["const"], "lumeo-base")
        self.assertEqual(tool["input_schema"]["properties"]["template"]["default"], "lumeo-base")
        self.assertEqual(tool["input_schema"]["properties"]["ops"]["maxItems"], 300)
        self.assertEqual(tool["input_schema"]["properties"]["ops"]["minItems"], 1)


if __name__ == "__main__":
    unittest.main()
