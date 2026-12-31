"""Exercise recurring comparisons and private review state through the HTTP API."""

import asyncio
import csv
import io
import tempfile
import unittest
from pathlib import Path

import httpx

from bridge import store, workflow
from bridge.app import ROOT, create_app


class TestWorkflow(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        tmp = ROOT / ".tmp"
        tmp.mkdir(mode=0o700, exist_ok=True)
        self.home = Path(self.enterContext(tempfile.TemporaryDirectory(dir=tmp)))
        self.app = await asyncio.to_thread(create_app, self.home)
        self.http = await self.enterAsyncContext(
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=self.app),
                base_url="http://127.0.0.1:8765/api/",
                headers={
                    "Authorization": "Bearer "
                    + (self.home / "token").read_text().strip()
                },
                trust_env=False,
            )
        )
        spaces = (await self.http.get("state")).json()["spaces"]
        self.sid = next(s["id"] for s in spaces if s["sample"])
        self.demo = f"spaces/{self.sid}/"
        self.personal = f"spaces/{next(s['id'] for s in spaces if not s['sample'])}/"
        items = (await self.http.get(self.demo + "items")).json()["items"]
        ids = {item["title"]: item["id"] for item in items}
        self.left = {"id": ids["Vendor invoices.csv"], "sheet": 0, "key": 0, "value": 2}
        self.right = {"id": ids["Ledger export.csv"], "sheet": 0, "key": 0, "value": 1}
        self.pair = {"left": self.left, "right": self.right, "mode": "money"}

    async def post(self, action, status=200, **changes):
        reply = await self.http.post(self.demo + action, json=self.pair | changes)
        self.assertEqual(reply.status_code, status, reply.text[:300])
        return reply.json()

    async def source(self, data):
        result = await self.http.post(
            self.demo + "files", params={"name": "next.csv"}, content=data
        )
        return result.raise_for_status().json()["item"]["id"]

    async def test_decisions_persist_with_exact_ordered_selection_only(self):
        await self.post(
            "decisions", anchor="A2", state="checked", comment="Verified receipt"
        )
        await self.post(
            "decisions", anchor="B25", state="follow_up", comment="Ask vendor"
        )
        store.init(self.app.state.db)
        saved = (await self.post("compare"))["rows"]
        self.assertEqual(saved[0]["review_state"], "checked")
        self.assertEqual(saved[-1]["review_state"], "follow_up")
        next_file = await self.source(
            b"Invoice ID,Supplier,Amount\nINV-1042,Other,1840\n"
        )
        for pair in (
            {"left": self.right, "right": self.left},
            {"left": self.left | {"value": 1}},
            {"left": self.left | {"id": next_file}},
            {"mode": "text"},
        ):
            changed = (await self.post("compare", **pair))["rows"]
            self.assertTrue(
                all(row.get("review_state", "open") == "open" for row in changed)
            )
        self.assertEqual((await self.post("compare"))["rows"], saved)

    async def test_invalid_decisions_cannot_create_false_approvals(self):
        for change in (
            {"anchor": "A999"},
            {"anchor": "A6"},
            {"state": "approved"},
            {"state": []},
            {"comment": 123},
            {"comment": " " * 501},
            {"comment": "x\0"},
        ):
            await self.post(
                "decisions", 400, **({"anchor": "A2", "state": "checked"} | change)
            )
        self.assertEqual(
            (await self.post("compare"))["rows"][0]["review_state"], "open"
        )

    async def test_csv_and_handoff_capture_a_snapshot_with_duplicate_groups(self):
        await self.post(
            "decisions", anchor="A4", state="follow_up", comment="=untrusted()"
        )
        saved = (await self.post("report"))["item"]["id"]
        payload = (await self.http.post(self.demo + "csv", json=self.pair)).content
        rows = list(csv.DictReader(io.StringIO(payload.decode("utf-8-sig"))))
        duplicates = [r for r in rows if r["status"] == "duplicate"]
        self.assertEqual(len(duplicates), 3)
        self.assertTrue(
            all(
                r["review_state"] == "follow_up"
                and r["review_comment"] == "'=untrusted()"
                for r in duplicates
            )
        )
        self.assertTrue(all("No payment approval" in r["review_scope"] for r in rows))
        await self.post("decisions", anchor="A4", state="checked")
        revised = (await self.post("report"))["item"]["id"]
        self.assertNotEqual(saved, revised)
        self.assertTrue(
            (
                await self.http.delete(self.demo + "items/" + str(self.left["id"]))
            ).is_success
        )
        with store.connect(self.app.state.db) as db:
            self.assertEqual(
                db.execute("SELECT count(*) FROM decisions").fetchone()[0], 0
            )
        info = (await self.http.get(self.demo + "items/" + str(saved))).json()["chunks"]
        self.assertIn("Follow up 1", info[0]["text"])
        self.assertIn("No payment approval", info[0]["text"])
        self.assertIn("Follow up · =untrusted()", info[3]["text"])

    async def test_mapping_accepts_reordered_columns_rejects_missing_or_swapped_headers(
        self,
    ):
        profile = await self.post("mappings", name="April close")
        self.assertEqual(profile["left"], ["Invoice ID", "Amount"])
        await self.post("mappings", 400, name="April close")
        source = await self.source(b"Amount,Invoice ID\n1840,INV-1042\n")
        candidate = self.left | {"id": source}
        resolved = await self.post(
            "resolve-mapping", id=profile["id"], left=candidate, mode="text"
        )
        self.assertEqual(resolved["left"], candidate | {"key": 1, "value": 0})
        self.assertEqual(resolved["mode"], "money")
        records = (await self.post("compare", **resolved))["rows"]
        self.assertEqual(records[0]["delta"], "-360.00")
        wrong = await self.source(b"Amount,Code\n1840,INV-1042\n")
        await self.post(
            "resolve-mapping", 400, id=profile["id"], left=self.left | {"id": wrong}
        )
        await self.post(
            "resolve-mapping", 400, id=profile["id"], left=self.right, right=self.left
        )

    async def test_preset_lifecycle_is_workspace_scoped(self):
        profile = await self.post("mappings", name="Repeat")
        self.assertEqual(
            (await self.http.get(self.personal + "mappings")).json()["mappings"], []
        )
        for dest, status in ((self.personal, 404), (self.demo, 200)):
            reply = await self.http.request(
                "DELETE", dest + "mappings", json={"id": profile["id"]}
            )
            self.assertEqual(reply.status_code, status)
        await self.post("resolve-mapping", 404, id=profile["id"])

    async def test_private_until_saved(self):
        await self.post(
            "decisions", anchor="A2", state="checked", comment="private memo"
        )
        config = (
            await self.http.post(
                self.demo + "connections", json={"name": "Assistant", "role": "notes"}
            )
        ).json()
        args = next(iter(config["mcpServers"].values()))["args"]
        bearer = Path(args[args.index("--token-file") + 1]).read_text().strip()
        headers = {"Authorization": "Bearer " + bearer}
        observed = await self.http.post(
            self.demo + "compare", headers=headers, json=self.pair
        )
        self.assertEqual(observed.status_code, 200)
        self.assertNotIn("private memo", observed.text)
        self.assertNotIn("review_state", observed.text)
        for method, endpoint in (
            ("GET", "mappings"),
            ("POST", "mappings"),
            ("POST", "decisions"),
        ):
            reply = await self.http.request(
                method, self.demo + endpoint, headers=headers, json=self.pair
            )
            self.assertEqual(reply.status_code, 403)
        await self.post("report")
        found = await self.http.get(
            self.demo + "search", params={"q": "private memo"}, headers=headers
        )
        self.assertIn("private memo", found.text)


class TestAnchor(unittest.TestCase):
    def test_repeated_blank_ids_keep_separate_decisions(self):
        rows = [
            {"left": [{"row": 2}], "right": []},
            {"left": [{"row": 3}], "right": []},
            {"right": [{"row": 2}], "left": []},
        ]
        self.assertEqual([workflow.anchor(row) for row in rows], ["A2", "A3", "B2"])
