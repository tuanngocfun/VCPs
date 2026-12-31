"""In-memory fixtures for source citations and reconciliation."""

import unittest
from io import BytesIO
from unittest.mock import patch
from zipfile import ZIP_DEFLATED, ZipFile

from docx import Document
from openpyxl import Workbook
from openpyxl.worksheet.formula import ArrayFormula
from pptx import Presentation
from pptx.util import Inches
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from bridge.extract import CHUNK_SIZE, SUPPORTED, extract, tables


def saved(obj):
    stream = BytesIO()
    obj.save(stream)
    return stream.getvalue()


def pdf_with_text():
    writer = PdfWriter()
    writer.add_blank_page(300, 300)
    page = writer.add_blank_page(300, 300)
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    page[NameObject("/Resources")] = DictionaryObject(
        {
            NameObject("/Font"): DictionaryObject({NameObject("/F1"): font}),
        }
    )
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 12 Tf 20 200 Td (Approved) Tj ET")
    page[NameObject("/Contents")] = stream
    data = BytesIO()
    writer.write(data)
    return data.getvalue()


class Extraction(unittest.TestCase):
    def test_text_locations_encoding_and_chunking(self):
        text = "Ngọc\r\nMünchen\r\n\r\n" + "漢" * (CHUNK_SIZE + 10)
        chunks = extract("notes.MD", text.encode("utf-16"))
        self.assertEqual(chunks[0], ("Lines 1–2", "Ngọc\nMünchen"))
        self.assertEqual(chunks[-1], ("Line 4 · Part 2", "漢" * 10))
        self.assertTrue(all(len(part) <= CHUNK_SIZE for _, part in chunks))

    def test_json(self):
        records = extract("report.json", '[{"a": "ok"}, {"b": "Đà Nẵng"}]'.encode())
        self.assertEqual(records[-1], ("$[1]", '{"b": "Đà Nẵng"}'))
        with self.assertRaises(ValueError):
            extract("broken.json", b"{")

    def test_word_paragraphs_and_tables(self):
        document = Document()
        document.add_paragraph("Proposal")
        table = document.add_table(rows=2, cols=1)
        table.cell(0, 0).text = "Amount"
        table.cell(1, 0).text = "42"
        document.add_paragraph("Approved")
        self.assertEqual(
            extract("proposal.docx", saved(document)),
            [
                ("Paragraph 1", "Proposal"),
                ("Table 1 · Row 1", "Amount"),
                ("Table 1 · Row 2", "Amount: 42"),
                ("Paragraph 2", "Approved"),
            ],
        )

    def test_presentation_groups_and_table(self):
        deck = Presentation()
        deck.slides.add_slide(deck.slide_layouts[6])
        slide = deck.slides.add_slide(deck.slide_layouts[6])
        group = slide.shapes.add_group_shape()
        group.shapes.add_textbox(0, 0, Inches(1), Inches(1)).text = "Schedule"
        table = slide.shapes.add_table(1, 2, 0, Inches(2), Inches(2), Inches(1)).table
        table.cell(0, 0).text = "Launch"
        table.cell(0, 1).text = "May"
        self.assertEqual(
            extract("plan.pptx", saved(deck)),
            [
                ("Slide 2", "Schedule\nLaunch | May"),
            ],
        )

    def test_pdf_preserves_real_page_numbers(self):
        self.assertEqual(
            extract("report.pdf", pdf_with_text()), [("Page 2", "Approved")]
        )
        writer = PdfWriter()
        writer.add_blank_page(300, 300)
        data = BytesIO()
        writer.write(data)
        with self.assertRaisesRegex(ValueError, "OCR"):
            extract("scan.pdf", data.getvalue())

    def test_excel_sheets_gaps_and_formulas(self):
        book = Workbook()
        sheet = book.active
        sheet.title = "Orders"
        sheet.append(["ID", "Balance"])
        sheet.append(["007", 0])
        sheet.append([])
        sheet.append([None, "=B2+1"])
        book.create_sheet("Skipped").sheet_state = "hidden"
        sheet = book.create_sheet("Summary")
        sheet.append(["Status"])
        sheet.append(["Ready"])
        data = saved(book)
        self.assertEqual(
            tables("orders.xlsx", data),
            [
                {
                    "name": "Orders",
                    "headers": ["ID", "Balance"],
                    "rows": [[2, ["007", "0"]], [4, ["", "=B2+1"]]],
                },
                {"name": "Summary", "headers": ["Status"], "rows": [[2, ["Ready"]]]},
            ],
        )
        self.assertIn(
            ("Orders · Row 4", "Balance: =B2+1"), extract("orders.xlsx", data)
        )

    def test_array_formulas_have_stable_text(self):
        book = Workbook()
        book.active.append(["Result"])
        book.active["A2"] = ArrayFormula("A2:A4", "=SQRT(B2:B4)")
        data = saved(book)
        self.assertEqual(tables("array.xlsx", data)[0]["rows"], [[2, ["=SQRT(B2:B4)"]]])
        self.assertIn(
            ("Sheet · Row 2", "Result: =SQRT(B2:B4)"), extract("array.xlsx", data)
        )

    def test_csv_and_tsv_keep_data(self):
        data = (
            b'\xef\xbb\xbf\nID,,Name,Code\n001,,"  Ngoc, T.  ",a\n\n002,,"Two\nlines"'
        )
        self.assertEqual(
            tables("clients.csv", data),
            [
                {
                    "name": "CSV",
                    "headers": ["ID", "Name", "Code"],
                    "rows": [
                        [3, ["001", "  Ngoc, T.  ", "a"]],
                        [5, ["002", "Two\nlines", ""]],
                    ],
                },
            ],
        )
        tsv = b"ID\tName\n001\tNgoc"
        self.assertIn(("Row 2", "ID: 001 | Name: Ngoc"), extract("test.tsv", tsv))
        self.assertEqual(tables("test.tsv", tsv)[0]["rows"], [[2, ["001", "Ngoc"]]])

    def test_reject_ambiguous_or_missing_headers_only_for_reconciliation(self):
        for data in (b"a,A\n1,2", b"a,,b\n1,2,3", b"a,b\n1,2,3"):
            with self.subTest(data=data):
                with self.assertRaisesRegex(ValueError, "header"):
                    tables("test.csv", data)
                self.assertTrue(extract("test.csv", data))
        with self.assertRaises(ValueError):
            tables("test.csv", b'a,b\n1,"unclosed')

    def test_malformed_and_empty(self):
        for suffix in SUPPORTED:
            with self.subTest(ext=suffix):
                with self.assertRaises(ValueError):
                    extract("empty" + suffix, b"")
                with self.assertRaises(ValueError):
                    extract("bad" + suffix, b"\x00\xff\x01")
        for name, data in [("wrong.exe", b"hello"), ("blank.txt", b"\r\n ")]:
            with self.assertRaises(ValueError):
                extract(name, data)

    def test_size_limits_reject_whole_import(self):
        package = BytesIO()
        with ZipFile(package, "w", compression=ZIP_DEFLATED) as archive:
            for i in range(2049):
                archive.writestr(str(i), b"")
        with self.assertRaisesRegex(ValueError, "expanded"):
            extract("large.docx", package.getvalue())
        with patch("bridge.extract.MAX_CHUNKS", 1):
            with self.assertRaisesRegex(ValueError, "sections"):
                extract("long.txt", b"one\n\ntwo")
            with self.assertRaisesRegex(ValueError, "rows"):
                tables("many.csv", b"id\n1\n2")
