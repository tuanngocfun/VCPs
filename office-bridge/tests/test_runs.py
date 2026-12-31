"""Check immutable three-way snapshots independently of the browser or MCP."""

import csv
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from bridge import procurement, runs, store
from bridge.extract import extract, tables


class RunsTest(unittest.TestCase):
    def setUp(self):
        root = Path(__file__).resolve().parents[1] / ".tmp"
        root.mkdir(exist_ok=True)
        self.path = (
            Path(self.enterContext(tempfile.TemporaryDirectory(dir=root))) / "test.db"
        )
        store.init(self.path, demo=False)
        self.db = self.enterContext(store.connect(self.path))
        self.sid = self.db.execute("SELECT id FROM spaces").fetchone()[0]
        self.other = self.db.execute(
            "INSERT INTO spaces(name) VALUES('Other')"
        ).lastrowid
        self.obj = {
            "name": "  Monthly review  ",
            "currency": "USD",
            "orders": {
                "id": self.add(
                    "Orders", b"PO,Line,Qty,Price\n001,X,5,10\n002,Y,8,2\n003,Z,1,5\n"
                ),
                "sheet": 0,
                "po": 0,
                "line": 1,
                "qty": 2,
                "price": 3,
            },
            "receipts": {
                "id": self.add(
                    "Receipts",
                    "PO,Line,Qty,Receipt\n001,X,3,Gr-ß\n001,X,2,R1\n002,Y,6,R2\n".encode(),
                ),
                "sheet": 0,
                "po": 0,
                "line": 1,
                "qty": 2,
                "ref": 3,
            },
            "invoices": {
                "id": self.add(
                    "Invoices",
                    b"PO,Line,Qty,Price,Invoice\n001,X,5,10,B1\n002,Y,7,2,B2\n",
                ),
                "sheet": 0,
                "po": 0,
                "line": 1,
                "qty": 2,
                "price": 3,
                "ref": 4,
            },
        }
        self.db.commit()

    def add(self, title, raw):
        filename = title + ".csv"
        return store.add(
            self.db,
            self.sid,
            filename,
            "csv",
            "Test",
            extract(filename, raw),
            tables=tables(filename, raw),
            digest=store.fingerprint(raw),
        )["item"]["id"]

    def save(self, **changes):
        return runs.create(self.db, self.sid, self.obj | changes)["id"]

    def page(self, rid, **filters):
        return runs.detail(self.db, self.sid, rid, filters)

    def test_existing_workspace_upgrade_preserves_data_and_is_idempotent(self):
        old = self.path.with_name("old.db")
        with store.connect(old) as db:
            db.executescript(store.SCHEMA + store.CONNECTIONS)
            sid = db.execute("INSERT INTO spaces(name) VALUES('Existing')").lastrowid
            note = store.add(
                db, sid, "Owner note", "note", "You", [("Record", "preserve")]
            )["item"]
        store.init(old, demo=False)
        store.init(old, demo=False)
        with store.connect(old) as db:
            self.assertEqual(store.items(db, sid), [note])
            self.assertEqual(
                store.read(db, sid, note["id"], 0, 1)["chunks"][0]["text"], "preserve"
            )
            self.assertEqual(runs.list_runs(db, sid), [])
            self.assertEqual(db.execute("PRAGMA integrity_check").fetchone()[0], "ok")

    def test_rejects_header_only_sheet(self):
        iid = self.add("Empty", b"PO,Line,Qty,Receipt\n")
        with self.assertRaisesRegex(
            ValueError, "receipts sheet has headers but no records"
        ):
            self.save(receipts=self.obj["receipts"] | {"id": iid})
        self.assertEqual(runs.list_runs(self.db, self.sid), [])

    def test_preflight_excel_and_archive_size_limits(self):
        for header in ("A" * 32768, "𐐀" * 16384, "A" + "\x01" * 5500):
            raw = (header + ",Line,Qty,Price\n001,X,5,10\n").encode()
            iid = self.add("Wide header", raw)
            with self.assertRaisesRegex(ValueError, "column headers"):
                self.save(orders=self.obj["orders"] | {"id": iid})
        with (
            patch.object(runs, "_MAX_SNAPSHOT_BYTES", 100),
            self.assertRaisesRegex(ValueError, "too large to archive"),
        ):
            self.save()
        self.assertFalse(runs.list_runs(self.db, self.sid))

    def test_preview_and_save_metadata_survive_source_deletion(self):
        obj = self.obj.copy()
        del obj["name"]
        result = runs.preview(self.db, self.sid, obj)
        self.assertEqual(result["name"], "Preview")
        self.assertEqual(result["counts"], {"match": 1, "pending": 1, "exception": 1})
        self.assertFalse(runs.list_runs(self.db, self.sid))
        with self.assertRaises(ValueError):
            runs.create(self.db, self.sid, obj)
        rid = self.save()
        second = self.save(name="Another run")
        full = runs.full(self.db, self.sid, rid)
        self.assertEqual(result["rows"], full["rows"])
        self.assertEqual(full["algorithm"], procurement.ALGORITHM_VERSION)
        self.assertEqual(full["name"], "Monthly review")
        self.assertEqual(full["tolerance"], "0")
        self.assertEqual(full["sources"]["orders"]["fields"]["qty"], 2)
        self.assertEqual(full["sources"]["receipts"]["sheet"], "CSV")
        self.assertEqual(len(full["sources"]["orders"]["digest"]), 64)
        self.assertTrue(full["created"].endswith("Z"))
        for role in ("orders", "invoices", "receipts"):
            store.delete(self.db, self.sid, self.obj[role]["id"])
        self.db.commit()
        store.init(self.path, demo=False)
        with store.connect(self.path) as db:
            self.assertEqual(runs.full(db, self.sid, rid), full)
            first, other = runs.list_runs(db, self.sid)
            self.assertEqual(first["id"], second)
            self.assertEqual(other["id"], rid)
            self.assertNotIn("rows", first)
            self.assertEqual(runs.delete(db, self.sid, rid), {"deleted": True})
            with self.assertRaises(store.Missing):
                runs.full(db, self.sid, rid)
            with self.assertRaises(store.Missing):
                runs.delete(db, self.sid, rid)
            self.assertEqual(
                db.execute(
                    "SELECT count(*) FROM match_lines WHERE run_id=?", (rid,)
                ).fetchone()[0],
                0,
            )
            self.assertEqual(len(runs.full(db, self.sid, second)["rows"]), 3)

    def test_pagination_status_and_literal_unicode_search(self):
        rid = self.save()
        data = self.page(rid)
        self.assertIsNone(data["diff"])
        self.assertEqual(data["total"], 3)
        self.assertEqual(
            [r["status"] for r in data["rows"]], ["exception", "pending", "match"]
        )
        page = self.page(rid, offset="1", limit="1")
        self.assertEqual(page["filtered"], 3)
        self.assertEqual([r["line"] for r in page["rows"]], ["Z"])
        self.assertEqual(self.page(rid, offset=3)["rows"], [])
        self.assertEqual(self.page(rid, status="pending")["filtered"], 1)
        self.assertEqual(self.page(rid, q="GR-SS")["rows"][0]["po"], "001")
        self.assertEqual(self.page(rid, q="gr-ß", status="pending")["filtered"], 0)
        self.assertEqual(self.page(rid, q="billed")["filtered"], 1)
        self.assertEqual(self.page(rid, q="%")["filtered"], 0)

    def test_diff_shows_additions_removals_and_changed_evidence(self):
        previous = self.save()
        oid = self.add(
            "Updated", b"PO,Line,Qty,Price\n004,D,1,0\n002,Y,8,2\n001,X,5,10\n"
        )
        receipt = self.add(
            "Later",
            "PO,Line,Qty,Receipt\n002,Y,6,R3\n001,X,2,R1\n001,X,3,Gr-ß\n".encode(),
        )
        rid = self.save(
            orders=self.obj["orders"] | {"id": oid},
            receipts=self.obj["receipts"] | {"id": receipt},
        )
        data = self.page(rid, against=str(previous))
        self.assertEqual(
            data["diff"],
            {"against": previous, "new": 1, "removed": 1, "unchanged": 1, "changed": 1},
        )
        self.assertEqual(data["filtered"], 4)
        self.assertEqual(data["total"], 3)
        by_po = {r["po"]: r for r in data["rows"]}
        self.assertEqual(by_po["001"]["change"], "unchanged")
        self.assertEqual(by_po["002"]["change"], "changed")
        self.assertEqual(
            by_po["002"]["previous"]["evidence"]["receipts"][0]["ref"], "R2"
        )
        self.assertEqual(by_po["002"]["evidence"]["receipts"][0]["ref"], "R3")
        self.assertIsNone(by_po["004"]["previous"])
        self.assertEqual(by_po["003"]["change"], "removed")
        self.assertEqual(by_po["003"]["previous"]["evidence"], by_po["003"]["evidence"])
        self.assertEqual(self.page(rid, against=previous, q="R3")["filtered"], 1)
        self.assertEqual(self.page(rid, against=previous, q="R2")["filtered"], 0)
        removed = self.page(
            rid, against=previous, change="removed", status="pending", q="003"
        )
        self.assertEqual(removed["filtered"], 1)
        self.assertEqual(removed["diff"], data["diff"])
        self.assertEqual(removed["rows"], [by_po["003"]])
        for offset, row in enumerate(data["rows"]):
            self.assertEqual(
                self.page(rid, against=previous, offset=offset, limit=1)["rows"], [row]
            )

    def test_blank_formula_keys_stay_separate_in_diffs(self):
        orders = self.add(
            "Invalid",
            b"PO,Line,Qty,Price\n001,X,5,10\n002,Y,8,2\n,X,1,1\n,X,2,1\n=1,X,1,2\n",
        )
        spec = self.obj["orders"] | {"id": orders}
        old = self.save(orders=spec)
        new = self.save(orders=spec)
        data = self.page(new, against=old)
        self.assertEqual(
            data["diff"],
            {"against": old, "new": 3, "removed": 3, "unchanged": 2, "changed": 0},
        )

    def test_changed_tolerance_exposes_old_and_new_result(self):
        iid = self.add(
            "Repriced", b"PO,Line,Qty,Price,Invoice\n001,X,5,10.01,B1\n002,Y,7,2,B2\n"
        )
        spec = self.obj["invoices"] | {"id": iid}
        old = self.save(invoices=spec)
        new = self.save(invoices=spec, tolerance="0.01")
        (row,) = self.page(new, against=old, change="changed")["rows"]
        self.assertEqual(row["previous"]["status"], "exception")
        self.assertEqual(row["status"], "match")
        self.assertEqual(row["amount"], "50.05")

    def export(self, rid, **filters):
        raw = runs.changes_csv(self.db, self.sid, rid, filters)
        self.assertTrue(raw.startswith(b"\xef\xbb\xbf"))
        return list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"), newline="")))

    def test_changes_export_uses_identical_filters_and_only_one_line_query(self):
        old = self.save(name="=OLD")
        body = "PO,Line,Qty,Price\n001,X,5,10.01\n002,Y,8,2\n=5,@D,1,7\n"
        body += "".join(f"B{i},Y,1,2\n" for i in range(115))
        oid = self.add("Revised", body.encode())
        rid = self.save(
            name="+Mới", orders=self.obj["orders"] | {"id": oid}, tolerance="0.01"
        )
        queries = []
        self.db.set_trace_callback(queries.append)
        try:
            rows = self.export(rid, against=str(old), limit=1, offset=999)
        finally:
            self.db.set_trace_callback(None)
        self.assertEqual(sum("match_lines" in sql for sql in queries), 1)
        self.assertEqual(len(rows), 119)
        self.assertEqual(
            {row["change"] for row in rows}, {"new", "changed", "unchanged", "removed"}
        )
        self.assertTrue(
            all(
                None not in row and "No payment approval" in row["review_scope"]
                for row in rows
            )
        )
        by_po = {row["po"]: row for row in rows}
        new = by_po["'=5"]
        self.assertEqual(
            (new["line"], new["old_status"], new["new_status"]),
            ("'@D", "", "exception"),
        )
        removed = by_po["003"]
        self.assertEqual(
            (
                removed["old_status"],
                removed["old_ordered"],
                removed["new_status"],
                removed["new_ordered"],
            ),
            ("pending", "1", "", ""),
        )
        changed = by_po["001"]
        self.assertEqual(
            (changed["old_run_id"], changed["new_run_id"], changed["currency"]),
            (str(old), str(rid), "USD"),
        )
        self.assertEqual(
            (changed["old_run_name"], changed["new_run_name"]), ("'=OLD", "'+Mới")
        )
        self.assertEqual(
            (changed["old_tolerance"], changed["new_tolerance"]), ("0", "0.01")
        )
        self.assertEqual(
            (
                changed["old_unit_price"],
                changed["new_unit_price"],
                changed["new_variance"],
            ),
            ("10", "10.01", "-0.05"),
        )
        self.assertIn("within tolerance", changed["new_reasons"])
        self.assertEqual(
            self.export(rid, against=old, change="changed", status="match", q="GR-SS"),
            [changed],
        )
        self.assertEqual(
            self.export(rid, against=old, change="removed", q="003"), [removed]
        )
        self.assertEqual(
            self.export(rid, against=old, change="removed", status="match"), []
        )

    def test_changes_export_requires_a_valid_baseline(self):
        rid = self.save()
        other = self.save(currency="EUR")
        for query in ({}, {"against": rid}, {"against": other}, {"against": "bad"}):
            with self.subTest(query=query), self.assertRaises(ValueError):
                self.export(rid, **query)
        with self.assertRaises(store.Missing):
            self.export(rid, against=9999)
        with self.assertRaises(store.Missing):
            runs.changes_csv(self.db, self.other, rid, {"against": other})

    def test_scope_and_abort(self):
        rid = self.save()
        self.assertFalse(runs.list_runs(self.db, self.other))
        for operation in (
            lambda: runs.create(self.db, self.other, self.obj),
            lambda: runs.full(self.db, self.other, rid),
            lambda: runs.delete(self.db, self.other, rid),
            lambda: runs.detail(self.db, self.other, rid, {}),
        ):
            with self.assertRaises(store.Missing):
                operation()
        other = self.db.execute(
            "INSERT INTO match_runs(space_id,metadata) VALUES(?,?)",
            (self.other, json.dumps({"currency": "USD"})),
        ).lastrowid
        with self.assertRaises(store.Missing):
            self.page(rid, against=other)
        self.db.rollback()
        self.assertFalse(runs.list_runs(self.db, self.sid))

    def test_invalid_inputs_fail_cleanly(self):
        rid = self.save()
        other = self.save(currency="VND")
        for query in (
            {"against": rid},
            {"against": other},
            {"limit": 0},
            {"limit": 101},
            {"offset": -1},
            {"q": "x" * 201},
            {"offset": True},
            {"status": "other"},
            {"q": []},
            {"offset": str(2**63)},
            {"limit": 1.5},
            {"status": {}},
            {"change": []},
            {"against": False},
            {"change": "changed"},
            {"change": "unknown"},
        ):
            with self.subTest(q=query), self.assertRaises(ValueError):
                self.page(rid, **query)
        for update in (
            {"name": ""},
            {"name": ["Wrong shape"]},
            {"currency": None},
            {"orders": []},
            {"receipts": self.obj["receipts"] | {"id": 2**63}},
            {"name": "a\nb"},
            {"currency": "us"},
            {"currency": "usd"},
            {"tolerance": 1.0},
            {"tolerance": "-1"},
            {"orders": self.obj["orders"] | {"price": True}},
            {"invoices": self.obj["invoices"] | {"ref": 2}},
            {"receipts": self.obj["receipts"] | {"id": self.obj["orders"]["id"]}},
        ):
            with self.subTest(update=update), self.assertRaises(ValueError):
                self.save(**update)
        self.assertEqual(len(runs.list_runs(self.db, self.sid)), 2)
