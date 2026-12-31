"""Portable three-way match evidence. Verify a ZIP with python -m bridge.evidence FILE."""

import argparse
import hashlib
import json
import re
import zipfile
import zlib
from collections import Counter
from io import BytesIO
from pathlib import Path

from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Alignment, Font, NamedStyle, PatternFill
from openpyxl.utils import get_column_letter

_ROLES = {"orders": "Purchase orders", "receipts": "Receipts", "invoices": "Invoices"}
_FIELDS = {
    "po": "PO",
    "line": "Line",
    "qty": "Quantity",
    "price": "Unit price",
    "ref": "Reference",
}
_XML_CONTROLS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]")
_MAX_MEMBER = 64 * 1024**2
_MAX_ZIP = 2 * _MAX_MEMBER + 1024**2
_MANIFEST_LIMIT = 8192
_FORMAT = "office-bridge/evidence-1"
_PAYLOADS = ("evidence.xlsx", "run.json")


def _theme(book):
    def style(name, background, foreground="183B36", size=11, bold=False, align="left"):
        book.add_named_style(
            NamedStyle(
                name=name,
                font=Font(name="Calibri", size=size, bold=bold, color=foreground),
                fill=PatternFill("solid", fgColor=background),
                alignment=Alignment(
                    vertical="center", horizontal=align, wrap_text=True, indent=1
                ),
            )
        )

    style("title", "103A35", "FFFFFF", 15, True)
    style("caption", "E5F3EE", "185B51")
    style("warning", "FFEFDC", "873818", 11, True)
    style("header", "096755", "FFFFFF", 11, True)
    style("match", "E5F5EB", "11634E", 11, True)
    style("pending", "FFF4DA", "785400", 11, True)
    style("exception", "FFEAE1", "9B392B", 11, True)
    for stripe, bg in enumerate(("FFFFFF", "F0F6F5")):
        style(f"data{stripe}", bg)
        style(f"amount{stripe}", bg, align="right")


def _cell(ws, value, style):
    # Excel would round long numbers and openpyxl infers formulas/errors from
    # text prefixes. Explicit string cells retain exact decimals and literal IDs.
    if isinstance(value, str):
        value = _XML_CONTROLS.sub(lambda m: f"\\u{ord(m[0]):04x}", value)
        if len(value.encode("utf-16-le")) > 65534:
            raise ValueError(
                "An evidence value exceeds Excel's 32,767 character limit."
            )
    cell = WriteOnlyCell(ws, value)
    cell.style = style
    if isinstance(value, str):
        cell.data_type = "s"
        cell.number_format = "@"
    return cell


def _sheet(book, title, widths):
    ws = book.create_sheet(title)
    ws.sheet_view.showGridLines = False
    ws.sheet_view.zoomScale = 90
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.sheet_properties.tabColor = "B14F37" if title == "Exceptions" else "096755"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.oddFooter.left.text = "Office Bridge   /   Review only. No payment approval."
    ws.oddFooter.right.text = "Page &P of &N"
    for i, width in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = width
    return ws


def _band(ws, row, text, style, height=27):
    ws.row_dimensions[row].height = height
    ws.merged_cells.add(f"A{row}:{get_column_letter(len(ws.column_dimensions))}{row}")
    ws.append([_cell(ws, text, style)])


def _summary(book, run):
    ws = _sheet(book, "Summary", [18, 21, 18, 21, 18, 21])
    counts = Counter(line["status"] for line in run["rows"])
    _band(
        ws, 1, f"Office Bridge   /   Three-way match   /   Run {run['id']}", "title", 35
    )
    _band(ws, 2, run["name"], "caption", 40)
    _band(
        ws,
        3,
        "Review only. No payment approval. Check all quantities, currency and source references.",
        "warning",
    )
    ws.row_dimensions[4].height = 34
    ws.append(
        [
            _cell(ws, v, k)
            for k in ("exception", "pending", "match")
            for v in (k.title(), counts[k])
        ]
    )
    _band(ws, 5, "Review policy", "header")
    _band(
        ws,
        6,
        f"Created {run['created']}   /   {len(run['rows'])} groups   /   {run.get('algorithm', 'three-way/1')}",
        "data0",
    )
    _band(
        ws,
        7,
        f"Currency {run['currency']}   /   Absolute unit price tolerance {run['tolerance']}   /   No currency conversion",
        "data1",
    )
    _band(
        ws,
        8,
        "Variance = invoice total minus (received quantity × order unit price). A positive result is above the received value.",
        "data0",
        38,
    )
    _band(
        ws,
        9,
        "Amounts and identifiers are literal text. Blank values are missing, inapplicable or uncertain. Check the reason before drawing conclusions.",
        "data1",
        38,
    )
    _band(ws, 10, "How to trace a result", "header")
    for row, text in enumerate(
        (
            "1   Start with Exceptions for discrepancies. Filter All lines by Pending for incomplete transactions.",
            "2   Use the group number in Source rows to see each contributing record, including repeated references.",
            "3   Check Inputs for filenames, worksheets, field mapping and SHA-256 fingerprints. Retain the original files separately.",
            "4   Reconcile control characters displayed as Unicode escapes against the exact values in the package’s run.json.",
        ),
        11,
    ):
        _band(ws, row, text, f"data{row % 2}", 36)


def _table(book, title, note, headers, widths, records, *, right=(), statuses=False):
    ws = _sheet(book, title, widths)
    ws.freeze_panes = "C4"
    ws.print_title_rows = "1:3"
    _band(ws, 1, f"Office Bridge   /   {title}", "title", 35)
    _band(ws, 2, note, "caption", 35)
    ws.row_dimensions[3].height = 30
    ws.append([_cell(ws, h, "header") for h in headers])
    last = 3
    for last, values in enumerate(records, 4):
        cells = []
        lines = 1
        for i, (value, width) in enumerate(zip(values, widths, strict=True)):
            style = ("amount" if i in right else "data") + str(last % 2)
            if statuses and i == 1:
                style = value
                value = value.title()
            if isinstance(value, str):
                lines = max(
                    lines, sum(1 + len(s) // (width - 5) for s in value.split("\n"))
                )
            cells.append(_cell(ws, value, style))
        ws.row_dimensions[last].height = min(400, 10 + 16 * lines)
        ws.append(cells)
    ws.auto_filter.ref = f"A3:{get_column_letter(len(headers))}{last}"
    if last == 3:
        _band(ws, 4, "No records in this selection.", "caption")


def _lines(rows, exceptions_only):
    for i, group in enumerate(rows, 1):
        if exceptions_only and group["status"] != "exception":
            continue
        yield (
            i,
            group["status"],
            group["po"],
            group["line"],
            group["ordered"],
            group["received"],
            group["billed"],
            group["unit_price"],
            group["amount"],
            group["variance"],
            "\n".join(group["reasons"]),
        )


def _evidence(rows):
    for i, group in enumerate(rows, 1):
        for role, title in _ROLES.items():
            for row in group["evidence"][role]:
                yield (
                    i,
                    group["status"],
                    group["po"],
                    group["line"],
                    title,
                    row["row"],
                    row.get("ref"),
                    row["qty"],
                    row.get("price"),
                )


def _inputs(sources):
    for role, label in _ROLES.items():
        entry = sources[role]
        for field, meaning in _FIELDS.items():
            if field in entry["fields"]:
                idx = entry["fields"][field]
                yield (
                    label,
                    entry["id"],
                    entry["title"],
                    entry["sheet"],
                    meaning,
                    idx + 1,
                    entry["headers"][idx],
                    entry["digest"],
                )


def workbook(run: dict) -> bytes:
    """Build a static XLSX with one stable group number across all evidence sheets."""
    book = Workbook(write_only=True)
    book.properties.creator = "Office Bridge"
    book.properties.title = "Three-way match evidence"
    _theme(book)
    _summary(book, run)
    for title in ("Exceptions", "All lines"):
        _table(
            book,
            title,
            f"Run {run['id']}   /   {run['currency']}   /   Quantities and amounts are exact text. Filter Source rows by group number for the underlying records.",
            (
                "Group",
                "Status",
                "PO",
                "Line",
                "Ordered",
                "Received",
                "Billed",
                "Order price",
                "Invoice total",
                "Variance",
                "Reasons",
            ),
            (13, 19, 22, 19, 16, 16, 16, 19, 20, 19, 55),
            _lines(run["rows"], title == "Exceptions"),
            right=range(4, 10),
            statuses=True,
        )
    _table(
        book,
        "Source rows",
        "Row numbers refer to the worksheet or logical CSV/TSV record, including the header. See Inputs for the selected columns.",
        (
            "Group",
            "Status",
            "PO",
            "Line",
            "Source",
            "Source row",
            "Reference",
            "Quantity",
            "Unit price",
        ),
        (13, 19, 23, 19, 24, 17, 28, 19, 19),
        _evidence(run["rows"]),
        right=(7, 8),
        statuses=True,
    )
    _table(
        book,
        "Inputs",
        "Column numbers are one-based within the imported table. The fingerprint refers to the original file bytes.",
        (
            "Source",
            "Item ID",
            "Filename",
            "Sheet",
            "Field",
            "Column",
            "Header",
            "File SHA-256",
        ),
        (23, 14, 32, 18, 18, 13, 24, 40),
        _inputs(run["sources"]),
    )
    output = BytesIO()
    book.save(output)
    return output.getvalue()


def _json(data):
    return (
        json.dumps(
            data,
            ensure_ascii=False,
            sort_keys=True,
            allow_nan=False,
            separators=(",", ":"),
        ).encode("utf-8")
        + b"\n"
    )


def bundle(run: dict) -> bytes:
    """Export the full snapshot and workbook with an unsigned checksum manifest."""
    payloads = {"run.json": _json(run), "evidence.xlsx": workbook(run)}
    if max(map(len, payloads.values())) > _MAX_MEMBER:
        raise ValueError(
            "This run exceeds the evidence package limit. Split the inputs."
        )
    manifest = {
        "format": _FORMAT,
        "files": {
            name: {"bytes": len(content), "sha256": hashlib.sha256(content).hexdigest()}
            for name, content in payloads.items()
        },
    }
    output = BytesIO()
    with zipfile.ZipFile(output, "w") as archive:
        archive.writestr("run.json", payloads["run.json"], zipfile.ZIP_DEFLATED)
        archive.writestr("evidence.xlsx", payloads["evidence.xlsx"])
        archive.writestr("manifest.json", _json(manifest))
    return output.getvalue()


def verify_bundle(data: bytes) -> dict:
    """Verify size and SHA-256 against the included manifest without extracting files."""
    if len(data) > _MAX_ZIP:
        raise ValueError("Evidence package exceeds the verification size limit.")
    try:
        with zipfile.ZipFile(BytesIO(data)) as archive:
            names = sorted(archive.namelist())
            if names != sorted((*_PAYLOADS, "manifest.json")):
                raise ValueError("Unexpected package contents.")
            for member in archive.infolist():
                limit = (
                    _MANIFEST_LIMIT
                    if member.filename == "manifest.json"
                    else _MAX_MEMBER
                )
                if (
                    member.file_size > limit
                    or member.flag_bits & 1
                    or member.compress_type
                    not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)
                ):
                    raise ValueError("Unsupported package member or size.")
            manifest = json.loads(archive.read("manifest.json"))
            if not isinstance(manifest, dict) or manifest.get("format") != _FORMAT:
                raise ValueError("Missing or unknown Office Bridge manifest.")
            files = manifest.get("files")
            if not isinstance(files, dict) or sorted(files) != sorted(_PAYLOADS):
                raise ValueError("Incomplete evidence manifest.")
            for name in _PAYLOADS:
                digest = hashlib.sha256()
                size = 0
                with archive.open(name) as source:
                    while block := source.read(65536):
                        size += len(block)
                        digest.update(block)
                entry = files[name]
                if (
                    not isinstance(entry, dict)
                    or type(entry.get("bytes")) is not int
                    or entry["bytes"] != size
                    or entry.get("sha256") != digest.hexdigest()
                ):
                    raise ValueError(f"Checksum or size mismatch for {name}.")
            return manifest
    except (
        zipfile.BadZipFile,
        zlib.error,
        EOFError,
        RecursionError,
        RuntimeError,
        json.JSONDecodeError,
        UnicodeError,
    ) as exc:
        raise ValueError("Unreadable Office Bridge package or manifest.") from exc


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    args = parser.parse_args()
    try:
        with args.file.open("rb") as source:
            verify_bundle(source.read(_MAX_ZIP + 1))
    except (OSError, ValueError) as exc:
        parser.exit(1, f"Verification failed. {exc}\n")
    print(
        "Both files match the included checksums. This does not authenticate the sender."
    )


if __name__ == "__main__":
    main()
