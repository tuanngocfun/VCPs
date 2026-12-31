"""Read office files in memory. Locations are one-based and refer to the source."""

import csv
import json
from datetime import date, time, timedelta
from io import BytesIO, StringIO
from pathlib import PurePath
from zipfile import ZipFile

MAX_BYTES = 12 * 1024 * 1024
MAX_CHARS = 4_000_000
MAX_CHUNKS = 10_000
CHUNK_SIZE = 1600


class _Problem(ValueError):
    """An error whose message is safe to show to the user."""


def _decode(data):
    codec = "utf-16" if data.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
    try:
        text = data.decode(codec)
    except UnicodeError:
        raise _Problem(
            "Save the file as UTF-8 or UTF-16 with a byte order mark."
        ) from None
    if "\0" in text:
        raise _Problem("This looks like binary data. Please choose a text file.")
    if len(text) > MAX_CHARS:
        raise _Problem("This text is too large. Split it into smaller files.")
    return text


def _lines(data):
    lines = []
    location = ""
    size = 0
    for number, line in enumerate(StringIO(_decode(data), newline=None), 1):
        if lines and (not line.strip() or size + len(line) > CHUNK_SIZE):
            yield location, "".join(lines)
            lines = []
            size = 0
        if not line.strip():
            continue
        if not lines:
            start = number
        location = f"Line {start}" if start == number else f"Lines {start}–{number}"
        lines.append(line)
        size += len(line)
    if lines:
        yield location, "".join(lines)


def _json(data):
    try:
        value = json.loads(_decode(data))
        records = enumerate(value) if isinstance(value, list) else [(None, value)]
        for index, record in records:
            location = "$" if index is None else f"$[{index}]"
            yield location, json.dumps(record, ensure_ascii=False, allow_nan=False)
    except (json.JSONDecodeError, RecursionError, UnicodeError):
        raise _Problem("Invalid JSON. Check the file and try again.") from None


def _cell_text(value):
    if value is None:
        return ""
    if isinstance(value, (str, int, float, date, time, timedelta)):
        return str(value)
    # Excel array formulas arrive as objects. Their repr contains a memory address.
    from openpyxl.worksheet.formula import ArrayFormula

    if isinstance(value, ArrayFormula) and value.text:
        return value.text
    raise _Problem("Unsupported spreadsheet formula. Export a copy with plain values.")


def _numbered(rows):
    """Preserve logical record numbers and leading zeroes in string-valued cells."""
    cells = 0
    for number, row in enumerate(rows, 1):
        cells += len(row)
        if number > 100_000 or cells > 500_000:
            raise _Problem("This table is too large. Split it into smaller tables.")
        values = [_cell_text(v) for v in row]
        if any(values):
            yield number, values


def _rows(rows, prefix=""):
    """Repeat short column names so individual rows can be retrieved independently."""
    headers = None
    for number, row in _numbered(rows):
        values = [v.strip() for v in row]
        fields = []
        for i, value in enumerate(values):
            if value:
                label = headers[i] if headers and i < len(headers) else ""
                fields.append(f"{label}: {value}" if label else value)
        yield f"{prefix}Row {number}", " | ".join(fields)
        if headers is None and fields:
            headers = (
                values
                if all(
                    len(v) <= 80 and (not v or any(c.isalpha() for c in v))
                    for v in values
                )
                else []
            )


def _sheets(ext, data):
    if ext != ".xlsx":
        stream = StringIO(_decode(data), newline="")
        delimiter = "," if ext == ".csv" else "\t"
        yield ext[1:].upper(), csv.reader(stream, delimiter=delimiter, strict=True)
        return

    from openpyxl import load_workbook

    book = load_workbook(
        BytesIO(data), read_only=True, data_only=False, keep_links=False
    )
    try:
        for sheet in book.worksheets:
            if sheet.sheet_state == "visible":
                # Ignore stale dimensions from exporters. Formulas stay inert text.
                sheet.reset_dimensions()
                yield sheet.title, sheet.values
    finally:
        book.close()


def _tabular(ext, data):
    for name, rows in _sheets(ext, data):
        yield from _rows(rows, f"{name} · " if ext == ".xlsx" else "")


def tables(filename: str, data: bytes) -> list[dict]:
    """Build rectangular tables with explicit headings and unmodified string cells."""
    ext = PurePath(filename).suffix.lower()
    if ext not in {".csv", ".tsv", ".xlsx"}:
        raise _Problem("Choose a CSV, TSV or XLSX file.")
    _validate(ext, data)
    result = []
    nrows = cells = chars = 0
    try:
        for name, rows in _sheets(ext, data):
            table = None
            for number, values in _numbered(rows):
                chars += sum(map(len, values))
                if chars > MAX_CHARS:
                    raise _Problem(
                        "Too much table text. Split the file before importing."
                    )
                if not any(v.strip() for v in values):
                    continue
                if table is None:
                    columns = {i: v.strip() for i, v in enumerate(values) if v.strip()}
                    headers = list(columns.values())
                    if len({h.casefold() for h in headers}) != len(headers):
                        raise _Problem(
                            f"{name} has duplicate column headers. Rename them first."
                        )
                    table = {"name": name, "headers": headers, "rows": []}
                    result.append(table)
                    continue
                if any(v and i not in columns for i, v in enumerate(values)):
                    raise _Problem(
                        f"{name} row {number} contains data without a column header."
                    )
                nrows += 1
                cells += len(columns)
                if nrows > MAX_CHUNKS or cells > 500_000:
                    raise _Problem(
                        "Too many rows or cells. Split the file before importing."
                    )
                table["rows"].append(
                    [number, [values[i] if i < len(values) else "" for i in columns]]
                )
    except _Problem:
        raise
    except Exception as error:
        raise _Problem(
            "Could not read this table. Check its format and cell values."
        ) from error
    if not result:
        raise _Problem("No visible table with column headers found.")
    return result


def _check_package(data):
    # Bound the expanded package before giving it to an Office parser.
    with ZipFile(BytesIO(data)) as package:
        members = package.infolist()
        if len(members) > 2048 or sum(m.file_size for m in members) > 64 * 1024 * 1024:
            raise _Problem(
                "The expanded Office file is too large. Split it before importing."
            )
        if any(m.flag_bits & 1 for m in members):
            raise _Problem("Please provide an unencrypted copy of this file.")
        if "[Content_Types].xml" not in package.namelist():
            raise _Problem("This is not a valid Office file. Check the file extension.")


def _document(data):
    from docx import Document
    from docx.table import Table

    paragraph = table = 0
    for block in Document(BytesIO(data)).iter_inner_content():
        if isinstance(block, Table):
            table += 1
            rows = ([cell.text for cell in row.cells] for row in block.rows)
            yield from _rows(rows, f"Table {table} · ")
        else:
            paragraph += 1
            yield f"Paragraph {paragraph}", block.text


def _slide_text(shapes):
    from pptx.enum.shapes import MSO_SHAPE_TYPE

    for shape in shapes:
        if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
            yield from _slide_text(shape.shapes)
        elif shape.has_table:
            for row in shape.table.rows:
                yield " | ".join(cell.text for cell in row.cells if cell.text)
        elif shape.has_text_frame:
            yield shape.text


def _slides(data):
    from pptx import Presentation

    for number, slide in enumerate(Presentation(BytesIO(data)).slides, 1):
        yield f"Slide {number}", "\n".join(_slide_text(slide.shapes))


def _pdf(data):
    from pypdf import PdfReader

    if b"%PDF-" not in data[:1024]:
        raise _Problem("This file does not appear to be a PDF.")
    reader = PdfReader(BytesIO(data))
    if reader.is_encrypted:
        raise _Problem("Please provide an unencrypted PDF.")
    if len(reader.pages) > 500:
        raise _Problem("This PDF exceeds 500 pages. Split it before importing.")
    for number, page in enumerate(reader.pages, 1):
        yield f"Page {number}", page.extract_text()


_READERS = {
    ".txt": _lines,
    ".md": _lines,
    ".json": _json,
    ".csv": lambda data: _tabular(".csv", data),
    ".tsv": lambda data: _tabular(".tsv", data),
    ".xlsx": lambda data: _tabular(".xlsx", data),
    ".docx": _document,
    ".pptx": _slides,
    ".pdf": _pdf,
}
SUPPORTED = tuple(sorted(_READERS))


def _parts(text):
    """Prefer word boundaries while keeping a hard limit on unbroken strings."""
    start = 0
    while len(text) - start > CHUNK_SIZE:
        stop = start + CHUNK_SIZE
        boundary = text.rfind(" ", start + CHUNK_SIZE // 2, stop)
        if boundary != -1:
            stop = boundary
        yield text[start:stop].strip()
        start = stop
    yield text[start:].strip()


def _validate(ext, data):
    if ext not in SUPPORTED:
        raise _Problem("Unsupported file type. Choose " + ", ".join(SUPPORTED) + ".")
    if not data:
        raise _Problem("The file is empty.")
    if len(data) > MAX_BYTES:
        raise _Problem("The file exceeds the 12 MiB upload limit.")

    if ext in {".xlsx", ".docx", ".pptx"}:
        try:
            _check_package(data)
        except _Problem:
            raise
        except Exception as error:
            raise _Problem(
                "Could not open this Office file. Check the file format."
            ) from error


def extract(filename: str, data: bytes) -> list[tuple[str, str]]:
    """Return (source location, plain text) pairs or reject the entire import."""
    ext = PurePath(filename).suffix.lower()
    _validate(ext, data)
    chunks = []
    chars = 0
    try:
        for location, raw in _READERS[ext](data):
            text = raw.replace("\0", "").strip()
            if not text:
                continue
            chars += len(text)
            if chars > MAX_CHARS:
                raise _Problem(
                    "Too much extracted text. Split the document before importing."
                )
            text.encode(
                "utf-8"
            )  # Reject unpaired surrogates before writing to storage.
            for i, part in enumerate(_parts(text), 1):
                if part:
                    label = (
                        location
                        if len(text) <= CHUNK_SIZE
                        else f"{location} · Part {i}"
                    )
                    chunks.append((label, part))
                    if len(chunks) > MAX_CHUNKS:
                        raise _Problem(
                            "Too many sections. Split the document before importing."
                        )
    except _Problem:
        raise
    except csv.Error:
        raise _Problem(
            "Check the table's quoting and cell lengths before importing."
        ) from None
    except Exception as error:
        raise _Problem(
            f"Could not read this {ext[1:].upper()} file. Check its format and content."
        ) from error

    if not chunks:
        hint = " Run OCR on scanned pages first." if ext == ".pdf" else ""
        raise _Problem("No readable text found." + hint)
    return chunks
