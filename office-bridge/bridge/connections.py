"""Local MCP client grants with an owner-managed lifecycle."""

import secrets
import sqlite3
from pathlib import Path

from . import store

ROOT = Path(__file__).resolve().parents[1]


def _path(home, row):
    if row["name"] is None:
        # Old clients have a role-based filename in their installed MCP config.
        return home / f"space-{row['space_id']}-{row['role']}.token"
    return home / f"space-{row['space_id']}-grant-{row['id']}.token"


def _lookup(db, sid, grant_id):
    if type(grant_id) is not int or not 0 < grant_id < 2**63:
        raise ValueError("Choose a connection in this workspace.")
    return store.required(
        db.execute(
            "SELECT * FROM connections WHERE space_id=? AND id=?", (sid, grant_id)
        ).fetchone()
    )


def listing(db, sid):
    rows = db.execute(
        "SELECT id,name,role,created FROM connections WHERE space_id=? ORDER BY id DESC",
        (sid,),
    )
    return {"connections": [dict(row) for row in rows]}


def config(db, home, sid, port, grant_id):
    row = _lookup(db, sid, grant_id)
    path = _path(home, row)
    if not path.is_file():
        raise ValueError(
            "The private file is missing. Revoke and reconnect this client."
        )
    args = [
        str(ROOT / "bridge" / "mcp_server.py"),
        "--token-file",
        str(path),
        "--space-id",
        str(sid),
    ]
    if row["role"] == "notes":
        args.append("--allow-notes")
    server_name = f"office-bridge-{sid}"
    if row["name"] is not None:
        server_name += f"-{grant_id}"
    return {
        "mcpServers": {
            server_name: {
                "command": str(ROOT / ".venv/bin/python"),
                "args": args,
                "env": {"BRIDGE_PORT": str(port)},
            }
        }
    }


def _legacy(db, sid, role):
    return db.execute(
        "SELECT * FROM connections WHERE space_id=? AND role=? AND name IS NULL",
        (sid, role),
    ).fetchone()


def issue(db, home, sid, port, role, name):
    if role not in ("read", "notes"):
        raise ValueError("Select read or notes access.")
    db.execute("BEGIN IMMEDIATE")
    if name is None:
        existing = _legacy(db, sid, role)
        if existing:
            return config(db, home, sid, port, existing["id"])
    token = secrets.token_urlsafe(32)
    try:
        grant_id = db.execute(
            "INSERT INTO connections(space_id,role,digest,name) VALUES(?,?,?,?)",
            (sid, role, store.fingerprint(token.encode()), name),
        ).lastrowid
    except sqlite3.IntegrityError:
        raise ValueError(
            "Use a unique name or show the existing configuration."
        ) from None

    path = _path(home, _lookup(db, sid, grant_id))
    try:
        with path.open("x", encoding="ascii") as out:
            path.chmod(0o600)
            out.write(token + "\n")
    except OSError:
        raise ValueError(
            "Could not create the private file. Check your storage."
        ) from None
    return config(db, home, sid, port, grant_id)


def revoke(db, home, sid, obj):
    db.execute("BEGIN IMMEDIATE")
    if "id" in obj:
        row = _lookup(db, sid, obj["id"])
    elif obj.get("role") in ("read", "notes"):
        # Role-based revocation only applies to non-named, older configurations.
        row = _legacy(db, sid, obj["role"])
        if not row:
            return {"revoked": False}
    else:
        raise ValueError("Choose a connection to revoke.")
    db.execute("DELETE FROM connections WHERE space_id=? AND id=?", (sid, row["id"]))
    try:
        _path(home, row).unlink(missing_ok=True)
    except OSError:
        # Commit revocation even if the filesystem cannot remove the obsolete file.
        return {
            "revoked": True,
            "warning": "Access revoked. Private file cleanup failed.",
        }
    return {"revoked": True}
