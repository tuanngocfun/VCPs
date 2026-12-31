"""HTTP boundary for owner snapshots, exports and stateless MCP checks."""

import csv
import io
from zipfile import ZIP_DEFLATED, ZipFile

from starlette.responses import Response

from . import procurement, runs, store
from .extract import extract, tables


def download(body, filename, media_type="application/zip"):
    return Response(
        body,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def preview(db, sid, obj):
    """Never expose historical runs to readers of the current source files."""
    offset = obj.get("offset", 0)
    limit = obj.get("limit", 20)
    status = obj.get("status", "all")
    if (
        type(offset) is not int
        or type(limit) is not int
        or offset < 0
        or not 1 <= limit <= 20
    ):
        raise ValueError("Specify a nonnegative offset and 1–20 groups per page.")
    if status not in ("all", "match", "pending", "exception"):
        raise ValueError("Select all, match, pending or exception.")
    evidence_offset = obj.get("evidence_offset", 0)
    if type(evidence_offset) is not int or evidence_offset < 0:
        raise ValueError("Choose a nonnegative source row offset.")
    result = runs.preview(db, sid, obj)
    selection = [
        row for row in result["rows"] if status == "all" or row["status"] == status
    ]
    result.update(
        filtered=len(selection),
        offset=offset,
        limit=limit,
        rows=selection[offset : offset + limit],
    )
    # A single line may include thousands of receipts. Page those independently
    # without changing totals or requiring access to a private run.
    result.update(evidence_offset=evidence_offset, evidence_limit=20)
    for row in result["rows"]:
        records = row["evidence"]
        row["evidence_counts"] = {role: len(rows) for role, rows in records.items()}
        row["evidence"] = {
            role: rows[evidence_offset : evidence_offset + 20]
            for role, rows in records.items()
        }
    return result


def templates():
    out = io.BytesIO()
    with ZipFile(out, "w", compression=ZIP_DEFLATED) as z:
        for name, content in procurement.demo_files().items():
            z.writestr(name, content)
    return download(out.getvalue(), "purchasing-samples.zip")


def earlier(files):
    """Make an earlier cut of the same fixture, with missing and corrected lines."""
    result = {}
    # Leave out a complete order line in the first version. Reorder differences
    # alone should not count as a change.
    rows = {
        name: list(csv.reader(io.StringIO(data.decode("utf-8-sig"))))
        for name, data in files.items()
    }
    omitted = rows["Orders.csv"][9][:2]
    for name, data in rows.items():
        values = [r for r in data if r[:2] != omitted]
        if name == "Invoices.csv":
            values.append(["PO-2399", "VOID", "1", "55.00", "INV-VOID"])
            values[1][3] = "12.00"
        if name == "Receipts.csv":
            del values[2]  # the second shipment of PAPER-A4 has not arrived yet
        out = io.StringIO()
        csv.writer(out).writerows(values)
        result[name] = out.getvalue().encode()
    return result


def demo(db, sid):
    if not db.in_transaction:
        db.execute("BEGIN IMMEDIATE")
    if not db.execute("SELECT sample FROM spaces WHERE id=?", (sid,)).fetchone()[0]:
        raise ValueError("Example runs are available only in the demo workspace.")
    if runs.list_runs(db, sid):
        raise ValueError(
            "Open your saved runs instead. Sample runs are already set up."
        )
    files = procurement.demo_files()
    for suffix, version in [
        ("First pass", earlier(files)),
        ("Receiving update", files),
    ]:
        config = {"name": suffix, "currency": "USD", "tolerance": "0"}
        for role, fields in procurement.FIELDS.items():
            name = role.title() + ".csv"
            body = version[name]
            title = suffix + " · " + name
            item = store.add(
                db,
                sid,
                title,
                "csv",
                "Purchasing demo",
                extract(title, body),
                tables=tables(title, body),
                digest=store.fingerprint(body),
            )["item"]
            config[role] = {
                "id": item["id"],
                "sheet": 0,
                **{f: i for i, f in enumerate(fields)},
            }
        current = runs.create(db, sid, config)
    return current


def publish(db, sid, rid):
    """Materialize a separate, explicitly shared text snapshot for search and MCP."""
    if not db.in_transaction:
        db.execute("BEGIN IMMEDIATE")
    run = runs.full(db, sid, rid)
    counts = run["counts"]
    description = (
        f"Run #{rid} · {run['name']} · {run['created']}\n"
        f"{run['total']} groups · {counts['exception']} exceptions · {counts['pending']} pending "
        f"· {counts['match']} matched. {run['currency']} · unit price tolerance {run['tolerance']}.\n"
        "For review only. No payment approval."
    )
    chunks = [("Summary", description)]
    for role, source in run["sources"].items():
        chunks.append(
            (role.title(), f"{source['title']} (#{source['id']}, {source['sheet']})")
        )
    for i, row in enumerate(run["rows"], 1):
        if row["status"] == "match":
            continue
        traces = []
        for role, records in row["evidence"].items():
            refs = ", ".join(
                f"row {rec['row']}" + (f" ({rec['ref']})" if rec.get("ref") else "")
                for rec in records
            )
            traces.append(f"{role.title()} · {refs or 'absent'}")

        def quantity(key, record=row):
            return record[key] if record[key] is not None else "unknown"

        body = (
            f"{row['po']} / {row['line']} · {row['status']}\n"
            + "\n".join(row["reasons"])
            + f"\nOrdered {quantity('ordered')} · Received {quantity('received')} · Billed {quantity('billed')}\n"
            + "\n".join(traces)
        )
        chunks.extend(
            (f"Group {i} · Part {j // 1600 + 1}", body[j : j + 1600])
            for j in range(0, len(body), 1600)
        )
    return store.add(
        db, sid, f"Three-way #{rid} · {run['name']}", "report", "Office Bridge", chunks
    )


def route(db, sid, tail, method, query, payload):
    if not tail:
        if method == "POST":
            return runs.create(db, sid, payload())
        if method == "GET":
            return {"runs": runs.list_runs(db, sid)}
    if tail == ["demo"] and method == "POST":
        return demo(db, sid)
    if tail == ["samples"] and method == "GET":
        return templates()
    if not tail or not tail[0].isdecimal():
        raise store.Missing()
    rid = int(tail[0])
    if len(tail) == 1:
        if method == "GET":
            return runs.detail(db, sid, rid, query)
        if method == "DELETE":
            return runs.delete(db, sid, rid)
    if tail[1:] == ["publish"] and method == "POST":
        return publish(db, sid, rid)
    if method == "GET" and tail[1:] == ["changes"]:
        return download(
            runs.changes_csv(db, sid, rid, query), f"comparison-{rid}.csv", "text/csv"
        )
    if method == "GET" and tail[1:] in (["workbook"], ["bundle"]):
        from . import evidence

        run = runs.full(db, sid, rid)
        if tail[1] == "workbook":
            return download(
                evidence.workbook(run),
                f"three-way-{rid}.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        return download(evidence.bundle(run), f"three-way-{rid}.zip")
    raise store.Missing()
