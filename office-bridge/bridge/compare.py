"""Reconcile two selected table columns without guessing matches or rounding."""

import csv
import io
import re
from decimal import MAX_EMAX, MIN_EMIN, Decimal, localcontext

_AMOUNT = re.compile(r"[+-]?(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:\.[0-9]+)?")


def _records(table: dict, side: str):
    if not isinstance(table, dict):
        raise ValueError(f"{side} table is required.")
    headers, rows = table.get("headers"), table.get("rows")
    if not isinstance(headers, (list, tuple)) or not all(
        isinstance(h, str) for h in headers
    ):
        raise ValueError(f"{side} headers must be a list of column names.")
    key, value = table.get("key"), table.get("value")
    if any(type(i) is not int or not 0 <= i < len(headers) for i in (key, value)):
        raise ValueError(f"Choose valid key and value columns for the {side} table.")
    if key == value:
        raise ValueError(
            f"Choose different key and value columns for the {side} table."
        )
    if not isinstance(rows, (list, tuple)):
        raise ValueError(f"{side} rows must be a list.")
    seen = set()
    for entry in rows:
        if not isinstance(entry, (list, tuple)) or len(entry) != 2:
            raise ValueError(f"Invalid source row in the {side} table.")
        number, cells = entry
        if type(number) is not int or number < 1 or number in seen:
            raise ValueError(
                f"{side} source row numbers must be unique positive integers."
            )
        seen.add(number)
        if not isinstance(cells, (list, tuple)) or not all(
            isinstance(c, str) for c in cells
        ):
            raise ValueError(
                f"The {side} table must contain text cells at row {number}."
            )
        # CSV rows may omit trailing empty cells. Keep those rows visible for review.
        identifier = cells[key].strip() if key < len(cells) else ""
        raw = cells[value] if value < len(cells) else ""
        yield identifier, {"row": number, "value": raw}


def _classify(key: str, left: list, right: list, mode: str) -> tuple[str, str, str]:
    if not key:
        return "invalid", "Missing key.", ""
    if key.startswith("="):
        return "invalid", "The key is a formula.", ""
    if len(left) > 1 or len(right) > 1:
        return "duplicate", "Repeated key. Review all occurrences before pairing.", ""

    problems = []
    values = []
    for side, records in (("Left", left), ("Right", right)):
        if not records:
            continue
        value = records[0]["value"].strip()
        if not value:
            problems.append(f"{side} value is blank.")
        elif value.startswith("="):
            problems.append(f"{side} value is a formula.")
        elif mode == "money" and not _AMOUNT.fullmatch(value):
            problems.append(f"{side} value is not a valid decimal amount.")
        values.append(value)

    if problems:
        return "invalid", " ".join(problems), ""
    if not right:
        return "left_only", "Key missing on the right.", ""
    if not left:
        return "right_only", "Key missing on the left.", ""

    a, b = values
    if mode == "text":
        if a == b:
            return "match", "Values match.", ""
        return "mismatch", "Values differ.", ""

    # Preserve all significant digits, even when amounts exceed the default
    # 28-digit decimal precision or have very different fractional scales.
    with localcontext() as context:
        context.prec = len(a) + len(b) + 1
        context.Emax, context.Emin = MAX_EMAX, MIN_EMIN
        delta = Decimal(b.replace(",", "")) - Decimal(a.replace(",", ""))
        if delta.is_zero():
            return "match", "Amounts match.", format(delta.copy_abs(), "f")
        return "mismatch", "Amounts differ.", format(delta, "f")


def compare(left: dict, right: dict, mode: str) -> list[dict]:
    """Group by trimmed, case-sensitive keys in first-seen order, left then right."""
    if mode not in ("money", "text"):
        raise ValueError("Comparison mode must be money or text.")
    groups = {}
    for side, table in (("left", left), ("right", right)):
        for key, record in _records(table, side):
            # Unusable identifiers cannot connect two otherwise unrelated rows.
            identity = key if key and not key.startswith("=") else (side, record["row"])
            group = groups.setdefault(identity, {"key": key, "left": [], "right": []})
            group[side].append(record)

    for group in groups.values():
        status, reason, delta = _classify(
            group["key"], group["left"], group["right"], mode
        )
        group.update(status=status, reason=reason, delta=delta)
    return list(groups.values())


def _csv_text(value: str) -> str:
    """Escape source text that spreadsheets might interpret as a formula."""
    for char in value:
        if char in "=+-@\t\r\n＝＋－＠":
            return "'" + value
        if not char.isspace() and char not in "\ufeff\u200b":
            break
    return value


def _csv_source(entry: dict | None) -> tuple:
    if entry is None:
        return "", ""
    if (
        not isinstance(entry, dict)
        or type(entry.get("row")) is not int
        or entry["row"] < 1
        or not isinstance(entry.get("value"), str)
    ):
        raise ValueError("Invalid source row in comparison result.")
    return entry["row"], _csv_text(entry["value"])


def csv_export(rows: list[dict]) -> bytes:
    """Export each comparison, expanding ambiguous groups into unpaired lines."""
    if not isinstance(rows, list):
        raise ValueError("Expected a list of comparison results.")
    output = io.StringIO(newline="")
    writer = csv.writer(output, quoting=csv.QUOTE_ALL)
    writer.writerow(
        [
            "key",
            "status",
            "left_row",
            "left_value",
            "right_row",
            "right_value",
            "delta",
            "reason",
            "review_state",
            "review_comment",
            "review_scope",
        ]
    )
    for group in rows:
        fields = ("key", "status", "reason", "delta")
        if not isinstance(group, dict) or any(
            not isinstance(group.get(k), str) for k in fields
        ):
            raise ValueError("Invalid comparison result.")
        left, right = group.get("left"), group.get("right")
        if (
            not isinstance(left, list)
            or not isinstance(right, list)
            or not (left or right)
        ):
            raise ValueError("Comparison result is missing source rows.")
        if group["delta"] and not _AMOUNT.fullmatch(group["delta"]):
            raise ValueError("Expected a numeric difference.")
        key, status, reason = (_csv_text(group[k]) for k in ("key", "status", "reason"))
        if len(left) > 1 or len(right) > 1:
            pairs = [(entry, None) for entry in left] + [
                (None, entry) for entry in right
            ]
        else:
            pairs = [(left[0] if left else None, right[0] if right else None)]
        for a, b in pairs:
            writer.writerow(
                [
                    key, status, *_csv_source(a), *_csv_source(b), group["delta"], reason,
                    _csv_text(group.get("review_state", "")),
                    _csv_text(group.get("review_comment", "")),
                    "Review only. No payment approval.",
                ]
            )
    return output.getvalue().encode("utf-8-sig")
