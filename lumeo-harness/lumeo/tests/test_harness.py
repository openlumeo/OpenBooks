import unittest
from unittest.mock import patch
from types import SimpleNamespace
import sqlite3
from lumeo_harness import harness as h
from lumeo_harness import connectors as c


class Tests(unittest.TestCase):
    def test_boundaries(self):
        with self.assertRaises(ValueError):
            h.store("../bad")
        with self.assertRaises(KeyError):
            c.pull("https://example.org")
        with patch("http.client.HTTPSConnection") as conn:
            conn.return_value.getresponse.return_value.status = 302
            with self.assertRaises(ValueError):
                c.pull("Frankfurter")

    def test_chain(self):
        db = sqlite3.connect(":memory:")
        db.execute("create table events(id integer primary key,prev,hash,body)")
        db.execute("create table objects(hash primary key,body)")
        a = SimpleNamespace(company="test",actor="test",action="sync",value="Frankfurter",limit=2)
        with patch("lumeo_harness.connectors.pull",return_value={"rates":{"a":1}}):
            receipt=h.run(db,a)
            h.run(db,a)
        self.assertEqual(db.execute("select count(*) from objects").fetchone()[0],1)
        a.action="show"
        a.value=receipt["object"]
        self.assertEqual(h.run(db,a)["rates"]["a"],1)
        db.execute("update events set body='{}' where id=1")
        with self.assertRaises(ValueError):
            h.history(db)
