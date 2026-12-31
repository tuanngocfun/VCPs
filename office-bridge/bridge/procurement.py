"""Three-way reconciliation of one currency and unit system per input set.

One purchase order line is compared with the total quantity received and the total
quantity invoiced for its exact (PO, line) key. Distinct references allow splits.
Reused document IDs across *different* lines are legitimate. Repeats on one line
make that source ambiguous, so it contributes no inferred totals.
"""

import csv
import io
import re
from decimal import Context, Decimal, localcontext

ALGORITHM_VERSION = "three-way-v1"
FIELDS = {
    "orders": ("po", "line", "qty", "price"),
    "receipts": ("po", "line", "qty", "ref"),
    "invoices": ("po", "line", "qty", "price", "ref"),
}
_MAX_ROWS = 10_000
_MAX_CELL = 256
_NUMBER = re.compile(
    r"\+?(?:[0-9]{1,18}|[0-9]{1,3}(?:,[0-9]{3}){1,5})(?:\.[0-9]{1,6})?"
)


def _number(raw):
    """Allow conventional comma grouping. Reject exponents, formulas and signs below zero."""
    if not isinstance(raw, str) or len(raw) > _MAX_CELL:
        return None
    value = raw.strip()
    return Decimal(value.replace(",", "")) if _NUMBER.fullmatch(value) else None


def _usable(value):
    return bool(value) and not value.startswith("=")


def _records(table, source):
    if not isinstance(table, dict):
        raise ValueError(f"Select a table for {source}.")
    headers, rows = table.get("headers"), table.get("rows")
    if not isinstance(headers, (list, tuple)) or not all(
        isinstance(h, str) for h in headers
    ):
        raise ValueError(f"Expected column names in {source}.")
    columns = {field: table.get(field) for field in FIELDS[source]}
    if any(type(i) is not int or not 0 <= i < len(headers) for i in columns.values()):
        raise ValueError(f"Select all required columns in {source}.")
    if len(set(columns.values())) != len(columns):
        raise ValueError(f"Each field needs a different column in {source}.")
    if not isinstance(rows, (list, tuple)) or len(rows) > _MAX_ROWS:
        raise ValueError(f"Provide up to {_MAX_ROWS:,} data rows in {source}.")
    seen = set()
    for record in rows:
        if not isinstance(record, (list, tuple)) or len(record) != 2:
            raise ValueError(f"Malformed row in {source}.")
        row, cells = record
        if type(row) is not int or not 1 <= row <= 100_000 or row in seen:
            raise ValueError(f"Expected unique source row numbers in {source}.")
        seen.add(row)
        if not isinstance(cells, (list, tuple)):
            raise ValueError(f"Invalid data in {source}, row {row}.")
        selected = {"price": "", "ref": ""}
        for field, index in columns.items():
            raw = cells[index] if index < len(cells) else ""
            if not isinstance(raw, str) or len(raw) > _MAX_CELL or "\0" in raw:
                raise ValueError(
                    f"Use text up to {_MAX_CELL} characters for {field} in {source}, row {row}."
                )
            selected[field] = raw
        po, line = selected.pop("po").strip(), selected.pop("line").strip()
        yield po, line, {"row": row, **selected}


def _totals(entries, label, errors):
    """Reject an ambiguous aggregate in full, while retaining all its source rows."""
    refs = set()
    bad_id = repeated = bad_quantity = bad_price = False
    total = Decimal(0)
    amount = Decimal(0)
    prices = []
    for entry in entries:
        ref = entry["ref"].strip()
        if not _usable(ref):
            bad_id = True
        elif ref in refs:
            repeated = True
        refs.add(ref)
        qty = _number(entry["qty"])
        if not qty:
            bad_quantity = True
        else:
            total += qty
        if label == "Invoice":
            price = _number(entry["price"])
            if price is None:
                bad_price = True
            else:
                prices.append(price)
                if qty:
                    amount += qty * price
    if bad_id:
        errors.append(f"{label} ID is missing or a formula.")
    if repeated:
        errors.append(
            f"Duplicate {label.lower()} ID on this line. Check each occurrence."
        )
    if bad_quantity:
        errors.append(f"{label} quantity must be a positive decimal.")
    if bad_price:
        errors.append("Invoice unit price must be a nonnegative decimal.")
    if bad_id or repeated or bad_quantity:
        return None, None, prices
    return total, None if bad_price else amount, prices


def _text(value):
    return None if value is None else format(value, "f")


def _units(quantity):
    noun = "unit" if quantity == 1 else "units"
    return f"{quantity:f} {noun}"


def _evaluate(group, tolerance):
    evidence = group["evidence"]
    orders = evidence["orders"]
    errors, pending = [], []
    valid_key = _usable(group["po"]) and _usable(group["line"])
    if not valid_key:
        errors.append("PO or line is missing or a formula. This row is isolated.")
    ordered = unit_price = None
    if len(orders) > 1:
        errors.append("Duplicate order line. Check each occurrence.")
    elif not orders:
        errors.append("Missing purchase order line.")
    else:
        ordered = _number(orders[0]["qty"])
        unit_price = _number(orders[0]["price"])
        if not ordered:
            ordered = None
            errors.append("Ordered quantity must be a positive decimal.")
        if unit_price is None:
            errors.append("Order unit price must be a nonnegative decimal.")

    received, _, _ = _totals(evidence["receipts"], "Receipt", errors)
    billed, amount, prices = _totals(evidence["invoices"], "Invoice", errors)
    variance = None
    if (
        valid_key
        and unit_price is not None
        and received is not None
        and amount is not None
    ):
        variance = amount - received * unit_price

    if ordered is not None:
        if received is not None and received > ordered:
            errors.append(f"Received {received - ordered:f} more than ordered.")
        elif received is not None and received < ordered:
            pending.append(f"Awaiting receipt of {_units(ordered - received)}.")
        if billed is not None and billed > ordered:
            errors.append(f"Billed {billed - ordered:f} more than ordered.")
    if received is not None and billed is not None:
        if billed > received:
            errors.append(f"Billed {billed - received:f} more than received.")
        elif billed < received:
            pending.append(
                f"Awaiting invoice for {_units(received - billed)} received."
            )

    # Test each price independently. Opposite price errors can cancel in the total.
    notes = []
    if unit_price is not None and prices:
        # Prefer the more precise scale on a tie. Reordering invoice rows
        # must not change a rendered reason or the snapshot comparison.
        gap = max(
            (abs(price - unit_price) for price in prices),
            key=lambda value: (value, -value.as_tuple().exponent),
        )
        if gap > tolerance:
            errors.append(
                f"Unit price differs by up to {gap:f}, exceeding tolerance {tolerance:f}."
            )
        elif gap:
            notes.append(
                f"Unit price differs by up to {gap:f}, within tolerance {tolerance:f}."
            )

    group.update(
        status="exception" if errors else "pending" if pending else "match",
        reasons=errors + pending + notes or ["Quantities and unit prices agree."],
        ordered=_text(ordered),
        received=_text(received),
        billed=_text(billed),
        unit_price=_text(unit_price),
        amount=_text(amount),
        variance=_text(variance),
    )


def match(orders, receipts, invoices, tolerance: str = "0") -> list[dict]:
    """Return groups in first-seen order, retaining row references and raw evidence.

    The absolute tolerance is inclusive and applies to each invoice unit price.
    Short deliveries and unbilled received units are pending. Invalid data, orphan
    lines, excess quantities and out-of-tolerance prices take precedence as
    exceptions. Variance is invoice total less received quantity at order price.
    A missing receipt/invoice contributes zero. Unreliable totals remain null.
    """
    limit = _number(tolerance)
    if limit is None:
        raise ValueError(
            "Use a nonnegative decimal tolerance (18 integer and 6 fractional digits maximum)."
        )
    groups = {}
    for source, table in (
        ("orders", orders),
        ("receipts", receipts),
        ("invoices", invoices),
    ):
        for po, line, entry in _records(table, source):
            key = (
                (po, line)
                if _usable(po) and _usable(line)
                else (po, line, source, entry["row"])
            )
            if key not in groups:
                groups[key] = {
                    "po": po,
                    "line": line,
                    "evidence": {s: [] for s in FIELDS},
                }
            groups[key]["evidence"][source].append(entry)
    # 18+6 digits per operand, two factors and at most 10,000 terms.
    # A private context prevents the caller's precision from rounding valid totals.
    with localcontext(Context(prec=60)):
        for group in groups.values():
            _evaluate(group, limit)
    return list(groups.values())


def demo_files() -> dict[str, bytes]:
    """A synthetic office-supply shipment with partial, split and disputed lines."""
    orders = [["PO", "Line", "Ordered qty", "Unit price"]]
    receipts = [["PO", "Line", "Received qty", "Receipt ID"]]
    invoices = [["PO", "Line", "Billed qty", "Unit price", "Invoice ID"]]
    products = [
        ("PAPER-A4", 100, "12.00"),
        ("INK-C", 50, "24.00"),
        ("FOLDER-S", 80, "6.00"),
        ("CABLE-2M", 15, "8.00"),
        ("CLIP-A", 60, "4.20"),
        ("LABEL-L", 30, "3.00"),
        ("MARKER-B", 45, "5.00"),
        ("BINDER-R", 120, "2.50"),
        ("DESK-MAT", 12, "16.90"),
    ]
    for i in range(30):
        po = f"PO-{2401 + i // 3}"
        line, qty, price = products[i % len(products)]
        orders.append([po, line, qty, price])
        received = {0: [40, 60], 1: [40], 3: [18], 5: [20], 6: [], 8: [5, 7]}.get(
            i, [qty]
        )
        billed = {2: [40, 40], 5: [20], 6: [], 7: [80], 8: [3, 9]}.get(i, [qty])
        for j, units in enumerate(received):
            receipts.append([po, line, units, f"GR-{8100 + 2 * i + j}"])
        for j, units in enumerate(billed):
            rate = {0: "12.50", 4: "4.22"}.get(i, price)
            ref = 9100 + 2 * i + (0 if i == 2 else j)
            invoices.append([po, line, units, rate, f"INV-{ref}"])
    invoices.append(["PO-2499", "PAPER-A4", 3, "12.00", "INV-9999"])

    def encode(rows):
        buf = io.StringIO(newline="")
        csv.writer(buf).writerows(rows)
        return buf.getvalue().encode("utf-8")

    return {
        "Orders.csv": encode(orders),
        "Receipts.csv": encode(receipts),
        "Invoices.csv": encode(invoices),
    }
