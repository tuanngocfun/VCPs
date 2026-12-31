"""Workspace-owned three-way match snapshots and line-level comparisons.

Snapshots are independent evidence. They intentionally do not reference the
source items with foreign keys. Only deleting a run removes its captured lines.
"""

import csv
import io
import json
import re
from collections import Counter

from . import procurement, store
from .compare import _csv_text

SCHEMA = """
CREATE TABLE IF NOT EXISTS match_runs(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    space_id INTEGER NOT NULL REFERENCES spaces ON DELETE CASCADE,
    created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    metadata TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS match_runs_space ON match_runs(space_id, id);
CREATE TABLE IF NOT EXISTS match_lines(
    run_id INTEGER NOT NULL REFERENCES match_runs ON DELETE CASCADE,
    position INTEGER NOT NULL,
    identity TEXT,
    signature TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('exception','pending','match')),
    searchable TEXT NOT NULL,
    data TEXT NOT NULL,
    PRIMARY KEY(run_id, position),
    UNIQUE(run_id, identity)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS match_lines_status ON match_lines(run_id, status, position);
"""
_STATES = ("exception", "pending", "match")
_CHANGES = ("new", "changed", "unchanged", "removed")
_MAX_INT = 2**63 - 1
_MAX_SNAPSHOT_BYTES = 60 * 1024**2
_XML_CONTROLS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]")


def _dump(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def _fits_excel(text):
    # The workbook writer renders XML control codes as six printable characters.
    units = len(text.encode("utf-16-le")) // 2
    return units + 5 * len(_XML_CONTROLS.findall(text)) <= 32767


def _input(db, sid, role, spec):
    required = ("id", "sheet", *procurement.FIELDS[role])
    if (
        not isinstance(spec, dict)
        or not all(
            type(spec.get(k)) is int and 0 <= spec[k] <= _MAX_INT for k in required
        )
        or not spec["id"]
    ):
        raise ValueError(f"Choose a source, sheet and columns for {role}.")
    source = store.required(
        db.execute(
            """SELECT i.title, i.digest, s.data FROM items i
           JOIN sheets s ON s.item=i.id
           WHERE i.space_id=? AND i.id=? AND s.idx=?""",
            (sid, spec["id"], spec["sheet"]),
        ).fetchone()
    )
    table = json.loads(source["data"])
    fields = {k: spec[k] for k in procurement.FIELDS[role]}
    if len(set(fields.values())) != len(fields) or max(fields.values()) >= len(
        table["headers"]
    ):
        raise ValueError(f"Choose distinct columns from the selected {role} sheet.")
    if not table["rows"]:
        raise ValueError(
            f"The {role} sheet has headers but no records. Choose a populated sheet."
        )
    labels = [
        source["title"],
        table["name"],
        *(table["headers"][i] for i in fields.values()),
    ]
    if not all(_fits_excel(label) for label in labels):
        raise ValueError(
            f"Shorten the filename, sheet name or mapped column headers in {role} for Excel."
        )
    metadata = {
        "id": spec["id"],
        "title": source["title"],
        "digest": source["digest"],
        "sheet": table["name"],
        "sheet_index": spec["sheet"],
        "headers": table["headers"],
        "fields": fields,
    }
    return metadata, {**table, **fields}


def preview(db, sid, obj):
    """Resolve a mapping and compute a match without saving any rows."""
    if not isinstance(obj, dict):
        raise ValueError("Provide a three-way match configuration.")
    name = obj.get("name", "Preview")
    if (
        not isinstance(name, str)
        or not 1 <= len(name.strip()) <= 100
        or not name.isprintable()
    ):
        raise ValueError("Enter a name on one line, up to 100 characters.")
    currency = obj.get("currency")
    if not isinstance(currency, str) or not re.fullmatch(r"[A-Z]{3}", currency):
        raise ValueError("Enter a three-letter uppercase currency code.")
    tolerance = obj.get("tolerance", "0")
    if not isinstance(tolerance, str):
        raise ValueError("Enter the unit price tolerance as a decimal string.")
    sources, tables = {}, {}
    seen = set()
    for role in procurement.FIELDS:
        src, table = _input(db, sid, role, obj.get(role))
        key = (src["id"], src["sheet_index"])
        if key in seen:
            raise ValueError("Use three different files or worksheets.")
        sources[role] = src
        tables[role] = table
        seen.add(key)
    rows = procurement.match(
        tables["orders"], tables["receipts"], tables["invoices"], tolerance
    )
    counts = Counter(row["status"] for row in rows)
    rows.sort(key=lambda r: _STATES.index(r["status"]))
    return {
        "name": name.strip(),
        "currency": currency,
        "tolerance": tolerance.strip(),
        "algorithm": procurement.ALGORITHM_VERSION,
        "sources": sources,
        "counts": {state: counts[state] for state in _STATES},
        "total": len(rows),
        "rows": rows,
    }


def _line(run_id, position, row):
    # Invalid keys must not relate two otherwise unrelated lines. SQLite
    # permits multiple NULLs in a unique index and they never join by equality.
    po, line = row["po"], row["line"]
    identity = (
        _dump([po, line])
        if all(v and not v.startswith("=") for v in (po, line))
        else None
    )
    # A repeated delivery belongs in the multiset even when values are equal.
    # Exclude row numbers and sort the evidence so a reordered export is stable.
    evidence = {}
    terms = [po, line, *row["reasons"]]
    for role, records in row["evidence"].items():
        entries = []
        for record in records:
            values = {k: v for k, v in record.items() if k != "row"}
            terms.extend(str(v) for v in values.values() if v is not None)
            entries.append(_dump(values))
        evidence[role] = sorted(entries)
    canonical = {**row, "reasons": sorted(row["reasons"]), "evidence": evidence}
    signature = store.fingerprint(_dump(canonical).encode())
    return (
        run_id,
        position,
        identity,
        signature,
        row["status"],
        "\n".join(terms).casefold(),
        _dump(row),
    )


def create(db, sid, obj):
    """Create one independent snapshot in the caller's transaction."""
    if not isinstance(obj, dict) or "name" not in obj:
        raise ValueError("Name this match before saving.")
    if not db.in_transaction:
        db.execute("BEGIN IMMEDIATE")
    result = preview(db, sid, obj)
    rows = result.pop("rows")
    metadata = _dump(result)
    # Reserve space for the final JSON envelope below the 64 MiB member limit.
    if (
        len(metadata.encode()) + sum(len(_dump(r).encode()) + 1 for r in rows)
        > _MAX_SNAPSHOT_BYTES
    ):
        raise ValueError(
            "The match is too large to archive. Split the batch into smaller files."
        )
    rid = db.execute(
        "INSERT INTO match_runs(space_id, metadata) VALUES(?,?)", (sid, metadata)
    ).lastrowid
    db.executemany(
        "INSERT INTO match_lines VALUES(?,?,?,?,?,?,?)",
        (_line(rid, index, row) for index, row in enumerate(rows)),
    )
    return _get(db, sid, rid)


def _summary(record):
    return {
        "id": record["id"],
        "created": record["created"],
        **json.loads(record["metadata"]),
    }


def _get(db, sid, rid):
    record = db.execute(
        "SELECT * FROM match_runs WHERE space_id=? AND id=?", (sid, rid)
    ).fetchone()
    return _summary(store.required(record))


def list_runs(db, sid):
    return [
        _summary(r)
        for r in db.execute(
            "SELECT * FROM match_runs WHERE space_id=? ORDER BY id DESC", (sid,)
        )
    ]


def full(db, sid, rid):
    if not db.in_transaction:
        db.execute("BEGIN")
    summary = _get(db, sid, rid)
    rows = db.execute(
        "SELECT data FROM match_lines WHERE run_id=? ORDER BY position", (rid,)
    )
    return {**summary, "rows": [json.loads(r[0]) for r in rows]}


def delete(db, sid, rid):
    cur = db.execute("DELETE FROM match_runs WHERE space_id=? AND id=?", (sid, rid))
    if not cur.rowcount:
        raise store.Missing()
    return {"deleted": True}


def _number(value, label, minimum=0, maximum=_MAX_INT):
    if isinstance(value, str) and re.fullmatch("[0-9]{1,19}", value):
        value = int(value)
    if type(value) is not int or not minimum <= value <= maximum:
        raise ValueError(f"Invalid {label}.")
    return value


# Keep only line locations and tags in the intermediate result. Pagination
# precedes decoding the evidence payload, including when finding removed lines.
_DIFF = """
SELECT a.run_id, a.position, b.position AS previous, a.status,
       CASE WHEN b.position IS NULL THEN 'new'
            WHEN a.signature = b.signature THEN 'unchanged'
            ELSE 'changed' END AS change, 0 AS removed
  FROM match_lines a LEFT JOIN match_lines b
    ON b.run_id=:against AND b.identity=a.identity
 WHERE a.run_id=:rid AND (:q='' OR instr(a.searchable,:q)>0)
 UNION ALL
SELECT b.run_id, b.position, b.position, b.status, 'removed', 1
  FROM match_lines b LEFT JOIN match_lines a
    ON a.run_id=:rid AND a.identity=b.identity
 WHERE b.run_id=:against AND a.position IS NULL
   AND (:q='' OR instr(b.searchable,:q)>0)
"""
_FILTER = (
    "WHERE (:status='all' OR status=:status) AND (:change='all' OR change=:change)"
)
_CANDIDATES = "WITH candidates AS (" + _DIFF + ") "
_PAGE = """
SELECT {columns}
FROM (
    SELECT * FROM candidates
    {filters}
    ORDER BY removed, position LIMIT :limit OFFSET :offset
) p
JOIN match_lines a ON a.run_id=p.run_id AND a.position=p.position
LEFT JOIN match_lines b ON b.run_id=:against AND b.position=p.previous
ORDER BY p.removed, p.position
"""


def _page(db, summary, params):
    # Use the run's stored counts for ordinary paging. With no text search this
    # needs only the primary key or the per-status index, even on large runs.
    where = " WHERE run_id=:rid"
    filtered = summary["total"]
    if params["status"] != "all":
        where += " AND status=:status"
        filtered = summary["counts"][params["status"]]
    if params["q"]:
        where += " AND instr(searchable,:q)>0"
        filtered = db.execute(
            "SELECT count(*) FROM match_lines" + where, params
        ).fetchone()[0]
    page = db.execute(
        "SELECT data FROM match_lines"
        + where
        + " ORDER BY position LIMIT :limit OFFSET :offset",
        params,
    )
    return filtered, [json.loads(r[0]) for r in page], None


def _pairs(db, params, *, compact=False):
    columns = "a.data, p.change, b.data"
    if compact:
        # Omit raw evidence before sorting the result. Keep each line once,
        # even when it aggregates thousands of receipt or invoice rows.
        columns = """json_remove(a.data,'$.evidence'), p.change,
                     CASE WHEN NOT p.removed THEN json_remove(b.data,'$.evidence') END"""
    return db.execute(
        _CANDIDATES + _PAGE.format(filters=_FILTER, columns=columns), params
    )


def _comparison(db, summary, params):
    diff = {"against": params["against"], **dict.fromkeys(_CHANGES, 0)}
    counts = db.execute(
        _CANDIDATES + "SELECT change,count(*) FROM candidates GROUP BY change",
        {**params, "q": ""},
    )
    diff.update(dict(counts))
    if params["q"] or params["status"] != "all":
        filtered = db.execute(
            _CANDIDATES + "SELECT count(*) FROM candidates " + _FILTER, params
        ).fetchone()[0]
    elif params["change"] != "all":
        filtered = diff[params["change"]]
    else:
        filtered = summary["total"] + diff["removed"]
    rows = []
    for data, tag, prior in _pairs(db, params):
        current = json.loads(data)
        current.update(change=tag, previous=json.loads(prior) if prior else None)
        rows.append(current)
    return filtered, rows, diff


def _selection(db, sid, rid, query):
    if not db.in_transaction:
        db.execute("BEGIN")
    summary = _get(db, sid, rid)
    previous = None
    against = query.get("against")
    if against is not None:
        against = _number(against, "comparison run", minimum=1)
        if against == rid:
            raise ValueError("Select a different run to compare.")
        previous = _get(db, sid, against)
        if previous["currency"] != summary["currency"]:
            raise ValueError("Compare runs in the same currency.")
    status = query.get("status", "all")
    change = query.get("change", "all")
    if status not in (*_STATES, "all") or change not in (*_CHANGES, "all"):
        raise ValueError("Invalid match or change filter.")
    if change != "all" and not against:
        raise ValueError("Select another run to filter by change.")
    q = query.get("q", "")
    if not isinstance(q, str) or len(q) > 200 or "\0" in q:
        raise ValueError("Search with up to 200 characters.")
    params = {
        "rid": rid,
        "against": against,
        "status": status,
        "change": change,
        "q": q.strip().casefold(),
    }
    return summary, previous, params


def detail(db, sid, rid, query):
    """Return a stable filtered page with unfiltered counts for the whole run."""
    summary, previous, params = _selection(db, sid, rid, query)
    limit = _number(query.get("limit", 25), "page size", 1, 100)
    offset = _number(query.get("offset", 0), "offset")
    params.update(limit=limit, offset=offset)
    fetch = _comparison if previous else _page
    filtered, rows, diff = fetch(db, summary, params)
    return {
        **summary,
        "filtered": filtered,
        "offset": offset,
        "limit": limit,
        "rows": rows,
        "diff": diff,
    }


_DELTA_FIELDS = (
    "status",
    "ordered",
    "received",
    "billed",
    "unit_price",
    "amount",
    "variance",
    "reasons",
)


def _delta_values(row):
    if row is None:
        return [""] * len(_DELTA_FIELDS)
    # Numeric fields come from the exact decimal engine. Preserve signed
    # variance as a number while escaping text originating in the source.
    return [
        *(row[k] for k in _DELTA_FIELDS[:-1]),
        _csv_text(" | ".join(row["reasons"])),
    ]


def changes_csv(db, sid, rid, query) -> bytes:
    """Stream the complete filtered comparison into one CSV, independent of paging."""
    current, previous, params = _selection(db, sid, rid, query)
    if previous is None:
        raise ValueError("Select a comparison run before exporting changes.")
    params.update(limit=-1, offset=0)
    sides = ("old", "new")
    context = [
        current["currency"],
        *(
            value
            for run in (previous, current)
            for value in (
                run["id"],
                _csv_text(run["name"]),
                _csv_text(run["tolerance"]),
            )
        ),
    ]
    output = io.BytesIO()
    with io.TextIOWrapper(output, encoding="utf-8-sig", newline="") as text:
        writer = csv.writer(text, quoting=csv.QUOTE_ALL)
        writer.writerow(
            [
                "change",
                "po",
                "line",
                "currency",
                *(
                    f"{side}_{key}"
                    for side in sides
                    for key in ("run_id", "run_name", "tolerance")
                ),
                *(f"{side}_{key}" for side in sides for key in _DELTA_FIELDS),
                "review_scope",
            ]
        )
        for data, tag, prior in _pairs(db, params, compact=True):
            row = json.loads(data)
            old = row if tag == "removed" else json.loads(prior) if prior else None
            new = None if tag == "removed" else row
            writer.writerow(
                [
                    tag,
                    _csv_text(row["po"]),
                    _csv_text(row["line"]),
                    *context,
                    *_delta_values(old),
                    *_delta_values(new),
                    "Review only. No payment approval.",
                ]
            )
        text.flush()
        return output.getvalue()
