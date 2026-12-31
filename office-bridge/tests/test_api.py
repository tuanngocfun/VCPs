"""Exercise the public ASGI routes, file worker and SQLite storage together."""

import asyncio
import csv
import io
import tempfile
import unittest
from collections import Counter
from pathlib import Path

import httpx
from openpyxl import Workbook

from bridge.app import ROOT, create_app
from bridge.extract import MAX_BYTES


class TestAPI(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        temporary = ROOT / ".tmp"
        temporary.mkdir(mode=0o700, exist_ok=True)
        self.home = Path(self.enterContext(tempfile.TemporaryDirectory(dir=temporary)))
        self.client = await self.start(self.home)
        self.owner = (self.home / "token").read_text().strip()
        state = await self.api("GET", "state")
        self.demo = next(s["id"] for s in state["spaces"] if s["sample"])
        self.personal = next(s["id"] for s in state["spaces"] if not s["sample"])

    async def start(self, home, demo=True):
        app = await asyncio.to_thread(create_app, home, demo=demo)
        transport = httpx.ASGITransport(app=app)
        return await self.enterAsyncContext(
            httpx.AsyncClient(
                base_url="http://127.0.0.1:8765/api/",
                transport=transport,
                trust_env=False,
            )
        )

    async def api(self, method, path, status=200, *, token=None, **options):
        headers = options.pop("headers", {})
        if token is None:
            token = self.owner
        if token:
            headers["Authorization"] = "Bearer " + token
        response = await self.client.request(method, path, headers=headers, **options)
        self.assertEqual(response.status_code, status, f"{method} {path}")
        if status >= 400:
            self.assertTrue(response.json()["error"])
        if response.headers["content-type"].startswith("text/csv"):
            return response
        return response.json()

    async def upload(self, name, data, status=200):
        return await self.api(
            "POST",
            f"spaces/{self.personal}/files",
            status,
            params={"name": name},
            content=data,
        )

    async def demo_selection(self):
        res = await self.api("GET", f"spaces/{self.demo}/items")
        items = {item["title"]: item["id"] for item in res["items"]}
        return {
            "left": {
                "id": items["Vendor invoices.csv"],
                "sheet": 0,
                "key": 0,
                "value": 2,
            },
            "right": {
                "id": items["Ledger export.csv"],
                "sheet": 0,
                "key": 0,
                "value": 1,
            },
            "mode": "money",
        }

    async def test_local_owner_and_new_install(self):
        page = await self.client.get("http://127.0.0.1:8765/")
        self.assertEqual(page.status_code, 200)
        self.assertIn("Office Bridge", page.text)
        self.assertFalse(self.owner in page.text)
        await self.api("GET", "state", 401, token="")
        await self.api("GET", "state", 403, headers={"Origin": "https://example.org"})
        await self.api("GET", "state", 403, headers={"Host": "example.org"})
        response = await self.client.get(
            "state",
            headers={
                "Origin": "http://127.0.0.1:8765",
                "Authorization": "Bearer " + self.owner,
            },
        )
        self.assertTrue(response.json()["owner"])
        self.assertIn(".xlsx", response.json()["supported"])
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertEqual((self.home / "token").stat().st_mode & 0o777, 0o600)

        clean = self.home / "clean"
        self.client = await self.start(clean, demo=False)
        self.owner = (clean / "token").read_text().strip()
        spaces = (await self.api("GET", "state"))["spaces"]
        self.assertEqual(len(spaces), 1)
        self.assertFalse(spaces[0]["sample"])
        self.client = await self.start(clean, demo=True)
        self.assertEqual((await self.api("GET", "state"))["spaces"], spaces)

    async def test_month_end_comparison_csv_and_searchable_report(self):
        root = f"spaces/{self.demo}"
        selection = await self.demo_selection()
        rows = (await self.api("POST", root + "/compare", json=selection))["rows"]
        self.assertEqual(
            Counter(row["status"] for row in rows),
            {
                "match": 19,
                "mismatch": 2,
                "duplicate": 1,
                "left_only": 1,
                "right_only": 1,
            },
        )
        groups = {r["key"]: r for r in rows}
        self.assertEqual(groups["INV-1042"]["delta"], "-360.00")
        self.assertEqual(groups["INV-1042"]["left"], [{"row": 2, "value": "1840.00"}])
        self.assertEqual([v["row"] for v in groups["INV-1044"]["right"]], [3, 4])

        for review, expected in [(True, 7), (False, 26)]:
            params = selection if review else selection | {"review": False}
            response = await self.api("POST", root + "/csv", json=params)
            self.assertIn("attachment", response.headers["content-disposition"])
            exported = list(
                csv.DictReader(io.StringIO(response.content.decode("utf-8-sig")))
            )
            self.assertEqual(len(exported), expected)
            self.assertEqual(any(r["status"] == "match" for r in exported), not review)
            duplicates = [r for r in exported if r["key"] == "INV-1044"]
            self.assertEqual(len(duplicates), 3)
            self.assertFalse(any(r["left_row"] and r["right_row"] for r in duplicates))

        report = await self.api("POST", root + "/report", json=selection)
        self.assertFalse(report["existing"])
        self.assertEqual(report["item"]["kind"], "report")
        self.assertTrue(
            (await self.api("POST", root + "/report", json=selection))["existing"]
        )
        report_id = report["item"]["id"]
        detail = await self.api("GET", f"{root}/items/{report_id}")
        self.assertEqual(detail["total"], 6)
        summary = detail["chunks"][0]["text"]
        for text in ("5 of 24", "Vendor invoices.csv", "Ledger export.csv"):
            self.assertIn(text, summary)
        hits = (await self.api("GET", root + "/search", params={"q": "INV-1044"}))[
            "hits"
        ]
        self.assertTrue(
            any(hit["id"] == report_id and "duplicate" in hit["text"] for hit in hits)
        )

    async def test_file_worker_versions_pagination_and_delete(self):
        root = f"spaces/{self.personal}"
        data = "Release\n\nCafé invoices\n\nDone".encode()
        result = await self.upload("notes.md", data)
        item = result["item"]
        self.assertEqual(item["total"], 3)
        copy = await self.upload("notes.md", data)
        self.assertTrue(copy["existing"])
        self.assertEqual(copy["item"]["id"], item["id"])
        revised = await self.upload("notes.md", b"Revised document")
        self.assertFalse(revised["existing"])
        self.assertNotEqual(revised["item"]["id"], item["id"])

        self.client = await self.start(self.home)
        path = f"{root}/items/{item['id']}"
        page = await self.api("GET", path, params={"offset": 1, "limit": 1})
        self.assertEqual(
            page["chunks"], [{"locator": "Line 3", "text": "Café invoices"}]
        )
        self.assertEqual(page["total"], 3)
        self.assertEqual(
            (await self.api("GET", path, params={"offset": 3}))["chunks"], []
        )
        for query in ({"offset": -1}, {"limit": 0}, {"limit": 21}):
            await self.api("GET", path, 400, params=query)
        query = {"q": "cafe invo"}
        hits = (await self.api("GET", root + "/search", params=query))["hits"]
        self.assertEqual([(h["id"], h["position"]) for h in hits], [(item["id"], 1)])
        await self.api("DELETE", path)
        await self.api("GET", path, 404)
        self.assertFalse(
            (await self.api("GET", root + "/search", params=query))["hits"]
        )
        self.assertEqual(
            (await self.api("GET", root + "/items"))["items"], [revised["item"]]
        )

    async def test_multiple_worksheets_with_different_column_orders(self):
        workbook = Workbook()
        workbook.active.title = "Before"
        workbook.active.append(["Ticket", "State"])
        workbook.active.append(["007", "Open"])
        after = workbook.create_sheet("After")
        after.append(["State", "Ticket"])
        after.append(["Closed", "007"])
        buf = io.BytesIO()
        workbook.save(buf)
        item = (await self.upload("progress.xlsx", buf.getvalue()))["item"]
        self.assertEqual([s["name"] for s in item["sheets"]], ["Before", "After"])
        params = {
            "left": {"id": item["id"], "sheet": 0, "key": 0, "value": 1},
            "right": {"id": item["id"], "sheet": 1, "key": 1, "value": 0},
            "mode": "text",
        }
        root = f"spaces/{self.personal}"
        comparison = await self.api("POST", root + "/compare", json=params)
        (row,) = comparison["rows"]
        self.assertEqual((row["key"], row["status"]), ("007", "mismatch"))
        self.assertEqual(row["right"], [{"row": 2, "value": "Closed"}])
        await self.api("DELETE", f"{root}/items/{item['id']}")
        await self.api("POST", root + "/compare", 404, json=params)

    async def test_searchable_file_with_unusable_headers(self):
        result = await self.upload("customers.csv", b"Name,Name\nAlicia,Marie")
        item = result["item"]
        self.assertIn("duplicate", item["warning"])
        self.assertEqual(item["sheets"], [])
        hits = await self.api(
            "GET", f"spaces/{self.personal}/search", params={"q": "Alicia"}
        )
        self.assertEqual(hits["hits"][0]["locator"], "Row 2")

    async def test_workspace_isolation(self):
        new = await self.api("POST", "spaces", json={"name": "  Planning  "})
        self.assertEqual(new["name"], "Planning")
        await self.api("POST", "spaces", 400, json={"name": "planning"})
        root = f"spaces/{new['id']}"
        note = {"title": "Plan", "text": "Roadmap", "author": "Owner"}
        await self.api("POST", root + "/notes", json=note)
        self.assertFalse(
            (await self.api("GET", f"spaces/{self.personal}/items"))["items"]
        )
        self.assertFalse(
            (await self.api("GET", root + "/search", params={"q": "Linden"}))["hits"]
        )
        demo = await self.demo_selection()
        foreign = demo["left"]["id"]
        for method in ("GET", "DELETE"):
            await self.api(method, f"{root}/items/{foreign}", 404)
        for action in ("compare", "report", "csv"):
            await self.api("POST", f"{root}/{action}", 404, json=demo)
        await self.api("GET", f"spaces/{self.demo}/items/{foreign}")

    async def issue(self, role):
        config = await self.api(
            "POST", f"spaces/{self.personal}/connections", json={"role": role}
        )
        (server,) = config["mcpServers"].values()
        args = server["args"]
        self.assertEqual(args[args.index("--space-id") + 1], str(self.personal))
        self.assertEqual("--allow-notes" in args, role == "notes")
        self.assertEqual(server["env"]["BRIDGE_PORT"], "8765")
        path = Path(args[args.index("--token-file") + 1])
        self.assertEqual(path.parent, self.home)
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        token = path.read_text().strip()
        self.assertFalse(token in str(server))
        return path, token

    async def test_scoped_connections_shared_notes_and_revocation(self):
        root = f"spaces/{self.personal}"
        path, reader = await self.issue("read")
        _, writer = await self.issue("notes")
        self.client = await self.start(self.home)
        note = {
            "title": "Handoff",
            "author": "Assistant",
            "text": "Reviewed invoice series",
        }
        await self.api("POST", root + "/notes", 403, token=reader, json=note)
        saved = await self.api("POST", root + "/notes", token=writer, json=note)
        item = saved["item"]
        self.assertEqual(item["author"], "Agent · Assistant")
        for token in (reader, writer):
            state = await self.api("GET", "state", token=token)
            self.assertFalse(state["owner"])
            self.assertEqual(
                [space["id"] for space in state["spaces"]], [self.personal]
            )
            await self.api("GET", f"spaces/{self.demo}/items", 403, token=token)
            await self.api("GET", f"{root}/items/{item['id']}", token=token)
            hits = await self.api(
                "GET", root + "/search", token=token, params={"q": "series"}
            )
            self.assertEqual(hits["hits"][0]["id"], item["id"])
            await self.api("DELETE", f"{root}/items/{item['id']}", 403, token=token)
            for action in ("files", "connections", "report"):
                await self.api("POST", root + "/" + action, 403, token=token, json={})
        await self.api("DELETE", root + "/connections", json={"role": "read"})
        self.assertFalse(path.exists())
        await self.api("GET", "state", 401, token=reader)
        await self.api("GET", "state", token=writer)
        _, replacement = await self.issue("read")
        await self.api("GET", "state", 401, token=reader)
        await self.api("GET", "state", token=replacement)

    async def test_concurrent_note_retries_preserve_authorship(self):
        _, token = await self.issue("notes")
        path = f"spaces/{self.personal}"
        note = {"title": "Invoice exception", "text": "Follow-up scheduled"}
        replies = await asyncio.gather(
            *(
                self.api(
                    "POST", path + "/notes", token=token, json=note | {"author": author}
                )
                for author in ("Analyst", "Auditor", "Analyst", "Auditor")
            )
        )
        self.assertEqual(sum(reply["existing"] for reply in replies), 2)
        hits = (await self.api("GET", path + "/search", params={"q": "scheduled"}))[
            "hits"
        ]
        self.assertEqual(
            sorted(hit["author"] for hit in hits),
            ["Agent · Analyst", "Agent · Auditor"],
        )

    async def test_invalid_input_is_rejected_before_persistence(self):
        root = f"spaces/{self.personal}"
        for filename, data in (
            ("empty.md", b""),
            ("unreadable.docx", b"bad"),
            ("unsupported.bin", b"xyz"),
            ("dir/file.csv", b"a"),
        ):
            await self.upload(filename, data, 400)
        await self.upload("too-large.txt", b"x" * (MAX_BYTES + 1), 413)
        await self.api("POST", root + "/notes", 413, content=b"x" * (128 * 1024 + 1))
        for body in (b"{", b"[]", b"{}"):
            await self.api("POST", root + "/notes", 400, content=body)
        await self.api("GET", root + "/search", 400, params={"q": " "})
        await self.api("POST", root + "/connections", 400, json={"role": "unknown"})
        self.assertEqual((await self.api("GET", root + "/items"))["items"], [])
        params = await self.demo_selection()
        for invalid in (
            {"left": params["right"]},
            {"mode": "unknown"},
            {"left": params["left"] | {"key": False}},
            {"right": None},
        ):
            await self.api(
                "POST", f"spaces/{self.demo}/compare", 400, json=params | invalid
            )

    async def test_named_grants_revoke_one_of_two_readers(self):
        endpoint = f"spaces/{self.personal}/connections"

        async def issue(name, space=self.personal):
            config = await self.api(
                "POST",
                f"spaces/{space}/connections",
                json={"name": name, "role": "read"},
            )
            (server,) = config["mcpServers"].values()
            args = server["args"]
            path = Path(args[args.index("--token-file") + 1])
            self.assertEqual(path.parent, self.home)
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            return path, path.read_text().strip(), config

        first, t1, conf = await issue("Close desk")
        second, t2, _ = await issue("Store reviewer")
        self.assertNotEqual(t1, t2)
        self.assertNotEqual(first, second)
        await self.api(
            "POST", endpoint, 400, json={"name": "close DESK", "role": "notes"}
        )
        await self.api("POST", endpoint, 400, json={"name": " ", "role": "read"})
        self.client = await self.start(self.home)
        listing = (await self.api("GET", endpoint))["connections"]
        self.assertEqual(
            [row["name"] for row in listing], ["Store reviewer", "Close desk"]
        )
        for row in listing:
            self.assertEqual(set(row), {"id", "name", "role", "created"})
            self.assertTrue(row["created"])
        cid = listing[1]["id"]
        self.assertEqual(await self.api("GET", f"{endpoint}/{cid}"), conf)
        for token in (t1, t2):
            await self.api("GET", f"spaces/{self.personal}/items", token=token)
            await self.api("GET", endpoint, 403, token=token)
            await self.api("GET", f"{endpoint}/{cid}", 403, token=token)
            await self.api("DELETE", endpoint, 403, token=token, json={"id": cid})
        await self.api(
            "DELETE", f"spaces/{self.demo}/connections", 404, json={"id": cid}
        )
        await self.api("DELETE", endpoint, json={"id": cid})
        self.assertFalse(first.exists())
        self.assertTrue(second.exists())
        await self.api("GET", "state", 401, token=t1)
        await self.api("GET", "state", token=t2)
        await self.api("GET", f"{endpoint}/{cid}", 404)
        other, _, _ = await issue("Close desk")
        self.assertNotEqual(first, other)
        self.assertFalse(first.exists())
        await self.api("GET", "state", 401, token=t1)
        await self.api("GET", "state", token=t2)

    async def test_previous_shared_grants_survive_upgrade_and_can_be_retired(self):
        from bridge import store

        legacy = self.home / "previous"
        legacy.mkdir(mode=0o700)
        path = legacy / "space-1-read.token"
        value = "synthetic" * 5
        path.write_text(value)
        with store.connect(legacy / "bridge.sqlite3") as db:
            db.executescript("""
                CREATE TABLE spaces(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, sample INTEGER DEFAULT 0);
                INSERT INTO spaces(name) VALUES('Legacy workspace');
                CREATE TABLE connections(
                    space_id INTEGER NOT NULL REFERENCES spaces, role TEXT NOT NULL,
                    digest TEXT NOT NULL UNIQUE, PRIMARY KEY(space_id,role)
                );
            """)
            db.execute(
                "INSERT INTO connections VALUES(1,'read',?)",
                (store.fingerprint(value.encode()),),
            )
        self.client = await self.start(legacy)
        self.owner = (legacy / "token").read_text().strip()
        await self.api("GET", "spaces/1/items", token=value)
        endpoint = "spaces/1/connections"
        (old,) = (await self.api("GET", endpoint))["connections"]
        self.assertIsNone(old["name"])
        self.assertIsNone(old["created"])
        await self.api("POST", endpoint, json={"name": "Desk", "role": "read"})
        self.client = await self.start(legacy)
        await self.api("DELETE", endpoint, json={"id": old["id"]})
        self.assertFalse(path.exists())
        await self.api("GET", "state", 401, token=value)
        (survivor,) = (await self.api("GET", endpoint))["connections"]
        self.assertEqual(survivor["name"], "Desk")

    async def test_one_request_markdown_keeps_all_passages_in_order(self):
        paragraphs = [f"Résumé {i:03} · Việt Nam\n# Heading {i:03}" for i in range(53)]
        result = await self.upload(
            "[April](notes).md", "\n\n".join(paragraphs).encode()
        )
        iid = result["item"]["id"]
        path = f"spaces/{self.personal}/items/{iid}/markdown"
        _, reader = await self.issue("read")
        await self.api("GET", path, 403, token=reader)
        await self.api("GET", f"spaces/{self.demo}/items/{iid}/markdown", 404)
        response = await self.client.get(
            path, headers={"Authorization": f"Bearer {self.owner}"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("text/markdown", response.headers["content-type"])
        self.assertEqual(
            response.headers["content-disposition"],
            f"attachment; filename=handoff-{iid}.md",
        )
        self.assertTrue(response.text.startswith(r"# \[April\]\(notes\)\.md"))
        self.assertEqual(response.text.count("\n## Lines "), len(paragraphs))
        lines = [line for line in response.text.splitlines() if "Résumé" in line]
        self.assertEqual(lines, ["    " + p.splitlines()[0] for p in paragraphs])
        self.assertIn("\n    # Heading 052", response.text)
