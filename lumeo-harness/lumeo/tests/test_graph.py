import argparse
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from lumeo_harness import harness


class GraphEscapeTest(unittest.TestCase):
    def test_graph_snapshot_cannot_close_the_script_tag(self):
        with tempfile.TemporaryDirectory() as home, mock.patch.object(Path, "home", return_value=Path(home)):
            db = harness.store("demo")
            payload = harness.encode({"company": "demo", "actor": "t", "action": "query", "note": "</script><b>x"})
            db.execute("INSERT INTO events(prev,hash,body) VALUES (?,?,?)",
                       ("0" * 64, harness.digest("0" * 64 + payload), payload))
            db.commit()
            output = Path(home) / "graph.html"
            args = argparse.Namespace(company="demo", actor="t", action="graph", value=str(output),
                                      model=None, limit=10)
            harness.run(db, args)
            db.close()
            html = output.read_text(encoding="utf8")
            self.assertNotIn("</script><b>", html)
            self.assertIn("\\u003c/script>", html)


if __name__ == "__main__":
    unittest.main()
