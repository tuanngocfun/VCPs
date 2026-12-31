"""Keep searchable source text and immutable comparison inputs in one SQLite file."""

import hashlib
import json
import re
import sqlite3
from contextlib import contextmanager

SCHEMA = """
CREATE TABLE IF NOT EXISTS spaces(
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    sample INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS items(
    id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL REFERENCES spaces,
    title TEXT NOT NULL, kind TEXT NOT NULL, author TEXT NOT NULL, digest TEXT NOT NULL,
    created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    total INTEGER NOT NULL, sheets TEXT NOT NULL, warning TEXT NOT NULL,
    UNIQUE(space_id, title, digest)
);
CREATE TABLE IF NOT EXISTS decisions(
    space_id INTEGER NOT NULL REFERENCES spaces,
    file_a INTEGER NOT NULL REFERENCES items ON DELETE CASCADE,
    file_b INTEGER NOT NULL REFERENCES items ON DELETE CASCADE,
    selection TEXT NOT NULL, anchor TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('open','follow_up','checked')),
    comment TEXT NOT NULL,
    PRIMARY KEY(space_id,file_a,file_b,selection,anchor)
);
CREATE TABLE IF NOT EXISTS mappings(
    id INTEGER PRIMARY KEY AUTOINCREMENT, space_id INTEGER NOT NULL REFERENCES spaces,
    name TEXT NOT NULL COLLATE NOCASE, fields TEXT NOT NULL, UNIQUE(space_id,name)
);
CREATE TABLE IF NOT EXISTS sheets(
    item INTEGER NOT NULL REFERENCES items ON DELETE CASCADE,
    idx INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(item,idx)
);
CREATE VIRTUAL TABLE IF NOT EXISTS memory USING fts5(
    item_id UNINDEXED, position UNINDEXED, title, locator, text,
    tokenize='unicode61 remove_diacritics 2'
);
"""
CONNECTIONS = """
CREATE TABLE IF NOT EXISTS connections(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    space_id INTEGER NOT NULL REFERENCES spaces, role TEXT NOT NULL,
    digest TEXT NOT NULL UNIQUE, name TEXT COLLATE NOCASE,
    created TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(space_id,name)
);
"""
FIELDS = "id, space_id, title, kind, author, created, total, sheets, warning"


class Missing(Exception):
    pass


def required(row):
    if row is None:
        raise Missing("Workspace or source not found.")
    return row


@contextmanager
def connect(path):
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("PRAGMA temp_store=MEMORY")
        db.execute("PRAGMA secure_delete=ON")
        with db:
            yield db
    finally:
        db.close()


def fingerprint(data):
    return hashlib.sha256(data).hexdigest()


def metadata(row):
    obj = dict(required(row))
    obj["sheets"] = json.loads(obj["sheets"])
    return obj


def item(db, sid, iid):
    return metadata(
        db.execute(
            f"SELECT {FIELDS} FROM items WHERE space_id=? AND id=?", (sid, iid)
        ).fetchone()
    )


def add(db, sid, title, kind, author, chunks, *, tables=(), warning="", digest=None):
    summary = [
        {"name": t["name"], "headers": t["headers"], "count": len(t["rows"])}
        for t in tables
    ]
    if digest is None:
        digest = fingerprint(
            json.dumps([kind, author, chunks], ensure_ascii=False).encode()
        )
    values = sid, title, kind, author, digest, len(chunks), json.dumps(summary), warning
    result = db.execute(
        """
        INSERT INTO items(space_id,title,kind,author,digest,total,sheets,warning)
        VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(space_id,title,digest) DO NOTHING
    """,
        values,
    )
    if not result.rowcount:
        iid = db.execute(
            "SELECT id FROM items WHERE space_id=? AND title=? AND digest=?",
            (sid, title, digest),
        ).fetchone()[0]
        return {"item": item(db, sid, iid), "existing": True}
    iid = result.lastrowid
    db.executemany(
        "INSERT INTO memory VALUES(?,?,?,?,?)",
        ((iid, i, title, loc, txt) for i, (loc, txt) in enumerate(chunks)),
    )
    db.executemany(
        "INSERT INTO sheets VALUES(?,?,?)",
        ((iid, i, json.dumps(t, ensure_ascii=False)) for i, t in enumerate(tables)),
    )
    return {"item": item(db, sid, iid), "existing": False}


def items(db, sid):
    return [
        metadata(r)
        for r in db.execute(
            f"SELECT {FIELDS} FROM items WHERE space_id=? ORDER BY id DESC", (sid,)
        )
    ]


def read(db, sid, iid, offset, limit):
    obj = item(db, sid, iid)
    chunks = db.execute(
        """SELECT locator, text FROM memory WHERE item_id=?
        ORDER BY position LIMIT ? OFFSET ?""",
        (iid, limit, offset),
    )
    return {"item": obj, "total": obj["total"], "chunks": [dict(r) for r in chunks]}


def delete(db, sid, iid):
    item(db, sid, iid)
    db.execute("DELETE FROM memory WHERE item_id=?", (iid,))
    db.execute("DELETE FROM items WHERE space_id=? AND id=?", (sid, iid))
    db.execute("INSERT INTO memory(memory) VALUES('optimize')")


def search(db, sid, query):
    words = re.findall(r"[^\W_]+", query)
    if not 1 <= len(words) <= 16:
        raise ValueError("Search using 1 to 16 words or numbers.")
    match = " AND ".join(f'"{word}"*' for word in words)
    return [
        dict(r)
        for r in db.execute(
            """
        SELECT i.id,i.kind,i.title,i.author,m.locator,m.text,m.position
        FROM memory m JOIN items i ON i.id=m.item_id
        WHERE memory MATCH ? AND i.space_id=?
        ORDER BY bm25(memory,0,0,1,2,5), i.id DESC, m.position LIMIT 30""",
            (match, sid),
        )
    ]


def get_table(db, sid, params):
    if not isinstance(params, dict) or not all(
        type(params.get(k)) is int and 0 <= params[k] < 2**63
        for k in ("id", "sheet", "key", "value")
    ):
        raise ValueError("Select a file, sheet and two columns on each side.")
    source = item(db, sid, params["id"])
    raw = required(
        db.execute(
            "SELECT data FROM sheets WHERE item=? AND idx=?",
            (params["id"], params["sheet"]),
        ).fetchone()
    )
    return dict(
        json.loads(raw[0]),
        key=params["key"],
        sheet=params["sheet"],
        value=params["value"],
        title=source["title"],
        id=source["id"],
    )


def report(db, sid, left, right, mode, rows):
    def describe(t):
        return (
            f"{t['title']} (#{t['id']}, {t['name']}), "
            f"{t['headers'][t['key']]} → {t['headers'][t['value']]}"
        )

    def entries(group):
        return ", ".join(f"row {v['row']} = {v['value']!r}" for v in group) or "absent"

    review = [r for r in rows if r["status"] != "match"]
    totals = {
        state: sum(r["review_state"] == state for r in review)
        for state in ("open", "follow_up", "checked")
    }
    chunks = [
        (
            "Summary",
            (
                f"{len(review)} of {len(rows)} groups flagged ({mode}).\n"
                f"Open {totals['open']} · Follow up {totals['follow_up']} · "
                f"Checked {totals['checked']}. Review only. No payment approval.\n"
                f"A · {describe(left)}\nB · {describe(right)}"
            ),
        )
    ]
    for i, r in enumerate(review, 1):
        detail = (
            f"{r['key'] or '(blank)'} · {r['status']} · {r['reason']}\n"
            f"A · {entries(r['left'])}\nB · {entries(r['right'])}\n"
            f"Review · {r['review_state'].replace('_', ' ').capitalize()}"
            + (f" · {r['review_comment']}" if r["review_comment"] else "")
        )
        chunks.extend(
            (f"Exception {i} · Part {j // 1600 + 1}", detail[j : j + 1600])
            for j in range(0, len(detail), 1600)
        )
    title = f"{left['title'][:60]} vs {right['title'][:60]}"
    return add(db, sid, title, "report", "Office Bridge", chunks)


def init(path, demo=True):
    from .runs import SCHEMA as run_schema

    with connect(path) as db:
        db.executescript(SCHEMA + "\n" + run_schema)
        db.execute("BEGIN IMMEDIATE")
        cols = {row["name"] for row in db.execute("PRAGMA table_info(connections)")}
        if cols and "id" not in cols:
            # Upgrade shared role grants atomically. Keep their original token files.
            db.execute("ALTER TABLE connections RENAME TO legacy_connections")
            db.execute(CONNECTIONS)
            db.execute(
                "INSERT INTO connections(space_id,role,digest,created) "
                "SELECT space_id,role,digest,NULL FROM legacy_connections"
            )
            db.execute("DROP TABLE legacy_connections")
        else:
            db.execute(CONNECTIONS)
        if db.execute("SELECT count(*) FROM spaces").fetchone()[0]:
            return
        if demo:
            from .demo import seed

            sid = db.execute(
                "INSERT INTO spaces(name,sample) VALUES('Sample studio',1)"
            ).lastrowid
            seed(db, sid)
        db.execute("INSERT INTO spaces(name) VALUES('My workspace')")
