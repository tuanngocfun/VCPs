import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
import zipfile
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from openpyxl import load_workbook

from bridge import evidence, procurement
from bridge.extract import tables


def example():
    sources, inputs = {}, {}
    for i, (name, data) in enumerate(procurement.demo_files().items(), 1):
        role = name.split(".")[0].lower()
        (sheet,) = tables(name, data)
        names = ["po", "line", "qty"]
        if role != "receipts":
            names.append("price")
        if role != "orders":
            names.append("ref")
        fields = {name: i for i, name in enumerate(names)}
        sources[role] = {
            "title": name,
            "id": i,
            "headers": sheet["headers"],
            "fields": fields,
            "sheet": sheet["name"],
            "digest": hashlib.sha256(data).hexdigest(),
        }
        inputs[role] = {**sheet, **fields}
    return {
        "id": 501,
        "name": "April – Đà Nẵng",
        "created": "2026-04-30T04:00:00Z",
        "currency": "USD",
        "tolerance": "0.00",
        "sources": sources,
        "algorithm": procurement.ALGORITHM_VERSION,
        "rows": procurement.match(**inputs),
    }


def read_members(data):
    with zipfile.ZipFile(BytesIO(data)) as archive:
        return {name: archive.read(name) for name in archive.namelist()}


def pack(items):
    fp = BytesIO()
    with zipfile.ZipFile(fp, "w") as archive:
        for name, data in items.items():
            archive.writestr(name, data)
    return fp.getvalue()


class TestEvidence(unittest.TestCase):
    def test_demo_workbook_can_trace_each_contributing_source(self):
        run = example()
        book = load_workbook(BytesIO(evidence.workbook(run)))
        self.assertEqual(
            book.sheetnames,
            ["Summary", "Exceptions", "All lines", "Source rows", "Inputs"],
        )
        self.assertIn("No payment approval", book["Summary"]["A3"].value)
        self.assertIn(run["created"], book["Summary"]["A6"].value)
        self.assertIn("USD", book["Summary"]["A7"].value)
        self.assertIn("0.00", book["Summary"]["A7"].value)
        self.assertEqual(
            [book["Summary"][cell].value for cell in ("B4", "D4", "F4")], [6, 3, 22]
        )
        self.assertEqual(book["All lines"].freeze_panes, "C4")
        self.assertEqual(book["All lines"].auto_filter.ref, "A3:K34")
        self.assertEqual(book["Source rows"].max_row, 3 + 30 + 31 + 32)
        all_rows = list(book["All lines"].values)[3:]
        self.assertEqual(
            list(book["Exceptions"].values)[3:],
            [r for r in all_rows if r[1] == "Exception"],
        )
        index = {line[0]: line for line in all_rows}
        self.assertEqual(next(r[9] for r in all_rows if r[3] == "PAPER-A4"), "50.00")
        ambiguous = next(r for r in all_rows if r[3] == "FOLDER-S")
        self.assertIsNone(ambiguous[8])
        self.assertIsNone(ambiguous[9])
        for item in list(book["Source rows"].values)[3:]:
            self.assertEqual(item[1:4], index[item[0]][1:4])
        mapped = list(book["Inputs"].values)[3:]
        self.assertEqual(len(mapped), 13)
        self.assertIn(run["sources"]["invoices"]["digest"], [row[-1] for row in mapped])
        self.assertTrue(
            any(row[4:7] == ("Reference", 5, "Invoice ID") for row in mapped)
        )

    def test_untrusted_identifiers_and_large_values_remain_exact_literal_text(self):
        run = example()
        run["name"] = "=1+2"
        run["sources"]["orders"]["title"] = "#REF!"
        run["sources"]["orders"]["headers"][0] = "A\x01B"
        row = run["rows"][0]
        row.update(po="000003", line="漢字 / Đà Nẵng", amount="1000000000000000.0100")
        row["evidence"]["orders"][0]["qty"] = "=2*3"
        book = load_workbook(BytesIO(evidence.workbook(run)))
        for sheet, cell, expected in (
            ("Summary", "A2", "=1+2"),
            ("Inputs", "C4", "#REF!"),
            ("Inputs", "G4", r"A\u0001B"),
            ("All lines", "C4", "000003"),
            ("All lines", "D4", "漢字 / Đà Nẵng"),
            ("All lines", "I4", "1000000000000000.0100"),
            ("Source rows", "H4", "=2*3"),
        ):
            with self.subTest(sheet=sheet, cell=cell):
                c = book[sheet][cell]
                self.assertEqual(
                    (c.value, c.data_type, c.number_format), (expected, "s", "@")
                )
        self.assertFalse(
            any(c.data_type == "f" for sheet in book for row in sheet for c in row)
        )

    def test_clean_match_keeps_an_empty_exception_view(self):
        run = example()
        run["rows"] = [row for row in run["rows"] if row["status"] == "match"]
        book = load_workbook(BytesIO(evidence.workbook(run)))
        self.assertEqual(book["Summary"]["B4"].value, 0)
        self.assertIn("No records", book["Exceptions"]["A4"].value)

    def test_package_and_offline_check(self):
        run = example()
        blob = evidence.bundle(run)
        manifest = evidence.verify_bundle(blob)
        members = read_members(blob)
        self.assertEqual(set(members), {"run.json", "evidence.xlsx", "manifest.json"})
        self.assertEqual(json.loads(members["run.json"]), run)
        self.assertEqual(json.loads(members["manifest.json"]), manifest)
        for name in ("run.json", "evidence.xlsx"):
            self.assertEqual(
                manifest["files"][name],
                {
                    "bytes": len(members[name]),
                    "sha256": hashlib.sha256(members[name]).hexdigest(),
                },
            )
        self.assertEqual(
            load_workbook(BytesIO(members["evidence.xlsx"]))["Summary"]["A2"].value,
            run["name"],
        )

    def test_reject_altered_missing_or_unexpected_members(self):
        files = read_members(evidence.bundle(example()))
        for invalid in [
            b"not zip",
            pack({**files, "run.json": files["run.json"].replace(b"USD", b"EUR")}),
            pack({**files, "evidence.xlsx": b""}),
            pack({**files, "manifest.json": b"[]"}),
            pack({**files, "manifest.json": b"{bad"}),
            pack({**files, "manifest.json": b" " * 8193}),
            pack({**files, "other.txt": b"extra"}),
            pack({k: v for k, v in files.items() if k != "manifest.json"}),
        ]:
            with self.assertRaises(ValueError):
                evidence.verify_bundle(invalid)
        with patch.object(evidence, "_MAX_MEMBER", 32), self.assertRaises(ValueError):
            evidence.verify_bundle(pack(files))
        with patch.object(evidence, "_MAX_ZIP", 100), self.assertRaises(ValueError):
            evidence.verify_bundle(pack(files))

    def test_cli_returns_exit_status_without_extracting(self):
        root = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory(dir=root / ".tmp") as tmp:
            path = Path(tmp) / "packet.zip"
            for data, status in ((evidence.bundle(example()), 0), (b"wrong file", 1)):
                path.write_bytes(data)
                result = subprocess.run(
                    [sys.executable, "-B", "-m", "bridge.evidence", str(path)],
                    cwd=root,
                    capture_output=True,
                    check=False,
                    timeout=15,
                )
                self.assertEqual(result.returncode, status, result.stderr)
                self.assertEqual(list(Path(tmp).iterdir()), [path])
