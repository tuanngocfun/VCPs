"""Exercise the owner and MCP purchase flows on a private loopback instance."""

import asyncio
import json
import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from openpyxl import load_workbook

from bridge import evidence, store
from bridge.app import ROOT
from tests.test_stdio import agent, live_app


class TestPurchaseAPI(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        temp = ROOT / ".tmp"
        temp.mkdir(exist_ok=True, mode=0o700)
        self.home = Path(self.enterContext(tempfile.TemporaryDirectory(dir=temp)))
        # live_app skips seeding. Prepare a real sample workspace and a private
        # one in advance so the production demo restriction still applies.
        await asyncio.to_thread(store.init, self.home / "bridge.sqlite3", demo=True)
        self.owner = await self.enterAsyncContext(live_app(self.home))
        state = (await self.owner.get("state")).raise_for_status().json()
        sample, private = state["spaces"]
        self.sid = sample["id"]
        self.space = f"spaces/{self.sid}"
        self.private = f"spaces/{private['id']}"
        self.runs = self.space + "/runs"
        self.current = (
            (await self.owner.post(self.runs + "/demo")).raise_for_status().json()
        )
        self.path = f"{self.runs}/{self.current['id']}"

    async def get_json(self, path, **params):
        return (await self.owner.get(path, params=params)).raise_for_status().json()

    async def test_demo_compare_after_deleting_prior_source(self):
        for space in (self.private, self.space):
            self.assertEqual(
                (await self.owner.post(space + "/runs/demo")).status_code, 400
            )
        current, prior = (await self.get_json(self.runs))["runs"]
        self.assertEqual(current, self.current)
        self.assertEqual(current["counts"], {"exception": 6, "pending": 3, "match": 22})
        self.assertEqual((await self.get_json(self.private + "/runs"))["runs"], [])
        other = f"{self.private}/runs/{current['id']}"
        self.assertEqual((await self.owner.get(other)).status_code, 404)

        receipts = f"{self.space}/items/{prior['sources']['receipts']['id']}"
        (await self.owner.delete(receipts)).raise_for_status()
        self.assertEqual((await self.owner.get(receipts)).status_code, 404)
        page = await self.get_json(
            self.path,
            against=prior["id"],
            status="exception",
            change="changed",
            q="inv-9100",
            limit=1,
        )
        self.assertEqual(
            page["diff"],
            {
                "against": prior["id"],
                "new": 1,
                "removed": 1,
                "changed": 1,
                "unchanged": 29,
            },
        )
        self.assertEqual(page["filtered"], 1)
        (line,) = page["rows"]
        self.assertEqual(
            (line["po"], line["line"], line["variance"]),
            ("PO-2401", "PAPER-A4", "50.00"),
        )
        self.assertEqual(
            (line["previous"]["received"], line["received"]), ("40", "100")
        )
        self.assertEqual(line["previous"]["evidence"]["receipts"][0]["ref"], "GR-8100")
        removed = await self.get_json(self.path, against=prior["id"], change="removed")
        (void,) = removed["rows"]
        self.assertEqual((void["change"], void["line"]), ("removed", "VOID"))

    async def test_download_samples_upload_and_apply_custom_policy(self):
        path = self.private + "/runs"
        response = (await self.owner.get(path + "/samples")).raise_for_status()
        config = {"name": "Đà Nẵng · April", "currency": "USD", "tolerance": "0.02"}
        with ZipFile(BytesIO(response.content)) as samples:
            for role, extra in (
                ("orders", {"price": 3}),
                ("receipts", {"ref": 3}),
                ("invoices", {"price": 3, "ref": 4}),
            ):
                name = role.title() + ".csv"
                uploaded = await self.owner.post(
                    self.private + "/files",
                    params={"name": name},
                    content=samples.read(name),
                )
                item = uploaded.raise_for_status().json()["item"]
                config[role] = {
                    "id": item["id"],
                    "sheet": 0,
                    "po": 0,
                    "line": 1,
                    "qty": 2,
                    **extra,
                }
        saved = (await self.owner.post(path, json=config)).raise_for_status().json()
        self.assertEqual(saved["name"], config["name"])
        self.assertEqual(saved["counts"], {"exception": 5, "pending": 3, "match": 23})
        detail = await self.get_json(
            f"{path}/{saved['id']}", q="INV-9108", status="match"
        )
        (line,) = detail["rows"]
        self.assertEqual(line["variance"], "1.20")
        self.assertIn("within tolerance 0.02", line["reasons"][0])
        # Uploading the same files does not grant access to the other workspace's runs.
        cross_space = await self.owner.get(self.path, params={"against": saved["id"]})
        self.assertEqual(cross_space.status_code, 404)

    async def test_export_entire_snapshot_and_publish_once(self):
        source_id = self.current["sources"]["orders"]["id"]
        (await self.owner.delete(f"{self.space}/items/{source_id}")).raise_for_status()
        xlsx = (await self.owner.get(self.path + "/workbook")).raise_for_status()
        self.assertIn(".xlsx", xlsx.headers["content-disposition"])
        book = load_workbook(BytesIO(xlsx.content), read_only=True)
        try:
            self.assertIn("Source rows", book.sheetnames)
            self.assertIn("Exceptions", book.sheetnames)
        finally:
            book.close()
        package = (await self.owner.get(self.path + "/bundle")).raise_for_status()
        self.assertEqual(package.headers["content-type"], "application/zip")
        evidence.verify_bundle(package.content)
        with ZipFile(BytesIO(package.content)) as archive:
            snapshot = json.loads(archive.read("run.json"))
        self.assertEqual(snapshot["sources"], self.current["sources"])
        self.assertEqual(len(snapshot["rows"]), 31)

        first, again = [
            (await self.owner.post(self.path + "/publish")).raise_for_status().json()
            for _ in range(2)
        ]
        self.assertFalse(first["existing"])
        self.assertTrue(again["existing"])
        self.assertEqual(first["item"], again["item"])
        self.assertEqual(first["item"]["kind"], "report")
        (await self.owner.delete(self.path)).raise_for_status()
        self.assertEqual((await self.owner.get(self.path + "/bundle")).status_code, 404)
        report = await self.get_json(f"{self.space}/items/{first['item']['id']}")
        text = "\n".join(chunk["text"] for chunk in report["chunks"])
        self.assertIn("No payment approval", text)
        self.assertIn("INV-9100", text)
        self.assertNotIn("INV-9116", text)  # Fully matched line

    async def test_connection_cannot_access_owner_runs(self):
        for role in ("notes", "read"):
            issued = await self.owner.post(
                self.space + "/connections", json={"role": role}
            )
            (config,) = issued.raise_for_status().json()["mcpServers"].values()
            args = config["args"]
            token = Path(args[args.index("--token-file") + 1]).read_text().strip()
            for method, path in (
                ("GET", self.runs),
                ("POST", self.runs),
                ("GET", self.path),
                ("GET", self.path + "/changes"),
                ("GET", self.path + "/workbook"),
                ("GET", self.path + "/bundle"),
                ("POST", self.path + "/publish"),
                ("DELETE", self.path),
            ):
                with self.subTest(role=role, method=method, path=path):
                    result = await self.owner.request(
                        method, path, headers={"Authorization": "Bearer " + token}
                    )
                    self.assertEqual(result.status_code, 403)

    async def test_mcp_preview_reads_only_current_files_and_published_memory(self):
        before = await self.get_json(self.runs)
        async with (
            asyncio.timeout(30),
            agent(self.owner, self.space + "/connections", "read", self.home) as client,
        ):
            await client.initialize()
            tools = {t.name: t for t in (await client.list_tools()).tools}
            tool = "match_purchase_orders"
            self.assertTrue(tools[tool].annotations.readOnlyHint)
            self.assertFalse(any("run" in name for name in tools))
            scope = {"space_id": self.sid}
            items = await client.call_tool("list_items", scope)
            args = {**scope, "currency": "USD", "status": "exception", "limit": 1}
            for role, source in self.current["sources"].items():
                args[role] = {
                    "id": source["id"],
                    "sheet": source["sheet_index"],
                    **source["fields"],
                }
            first = await client.call_tool(tool, args)
            self.assertFalse(first.isError, first.content)
            page = first.structuredContent
            self.assertNotIn("id", page)
            self.assertEqual(
                (page["total"], page["filtered"], len(page["rows"])), (31, 6, 1)
            )
            self.assertEqual(page["rows"][0]["evidence_counts"]["receipts"], 2)
            more = (
                await client.call_tool(tool, {**args, "evidence_offset": 1})
            ).structuredContent["rows"][0]
            self.assertEqual(
                more["evidence"]["receipts"],
                page["rows"][0]["evidence"]["receipts"][1:],
            )
            self.assertEqual(more["received"], "100")
            second = await client.call_tool(tool, {**args, "offset": 1})
            self.assertNotEqual(second.structuredContent["rows"], page["rows"])
            after = await client.call_tool("list_items", scope)
            self.assertEqual(items.structuredContent, after.structuredContent)
            self.assertEqual(await self.get_json(self.runs), before)

            # A preview cannot fall back to the owner's copy of a deleted input.
            (
                await self.owner.delete(f"{self.space}/items/{args['orders']['id']}")
            ).raise_for_status()
            stale = await client.call_tool(tool, args)
            self.assertTrue(stale.isError)
            shared = (
                (await self.owner.post(self.path + "/publish"))
                .raise_for_status()
                .json()
            )
            read = await client.call_tool(
                "read_item", {**scope, "item_id": shared["item"]["id"]}
            )
            self.assertFalse(read.isError, read.content)
            self.assertIn(
                "No payment approval", read.structuredContent["chunks"][0]["text"]
            )
