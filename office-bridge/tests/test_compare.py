import codecs
import csv
import io
import unittest

from bridge.compare import compare, csv_export


def table(*rows):
    return {"headers": ["ID", "Value"], "rows": list(rows), "key": 0, "value": 1}


class TestComparison(unittest.TestCase):
    def test_different_columns_and_order(self):
        left = table([2, [" 01", " 1,203.40 "]], [6, ["A", "-20"]], [8, ["X", "7"]])
        right = {
            "headers": ["ignored", "Amount", "Order"],
            "rows": [
                [4, ["", "-25.20", "A "]],
                [8, ["", "+1203.400", "01"]],
                [9, ["", "2", "1"]],
            ],
            "key": 2,
            "value": 1,
        }
        result = compare(left, right, "money")
        self.assertEqual(
            [(g["key"], g["status"], g["delta"]) for g in result],
            [
                ("01", "match", "0.000"),
                ("A", "mismatch", "-5.20"),
                ("X", "left_only", ""),
                ("1", "right_only", ""),
            ],
        )
        self.assertEqual(result[0]["left"], [{"row": 2, "value": " 1,203.40 "}])
        self.assertEqual(result[0]["right"], [{"row": 8, "value": "+1203.400"}])
        self.assertTrue(all(g["reason"] for g in result))

    def test_exact_decimal_precision(self):
        left = table([2, ["X", "0.1"]], [3, ["Y", "9" * 60]], [5, ["Z", "0"]])
        right = table([7, ["X", "0.30"]], [9, ["Y", "-0.01"]], [11, ["Z", "-0.00"]])
        self.assertEqual(
            [g["delta"] for g in compare(left, right, "money")],
            [
                "0.20",
                "-" + "9" * 60 + ".01",
                "0.00",
            ],
        )

    def test_strict_money(self):
        for invalid in [
            "",
            " ",
            "=1+2",
            "NaN",
            "Infinity",
            "1e2",
            "$10",
            "1,3",
            "1.000,70",
            "12,34.00",
            "1,,000",
            "1000,001",
            "1_000",
            "(25)",
            "1 000",
            "10.",
        ]:
            with self.subTest(value=invalid):
                result = compare(
                    table([9, ["A", invalid]]), table([7, ["A", "10"]]), "money"
                )
                self.assertEqual(result[0]["status"], "invalid")
                self.assertEqual(result[0]["delta"], "")

    def test_text_trimmed_case_sensitive(self):
        left = table([2, ["A", " West\n"]], [4, ["a", "East"]], [6, ["B", "East "]])
        right = table([2, [" A ", "West"]], [4, ["a", "east"]], [6, ["b", "East "]])
        result = compare(left, right, "text")
        self.assertEqual(
            [g["status"] for g in result],
            [
                "match",
                "mismatch",
                "left_only",
                "right_only",
            ],
        )
        self.assertTrue(all(g["delta"] == "" for g in result))

    def test_no_pairing_invalid_ids_or_duplicates(self):
        left = table(
            [2, [" ", "3"]], [6, ["A", ""]], [9, [" A", "3"]], [11, ["=1", "2"]]
        )
        right = table(
            [7, ["", "3"]], [8, ["A", "3"]], [10, ["A", "4"]], [12, ["=1", "2"]]
        )
        result = compare(left, right, "money")
        self.assertEqual(
            [g["status"] for g in result],
            [
                "invalid",
                "duplicate",
                "invalid",
                "invalid",
                "invalid",
            ],
        )
        self.assertEqual([r["row"] for r in result[1]["left"]], [6, 9])
        self.assertEqual([r["row"] for r in result[1]["right"]], [8, 10])
        self.assertEqual(result[1]["delta"], "")

    def test_missing_or_formula_values_stay_visible(self):
        left = table([2, ["A", " "]], [3, ["X"]], [4, []], [5, ["Y", " =A3"]])
        right = table([7, ["A", "5"]], [9, ["Y", " =A3"]])
        result = compare(left, right, "text")
        self.assertEqual([g["status"] for g in result], ["invalid"] * 4)
        self.assertEqual(result[1]["left"], [{"row": 3, "value": ""}])
        self.assertIn("formula", result[3]["reason"])

    def test_validate_columns_rows_and_mode(self):
        self.assertEqual(compare(table(), table(), "text"), [])
        for bad in [
            None,
            {},
            table() | {"key": 0, "value": 0},
            table() | {"key": -1},
            table() | {"value": 5},
            table() | {"key": False},
            table() | {"headers": [1, 2]},
            table() | {"rows": None},
            table([2]),
            table([0, []]),
            table([2, []], [2, []]),
            table([1, ["A", 2.5]]),
            table([2, "row"]),
        ]:
            with self.subTest(table=bad), self.assertRaises(ValueError):
                compare(table(), bad, "money")
        with self.assertRaises(ValueError):
            compare(table(), table(), "currency")

    def test_csv_preserves_sources_escapes_formulas_and_never_pairs_duplicates(self):
        left = table(
            [2, ["+id", "=2+2"]], [4, ["A", 'Đà, "Nẵng"\nCity']], [7, ["A", " -4"]]
        )
        right = table([1, ["+id", "\t@a"]], [7, ["A", ""]], [9, ["B", "+42"]])
        payload = csv_export(compare(left, right, "text"))
        self.assertTrue(payload.startswith(codecs.BOM_UTF8))
        rows = list(
            csv.DictReader(io.StringIO(payload.decode("utf-8-sig"), newline=""))
        )
        self.assertEqual(len(rows), 5)
        self.assertEqual(rows[0]["key"], "'+id")
        self.assertEqual(rows[0]["left_value"], "'=2+2")
        self.assertEqual(rows[0]["right_value"], "'\t@a")
        self.assertEqual(rows[1]["left_value"], 'Đà, "Nẵng"\nCity')
        self.assertEqual(rows[2]["left_value"], "' -4")
        self.assertEqual(rows[4]["right_value"], "'+42")
        self.assertEqual(
            [(r["left_row"], r["right_row"]) for r in rows[1:4]],
            [
                ("4", ""),
                ("7", ""),
                ("", "7"),
            ],
        )
        self.assertTrue(all(r["status"] == "duplicate" for r in rows[1:4]))

    def test_csv_rejects_malformed_fields(self):
        result = compare(table([5, ["A", "10"]]), table([4, ["A", "20"]]), "money")[0]
        for malformed in [
            None,
            [{}],
            [result | {"delta": "=2+2"}],
            [result | {"left": [{"row": "@A", "value": "20"}]}],
        ]:
            with self.subTest(rows=malformed), self.assertRaises(ValueError):
                csv_export(malformed)
