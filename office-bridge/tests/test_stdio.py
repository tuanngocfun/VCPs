"""End-to-end handoff through two real MCP subprocesses and a private HTTP server."""

import asyncio
import socket
import tempfile
import unittest
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
import uvicorn
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

from bridge.app import ROOT, create_app


@asynccontextmanager
async def live_app(home):
    # Keep the port reserved from selection through Uvicorn startup.
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        app = await asyncio.to_thread(create_app, home, port, demo=False)
        server = uvicorn.Server(
            uvicorn.Config(
                app,
                host="127.0.0.1",
                port=port,
                proxy_headers=False,
                access_log=False,
                log_config=None,
                ws="none",
                lifespan="off",
            )
        )
        serving = asyncio.create_task(server.serve(sockets=[listener]))
        try:
            while not server.started:
                if serving.done():
                    await serving
                    raise RuntimeError("Uvicorn stopped before accepting requests")
                await asyncio.sleep(0.01)
            token = (home / "token").read_text().strip()
            client = await asyncio.to_thread(
                httpx.AsyncClient,
                base_url=f"http://127.0.0.1:{port}/api/",
                headers={"Authorization": "Bearer " + token},
                trust_env=False,
            )
            async with client:
                yield client
        finally:
            server.should_exit = True
            await asyncio.wait_for(serving, timeout=5)


@asynccontextmanager
async def agent(owner, endpoint, role, home):
    response = await owner.post(endpoint, json={"role": role})
    (config,) = response.raise_for_status().json()["mcpServers"].values()
    params = StdioServerParameters(**config, cwd=home)
    params.env = {**params.env, "BRIDGE_HOME": str(home)}
    async with (
        stdio_client(params) as (reader, writer),
        ClientSession(reader, writer) as client,
    ):
        yield client


class TestStdio(unittest.IsolatedAsyncioTestCase):
    async def test_cross_agent_memory_and_live_revocation(self):
        temp = ROOT / ".tmp"
        temp.mkdir(exist_ok=True, mode=0o700)
        home = Path(self.enterContext(tempfile.TemporaryDirectory(dir=temp)))
        async with asyncio.timeout(30), live_app(home) as owner:
            state = (await owner.get("state")).raise_for_status().json()
            sid = state["spaces"][0]["id"]
            endpoint = f"spaces/{sid}/connections"
            async with (
                agent(owner, endpoint, "notes", home) as writer,
                agent(owner, endpoint, "read", home) as reader,
            ):
                await asyncio.gather(writer.initialize(), reader.initialize())
                self.assertIn(
                    "add_note", {t.name for t in (await writer.list_tools()).tools}
                )
                self.assertNotIn(
                    "add_note", {t.name for t in (await reader.list_tools()).tools}
                )

                text = "Ngọc reviewed the April ledger."
                saved = await writer.call_tool(
                    "add_note",
                    {
                        "space_id": sid,
                        "title": "Handoff",
                        "text": text,
                        "author": "Review",
                    },
                )
                self.assertFalse(saved.isError, saved.content)
                item = saved.structuredContent["item"]
                found = await reader.call_tool(
                    "search_memory", {"space_id": sid, "query": "ledger"}
                )
                self.assertFalse(found.isError, found.content)
                self.assertEqual(
                    [h["id"] for h in found.structuredContent["hits"]], [item["id"]]
                )
                args = {"space_id": sid, "item_id": item["id"]}
                read = await reader.call_tool("read_item", args)
                self.assertFalse(read.isError, read.content)
                self.assertEqual(read.structuredContent["chunks"][0]["text"], text)
                self.assertEqual(
                    read.structuredContent["item"]["author"], "Agent · Review"
                )

                await self.check_read_only_compare(owner, reader, sid)

                revoked = await owner.request("DELETE", endpoint, json={"role": "read"})
                self.assertTrue(revoked.raise_for_status().json()["revoked"])
                denied = await reader.call_tool("read_item", args)
                self.assertTrue(denied.isError)
                self.assertIn("valid token", denied.content[0].text)
                still_allowed = await writer.call_tool("read_item", args)
                self.assertFalse(still_allowed.isError, still_allowed.content)
                self.assertEqual(
                    still_allowed.structuredContent, read.structuredContent
                )

    async def check_read_only_compare(self, owner, reader, sid):
        for name, content in (
            ("orders.csv", b"id,amount\nINV-7,21.50\nINV-8,20.50\nINV-9,10.00\n"),
            ("payments.csv", b"amount,id\n16.25,INV-7\n20.50,INV-8\n"),
        ):
            uploaded = await owner.post(
                f"spaces/{sid}/files",
                params={"name": name},
                content=content,
            )
            uploaded.raise_for_status()

        before = await reader.call_tool("list_items", {"space_id": sid})
        self.assertFalse(before.isError, before.content)
        items = {item["title"]: item for item in before.structuredContent["items"]}

        def columns(name):
            item = items[name]
            headers = item["sheets"][0]["headers"]
            return {
                "id": item["id"],
                "sheet": 0,
                "key": headers.index("id"),
                "value": headers.index("amount"),
            }

        args = {
            "space_id": sid,
            "mode": "money",
            "left": columns("orders.csv"),
            "right": columns("payments.csv"),
            "limit": 1,
        }
        result = await reader.call_tool("compare_exports", args)
        self.assertFalse(result.isError, result.content)
        first = result.structuredContent
        self.assertEqual(
            (first["offset"], first["total"], first["review_count"]), (0, 2, 2)
        )
        (row,) = first["rows"]
        self.assertEqual(
            (row["key"], row["status"], row["delta"]), ("INV-7", "mismatch", "-5.25")
        )
        next_page = await reader.call_tool("compare_exports", {**args, "offset": 1})
        self.assertEqual(next_page.structuredContent["rows"][0]["status"], "left_only")
        all_rows = await reader.call_tool(
            "compare_exports", {**args, "offset": 1, "review": False}
        )
        full = all_rows.structuredContent
        self.assertEqual(
            (full["offset"], full["total"], full["review_count"]), (1, 3, 2)
        )
        self.assertEqual(full["rows"][0]["status"], "match")
        after = await reader.call_tool("list_items", {"space_id": sid})
        self.assertEqual(after.structuredContent, before.structuredContent)
