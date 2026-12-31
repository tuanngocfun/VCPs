"""Single-owner loopback service. A capability file grants MCP one workspace."""

import base64
import hashlib
import json
import os
import re
import secrets
import sqlite3
import subprocess
import sys
from pathlib import Path
from threading import BoundedSemaphore

from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, Response
from starlette.routing import Route

from . import connections, handoff, run_api, store, workflow
from .compare import compare, csv_export
from .extract import MAX_BYTES, SUPPORTED, extract

ROOT = Path(__file__).resolve().parents[1]
PARSERS = BoundedSemaphore(2)


def field(obj, name, limit=160):
    value = obj.get(name)
    if (
        not isinstance(value, str)
        or not 1 <= len(value.strip()) <= limit
        or "\0" in value
    ):
        raise ValueError(f"Enter {name} (1–{limit} characters).")
    value.encode("utf-8")
    if name != "text" and any(ord(c) < 32 for c in value):
        raise ValueError(f"Enter {name} on one line.")
    return value.strip()


def parse_file(title, data):
    with PARSERS:
        try:
            result = subprocess.run(
                [sys.executable, "-B", "-m", "bridge.worker", title],
                check=False,
                input=data,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                cwd=ROOT,
                env={"PYTHONUTF8": "1", "TMPDIR": str(ROOT / ".tmp")},
                timeout=20,
            )
        except subprocess.TimeoutExpired:
            raise ValueError(
                "Reading this file took too long. Split it into smaller files."
            ) from None
    if result.returncode:
        raise ValueError("The parser could not finish within its resource limits.")
    parsed = json.loads(result.stdout)
    if "error" in parsed:
        raise ValueError(parsed["error"])
    return parsed


def secret_file(path):
    if not path.exists():
        with path.open("x", encoding="ascii") as out:
            path.chmod(0o600)
            out.write(secrets.token_urlsafe(32) + "\n")
    token = path.read_text(encoding="ascii").strip()
    if len(token) < 32:
        raise ValueError("The token file is incomplete.")
    return token


def header_token(req):
    raw = req.headers.get("authorization", "")
    return raw[7:].encode() if raw.startswith("Bearer ") else b""


def dispatch(req, raw):
    state = req.app.state
    path = req.path_params["endpoint"]
    method = req.method
    token = header_token(req)
    owner = secrets.compare_digest(token, state.owner)
    with store.connect(state.db) as db:
        scope = None
        if not owner:
            scope = db.execute(
                "SELECT space_id,role FROM connections WHERE digest=?",
                (store.fingerprint(token),),
            ).fetchone()
            if not scope:
                return JSONResponse(
                    {"error": "Unlock Office Bridge with a valid token."}, 401
                )
        if method == "GET" and path == "state":
            rows = db.execute(
                "SELECT * FROM spaces WHERE ? IS NULL OR id=? ORDER BY id",
                (None, None) if owner else (scope[0], scope[0]),
            )
            return {
                "spaces": [dict(r) for r in rows],
                "supported": SUPPORTED,
                "owner": owner,
            }

        def payload():
            obj = json.loads(raw)
            if not isinstance(obj, dict):
                raise ValueError("Expected a JSON object.")
            return obj

        if owner and path == "spaces" and method == "POST":
            name = field(payload(), "name", 60)
            try:
                sid = db.execute(
                    "INSERT INTO spaces(name) VALUES(?)", (name,)
                ).lastrowid
            except sqlite3.IntegrityError:
                raise ValueError("That workspace name is taken.") from None
            return {"id": sid, "name": name}

        parts = path.split("/")
        if len(parts) < 3 or parts[0] != "spaces" or not parts[1].isdecimal():
            raise store.Missing()
        sid = int(parts[1])
        action = "/".join(parts[2:])
        if not owner and (
            sid != scope[0]
            or not (
                method == "GET"
                or (
                    method == "POST"
                    and (
                        action in ("compare", "three-way-preview")
                        or (action == "notes" and scope[1] == "notes")
                    )
                )
            )
        ):
            return JSONResponse(
                {"error": "This connection does not have that permission."}, 403
            )
        store.required(db.execute("SELECT 1 FROM spaces WHERE id=?", (sid,)).fetchone())
        if action == "three-way-preview" and method == "POST":
            return run_api.preview(db, sid, payload())
        if parts[2] == "runs":
            if not owner:
                return JSONResponse(
                    {"error": "Saved runs are private to the owner."}, 403
                )
            return run_api.route(db, sid, parts[3:], method, req.query_params, payload)
        if action in {"mappings", "resolve-mapping", "decisions"} and not owner:
            return JSONResponse({"error": "Workspace owner access required."}, 403)
        if action == "mappings":
            if method == "GET":
                return {"mappings": workflow.mappings(db, sid)}
            if method == "DELETE":
                return workflow.remove_mapping(db, sid, payload().get("id"))
        if method == "GET" and action == "items":
            return {"items": store.items(db, sid)}
        if method == "GET" and action == "search":
            return {"hits": store.search(db, sid, field(req.query_params, "q", 256))}
        if parts[2] == "connections" or (
            len(parts) == 5 and parts[2] == "items" and parts[4] == "markdown"
        ):
            if not owner:
                return JSONResponse({"error": "Owner access required."}, 403)
            if action == "connections":
                if method == "GET":
                    return connections.listing(db, sid)
                if method == "DELETE":
                    return connections.revoke(db, state.home, sid, payload())
                if method == "POST":
                    obj = payload()
                    return connections.issue(
                        db,
                        state.home,
                        sid,
                        state.port,
                        field(obj, "role"),
                        field(obj, "name", 48) if "name" in obj else None,
                    )
            if method == "GET" and len(parts) == 4 and parts[3].isdecimal():
                return connections.config(
                    db, state.home, sid, state.port, int(parts[3])
                )
            if method == "GET" and parts[2] == "items" and parts[3].isdecimal():
                iid = int(parts[3])
                return Response(
                    handoff.markdown(db, sid, iid),
                    media_type="text/markdown",
                    headers={
                        "Content-Disposition": f"attachment; filename=handoff-{iid}.md"
                    },
                )
            raise store.Missing()
        if len(parts) == 4 and parts[2] == "items" and parts[3].isdecimal():
            iid = int(parts[3])
            if method == "GET":
                offset, limit = (
                    int(req.query_params.get("offset", 0)),
                    int(req.query_params.get("limit", 20)),
                )
                if not 1 <= limit <= 20 or offset < 0:
                    raise ValueError("Use a positive page size up to 20.")
                return store.read(db, sid, iid, offset, limit)
            if method == "DELETE":
                store.delete(db, sid, iid)
                return {"deleted": True}
        if method != "POST":
            raise store.Missing()
        if action == "files":
            title = field(req.query_params, "name")
            if "/" in title or "\\" in title:
                raise ValueError("Upload a filename without directories.")
            parsed = parse_file(title, raw)
            return store.add(
                db,
                sid,
                title,
                Path(title).suffix.lower()[1:],
                "You",
                **parsed,
                digest=store.fingerprint(raw),
            )
        obj = payload()
        if action == "notes":
            author = field(obj, "author", 64)
            return store.add(
                db,
                sid,
                field(obj, "title"),
                "note",
                author if owner else "Agent · " + author,
                extract("note.txt", field(obj, "text", 20000).encode()),
            )
        if action in (
            "compare",
            "csv",
            "report",
            "decisions",
            "mappings",
            "resolve-mapping",
        ):
            left, right = [
                store.get_table(db, sid, obj.get(k)) for k in ("left", "right")
            ]
            if (left["id"], obj["left"]["sheet"]) == (
                right["id"],
                obj["right"]["sheet"],
            ):
                raise ValueError("Select two different sources or sheets.")
            if action == "resolve-mapping":
                return workflow.resolve_mapping(db, sid, obj.get("id"), left, right)
            mode = field(obj, "mode")
            rows = compare(left, right, mode)
            if action == "mappings":
                return workflow.save_mapping(
                    db, sid, field(obj, "name", 60), left, right, mode
                )
            if owner:
                scope = workflow.comparison_key(left, right, mode)
                if action == "decisions":
                    return workflow.record_review(db, sid, scope, rows, obj)
                workflow.attach_reviews(db, sid, scope, rows)
            if action == "csv":
                if obj.get("review", True):
                    rows = [r for r in rows if r["status"] != "match"]
                return Response(
                    csv_export(rows),
                    media_type="text/csv",
                    headers={"Content-Disposition": "attachment; filename=review.csv"},
                )
            if action == "report":
                return store.report(db, sid, left, right, mode, rows)
            if not owner or "limit" in obj or "offset" in obj:
                offset, limit = obj.get("offset", 0), obj.get("limit", 20)
                if (
                    type(offset) is not int
                    or type(limit) is not int
                    or offset < 0
                    or not 1 <= limit <= 20
                ):
                    raise ValueError("Use a nonnegative offset and a limit of 1–20.")
                review = [r for r in rows if r["status"] != "match"]
                filtered = review if obj.get("review", True) else rows
                return {
                    "rows": filtered[offset : offset + limit],
                    "total": len(filtered),
                    "review_count": len(review),
                    "offset": offset,
                }
            return {"rows": rows}
        raise store.Missing()


async def api(req: Request):
    if not header_token(req):
        return JSONResponse({"error": "Unlock Office Bridge first."}, 401)
    limit = MAX_BYTES if req.url.path.endswith("/files") else 128 * 1024
    body = bytearray()
    async for chunk in req.stream():
        if len(body) + len(chunk) > limit:
            return JSONResponse(
                {"error": "Upload limit is 12 MiB per file or 128 KiB for JSON."}, 413
            )
        body.extend(chunk)
    try:
        result = await run_in_threadpool(dispatch, req, bytes(body))
        return result if isinstance(result, Response) else JSONResponse(result)
    except store.Missing:
        return JSONResponse({"error": "Workspace or source not found."}, 404)
    except (json.JSONDecodeError, UnicodeError, OverflowError, RecursionError):
        return JSONResponse({"error": "Invalid request data."}, 400)
    except ValueError as exc:
        return JSONResponse({"error": str(exc)}, 400)
    except sqlite3.OperationalError:
        return JSONResponse(
            {"error": "Database unavailable. Check disk space or retry."}, 503
        )


async def page(req):
    if req.url.path == "/opportunity":
        return FileResponse(ROOT / "opportunity.html")
    return FileResponse(ROOT / "bridge" / "web" / (req.url.path[1:] or "index.html"))


def create_app(home, port=8765, demo=True):
    home = Path(home).expanduser().resolve()
    home.mkdir(mode=0o700, parents=True, exist_ok=True)
    if home.stat().st_uid != os.getuid() or home.stat().st_mode & 0o077:
        raise ValueError(
            "Use a private BRIDGE_HOME directory owned by you with permissions 700."
        )
    app = Starlette(
        routes=[
            Route("/api/{endpoint:path}", api, methods=["GET", "POST", "DELETE"]),
            *(
                Route(path, page)
                for path in (
                    "/",
                    "/opportunity",
                    "/app.css",
                    "/app.js",
                    "/purchasing.js",
                    "/purchasing.css",
                    "/logo.svg",
                    "/font.woff2",
                )
            ),
        ]
    )
    app.state.home = home
    app.state.owner = secret_file(home / "token").encode()
    app.state.port = port
    app.state.db = home / "bridge.sqlite3"
    store.init(app.state.db, demo)

    memo = (ROOT / "opportunity.html").read_bytes()

    def source_hash(tag):
        content = re.search(rb"<" + tag + rb">(.*?)</" + tag + rb">", memo, re.DOTALL)[
            1
        ]
        return (
            "'sha256-"
            + base64.b64encode(hashlib.sha256(content).digest()).decode()
            + "'"
        )

    memo_policy = (
        "; style-src "
        + source_hash(b"style")
        + "; script-src "
        + source_hash(b"script")
    )

    async def restrict(req, call_next):
        host = req.headers.get("host", "")
        if (
            host.split(":")[0] not in ("127.0.0.1", "localhost")
            or req.headers.get("origin", "http://" + host) != "http://" + host
        ):
            return JSONResponse({"error": "Use a local connection."}, 403)
        response = await call_next(req)
        response.headers.update(
            {
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer",
                "Content-Security-Policy": "default-src 'self'; base-uri 'none'; object-src 'none'; "
                "frame-ancestors 'none'; form-action 'self'",
            }
        )
        if req.url.path == "/opportunity":
            response.headers["Content-Security-Policy"] += memo_policy
        return response

    app.add_middleware(BaseHTTPMiddleware, dispatch=restrict)
    return app
