"""Exact reconciliation, source conservation and ambiguity checks."""

import copy
import itertools
import unittest
from collections import Counter
from decimal import Decimal, localcontext

from bridge.extract import tables
from bridge.procurement import demo_files, match

COLUMNS = (
    {"po": 0, "line": 1, "qty": 2, "price": 3},
    {"po": 0, "line": 1, "qty": 2, "ref": 3},
    {"po": 0, "line": 1, "qty": 2, "price": 3, "ref": 4},
)


def sources(orders, receipts, invoices):
    return [
        {
            "headers": list(columns),
            "rows": [[n, cells] for n, cells in enumerate(entries, 2)],
            **columns,
        }
        for columns, entries in zip(COLUMNS, (orders, receipts, invoices), strict=True)
    ]


def single(ordered="3", received="3", billed="3", price="4", rate="4", tolerance="0"):
    rows = sources(
        [["P", "X", ordered, price]],
        [["P", "X", received, "GR-1"]] if received is not None else [],
        [["P", "X", billed, rate, "I-1"]] if billed is not None else [],
    )
    (group,) = match(*rows, tolerance)
    return group


class TestProcurement(unittest.TestCase):
    def test_real_import_path_and_demo_sensitivity(self):
        files = demo_files()
        self.assertEqual(list(files), ["Orders.csv", "Receipts.csv", "Invoices.csv"])
        self.assertEqual(files, demo_files())
        parsed = [
            tables(name, body)[0] | columns
            for (name, body), columns in zip(files.items(), COLUMNS, strict=True)
        ]
        snapshot = copy.deepcopy(parsed)
        exact = match(*parsed)
        self.assertEqual(
            Counter(g["status"] for g in exact),
            {"match": 22, "exception": 6, "pending": 3},
        )
        relaxed = match(*parsed, "0.02")
        self.assertEqual(parsed, snapshot)
        changed = [
            b for a, b in zip(exact, relaxed, strict=True) if a["status"] != b["status"]
        ]
        self.assertEqual(
            [(r["po"], r["line"]) for r in changed], [("PO-2402", "CLIP-A")]
        )
        self.assertIn("within tolerance", changed[0]["reasons"][0])
        self.assertEqual(exact[0]["variance"], "50.00")
        self.assertEqual(exact[1]["variance"], "240.00")
        self.assertIsNone(exact[2]["variance"])
        for source, table in zip(
            ("orders", "receipts", "invoices"), parsed, strict=True
        ):
            seen = [entry["row"] for g in exact for entry in g["evidence"][source]]
            self.assertCountEqual(seen, [n for n, cells in table["rows"]])

    def test_composite_keys_and_reordered_columns(self):
        orders, receipts, invoices = sources(
            [
                [" 001 ", "a", "1", "10.25"],
                ["001", "A", "2", "8"],
                ["1", "A", "2", "8"],
            ],
            [["001", "a ", "1", "001"], ["001", "A", "2", "001"]],
            [],
        )
        invoices.update(
            headers=["Invoice", "Cost", "Qty", "Line", "Ref"],
            po=4,
            line=3,
            qty=2,
            price=1,
            ref=0,
            rows=[
                [15, ["INV", " 10.25 ", "1", "a", "001"]],
                [21, ["INV", "8", "2", "A", "001"]],
            ],
        )
        rows = match(orders, receipts, invoices)
        self.assertEqual(
            [(g["po"], g["line"], g["status"]) for g in rows],
            [("001", "a", "match"), ("001", "A", "match"), ("1", "A", "pending")],
        )
        self.assertEqual(
            rows[0]["evidence"]["invoices"],
            [{"row": 15, "qty": "1", "price": " 10.25 ", "ref": "INV"}],
        )

    def test_valid_splits_and_fractions(self):
        inputs = sources(
            [["01", "X", "1.5", "1,240.05"]],
            [["01", "X", "0.15", "R1"], ["01", "X", "1.35", "R2"]],
            [["01", "X", "1.1", "1240.05", "I1"], ["01", "X", "0.40", "1240.05", "I2"]],
        )
        (group,) = match(*inputs)
        self.assertEqual(group["status"], "match")
        self.assertEqual(Decimal(group["amount"]), Decimal("1860.075"))
        self.assertEqual(Decimal(group["variance"]), Decimal(0))
        self.assertEqual(group["evidence"]["orders"][0]["ref"], "")
        self.assertEqual(group["evidence"]["receipts"][1]["price"], "")

    def test_tolerance_is_per_unit_not_a_net_amount(self):
        inputs = sources(
            [["P", "X", "20", "100"]],
            [["P", "X", "20", "R"]],
            [["P", "X", "10", "100.10", "I"], ["P", "X", "10", "99.90", "II"]],
        )
        (group,) = match(*inputs, "0.099999")
        self.assertEqual(group["status"], "exception")
        self.assertIn("Unit price", group["reasons"][0])
        self.assertEqual(group["variance"], "0.00")
        (allowed,) = match(*inputs, "0.10")
        self.assertEqual(allowed["status"], "match")
        self.assertIn("within tolerance", allowed["reasons"][0])
        self.assertEqual(single(price="0", rate="0")["status"], "match")
        self.assertEqual(
            single(price="0", rate="0.01", tolerance="0.01")["variance"], "0.03"
        )

    def test_equal_price_gaps_are_independent_of_invoice_order(self):
        invoices = [["P", "X", "1", "10.1", "I1"], ["P", "X", "1", "9.90", "I2"]]
        for tolerance in ("0", "0.10"):
            reasons = []
            for rows in (invoices, invoices[::-1]):
                tables = sources([["P", "X", "2", "10"]], [["P", "X", "2", "R1"]], rows)
                (group,) = match(*tables, tolerance)
                reasons.append(group["reasons"])
            self.assertEqual(reasons[0], reasons[1])
            self.assertIn("up to 0.10", reasons[0][0])

    def test_partial_open_and_excess_quantity_matrix(self):
        for received, billed in itertools.product([None, "2", "3", "4"], repeat=2):
            with self.subTest(received=received, billed=billed):
                actual = single(received=received, billed=billed, tolerance="1000")
                r, b = int(received or 0), int(billed or 0)
                expected = (
                    "exception"
                    if r > 3 or b > r
                    else "match"
                    if b == r == 3
                    else "pending"
                )
                self.assertEqual(actual["status"], expected)
                self.assertEqual(actual["received"], str(r))
                self.assertEqual(actual["billed"], str(b))
                self.assertEqual(actual["variance"], str(4 * (b - r)))
                self.assertTrue(actual["reasons"])

    def test_duplicate_identifiers_leave_unaffected_totals_visible(self):
        for i in range(3):
            with self.subTest(source=i):
                data = sources(
                    [["P", "X", "1", "15"]],
                    [["P", "X", "1", "R"]],
                    [["P", "X", "1", "15", "I"]],
                )
                cells = list(data[i]["rows"][0][1])
                if i:
                    cells[-1] = "  " + cells[-1] + " "
                data[i]["rows"].append([9, cells])
                (group,) = match(*data)
                self.assertEqual(group["status"], "exception")
                self.assertIn("Duplicate", group["reasons"][0])
                self.assertIsNone(group["variance"])
                self.assertEqual(group["amount"], None if i == 2 else "15")
                for j, name in enumerate(("ordered", "received", "billed")):
                    self.assertEqual(group[name], None if i == j else "1")

    def test_missing_order_never_matches(self):
        inputs = sources(
            [],
            [["P", "X", "8", "R"], ["P", "Y", "1", "R"]],
            [["P", "X", "8", "2", "I"], ["P", "Z", "1", "9", "I"]],
        )
        groups = match(*inputs)
        self.assertEqual([g["line"] for g in groups], ["X", "Y", "Z"])
        self.assertEqual([g["amount"] for g in groups], ["16", "0", "9"])
        for g in groups:
            self.assertEqual(g["status"], "exception")
            self.assertIsNone(g["variance"])
            self.assertIsNone(g["ordered"])
            self.assertIsNone(g["unit_price"])
            self.assertIn("Missing purchase order", g["reasons"][0])

    def test_unusable_keys_are_isolated(self):
        for po, line in [("", "x"), ("po", "   "), ("=a", "X"), ("PO", " =B2")]:
            with self.subTest(po=po, line=line):
                result = match(
                    *sources(
                        [[po, line, "1", "4"]] * 2,
                        [[po, line, "1", "R"]],
                        [[po, line, "1", "4", "I"]],
                    )
                )
                self.assertEqual(len(result), 4)
                for g in result:
                    self.assertEqual(g["status"], "exception")
                    self.assertIsNone(g["variance"])
                    self.assertEqual(sum(map(len, g["evidence"].values())), 1)

    def test_invalid_amounts_do_not_silently_become_zero(self):
        for invalid in (
            "",
            "-1",
            "NaN",
            "1e2",
            "Infinity",
            "=1",
            "1,00",
            "0.0000001",
            "9" * 19,
        ):
            with self.subTest(raw=invalid):
                self.assertIsNone(single(rate=invalid)["amount"])
                self.assertIsNone(single(price=invalid)["unit_price"])
                self.assertIsNone(single(received=invalid)["received"])
                self.assertIsNone(single(billed=invalid)["amount"])
                self.assertEqual(single(ordered=invalid)["status"], "exception")
                with self.assertRaises(ValueError):
                    match(*sources([], [], []), invalid)
        for invalid in (None, False, 1, 0.01, "." + "0" * 260):
            with self.assertRaises(ValueError):
                match(*sources([], [], []), invalid)
        for field in ("ordered", "received", "billed"):
            self.assertIsNone(single(**{field: "0"})[field])

    def test_bad_or_missing_document_ids(self):
        for ref in ("", "   ", "=1"):
            (group,) = match(
                *sources(
                    [["P", "X", "2", "7"]],
                    [["P", "X", "2", ref]],
                    [["P", "X", "2", "7", ref]],
                )
            )
            self.assertEqual(group["status"], "exception")
            self.assertIsNone(group["billed"])
            self.assertIsNone(group["amount"])
            self.assertIsNone(group["received"])
            self.assertIsNone(group["variance"])

    def test_largest_valid_decimal_exact_in_low_precision_context(self):
        n = "999999999999999999.999999"
        with localcontext() as context:
            context.prec = 4
            group = single(n, n, n, n, n)
        self.assertEqual(
            group["amount"], "999999999999999999999998000000000000.000000000001"
        )
        self.assertEqual(group["status"], "match")

    def test_reject_invalid_table_shape_and_oversize_values(self):
        orders, receipts, invoices = sources([], [], [])
        self.assertEqual(match(orders, receipts, invoices), [])
        for broken in (
            None,
            {},
            orders | {"line": False},
            orders | {"qty": -1},
            orders | {"line": 0},
            orders | {"price": 4},
            orders | {"rows": None},
            orders | {"rows": [[0, []]]},
            orders | {"rows": [[4, []], [4, []]]},
            orders | {"rows": [[3, [1, 2]]]},
            orders | {"rows": [[1, ["A" * 257]]]},
            orders | {"rows": [[1, ["x\0"]]]},
            orders | {"rows": [[i + 1, []] for i in range(10001)]},
        ):
            with self.assertRaises(ValueError):
                match(broken, receipts, invoices)
