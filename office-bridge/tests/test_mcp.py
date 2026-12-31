import json
import os
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from mcp.shared.memory import create_connected_server_and_client_session

from bridge.mcp_server import create_server, load_token


class TestMCP(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.requests = []

    def connect(self, **options):
        def respond(request: httpx.Request):
            self.requests.append(request)
            path = request.url.path
            if path == "/api/state":
                return httpx.Response(
                    200,
                    json={
                        "spaces": [{"id": 1}, {"id": 2}],
                        "other": "unrelated UI data",
                    },
                )
            if path == "/api/spaces/1/notes":
                return httpx.Response(201, json={"item": json.loads(request.content)})
            if path == "/api/spaces/1/compare":
                return httpx.Response(
                    200,
                    json={
                        "rows": [{"status": "mismatch"}],
                        "total": 3,
                        "review_count": 1,
                        "offset": 2,
                    },
                )
            if path == "/api/spaces/1/search":
                return httpx.Response(200, json={"hits": [{"locator": "Page 4"}]})
            if path == "/api/spaces/1/items":
                return httpx.Response(200, json={"items": [{"id": 3}]})
            if path == "/api/spaces/1/items/3":
                return httpx.Response(
                    200, json={"item": {"id": 3}, "chunks": [], "total": 0}
                )
            if path == "/api/spaces/2/items":
                return httpx.Response(307, headers={"Location": "/unexpected"})
            return httpx.Response(404, json={"error": "Item unavailable"})

        server = create_server(
            "test-token", port=8769, transport=httpx.MockTransport(respond), **options
        )
        return create_connected_server_and_client_session(server)

    async def test_scoped_reader(self):
        async with self.connect(space_id=1) as client:
            tools = (await client.list_tools()).tools
            self.assertEqual(
                {t.name for t in tools},
                {
                    "list_spaces",
                    "list_items",
                    "search_memory",
                    "read_item",
                    "compare_exports",
                    "match_purchase_orders",
                },
            )
            self.assertTrue(all(t.annotations.readOnlyHint for t in tools))
            spaces = await client.call_tool("list_spaces", {})
            self.assertEqual(spaces.structuredContent, {"spaces": [{"id": 1}]})
            items = await client.call_tool("list_items", {"space_id": 1})
            self.assertEqual(items.structuredContent, {"items": [{"id": 3}]})
            query = "Ngọc & expenses?"
            hits = await client.call_tool(
                "search_memory", {"space_id": 1, "query": query}
            )
            self.assertEqual(hits.structuredContent["hits"], [{"locator": "Page 4"}])
            self.assertEqual(self.requests[-1].url.params["q"], query)
            result = await client.call_tool(
                "read_item", {"space_id": 1, "item_id": 3, "offset": 2, "limit": 5}
            )
            self.assertFalse(result.isError)
            self.assertEqual(
                dict(self.requests[-1].url.params), {"offset": "2", "limit": "5"}
            )
        for request in self.requests:
            self.assertEqual(request.method, "GET")
            self.assertEqual(request.url.host, "127.0.0.1")
            self.assertEqual(request.url.port, 8769)
            self.assertEqual(request.headers["Authorization"], "Bearer test-token")

    async def test_cross_space_and_invalid_input_never_reach_http(self):
        async with self.connect(space_id=1, allow_notes=True) as client:
            for tool, args in [
                ("list_items", {"space_id": 2}),
                ("read_item", {"space_id": 2, "item_id": 3}),
                ("search_memory", {"space_id": 2, "query": "x"}),
                ("add_note", {"space_id": 2, "title": "t", "author": "a", "text": "x"}),
                ("read_item", {"space_id": 1, "item_id": 3, "offset": -1}),
                ("read_item", {"space_id": 1, "item_id": 3, "limit": 1000}),
                ("search_memory", {"space_id": 1, "query": "  "}),
            ]:
                result = await client.call_tool(tool, args)
                self.assertTrue(result.isError)
        self.assertEqual(self.requests, [])

    async def test_read_only_comparison_payload(self):
        selection = {
            "left": {"id": 1, "sheet": 0, "key": 1, "value": 2},
            "right": {"id": 3, "sheet": 1, "key": 0, "value": 3},
            "mode": "text",
        }
        async with self.connect(space_id=1) as client:
            args = {"space_id": 1, **selection}
            result = await client.call_tool("compare_exports", args)
            self.assertFalse(result.isError, result.content)
            self.assertEqual(self.requests[-1].method, "POST")
            self.assertEqual(
                json.loads(self.requests[-1].content),
                {
                    **selection,
                    "offset": 0,
                    "limit": 20,
                    "review": True,
                },
            )
            page = {"offset": 2, "limit": 1, "review": False}
            result = await client.call_tool("compare_exports", {**args, **page})
            self.assertEqual(
                json.loads(self.requests[-1].content), {**selection, **page}
            )
            self.assertEqual(
                result.structuredContent,
                {
                    "rows": [{"status": "mismatch"}],
                    "total": 3,
                    "review_count": 1,
                    "offset": 2,
                },
            )
            for invalid in [
                {"space_id": 2},
                {"offset": -1},
                {"limit": 21},
                {"mode": "currency"},
                {"left": {**selection["left"], "key": -1}},
                {"right": {**selection["right"], "id": 0}},
            ]:
                result = await client.call_tool("compare_exports", {**args, **invalid})
                self.assertTrue(result.isError, invalid)
            self.assertEqual(len(self.requests), 2)

    async def test_optional_add_note(self):
        async with self.connect(allow_notes=True) as client:
            note = {"author": "Agent", "title": "Handoff", "text": "Wireframes ready"}
            result = await client.call_tool("add_note", {"space_id": 1, **note})
            self.assertEqual(result.structuredContent["item"], note)
            self.assertEqual(self.requests[0].method, "POST")

    async def test_http_failures(self):
        async with self.connect() as client:
            missing = await client.call_tool(
                "read_item", {"space_id": 1, "item_id": 42}
            )
            self.assertTrue(missing.isError)
            self.assertIn("Item unavailable", missing.content[0].text)
            redirect = await client.call_tool("list_items", {"space_id": 2})
            self.assertTrue(redirect.isError)
        self.assertEqual(len(self.requests), 2)

    @patch.dict(os.environ, {"BRIDGE_TOKEN": "env", "BRIDGE_HOME": "/example"})
    def test_token_sources(self):
        with patch.object(
            Path, "read_text", autospec=True, return_value="file\n"
        ) as read:
            self.assertEqual(load_token(None), "env")
            read.assert_not_called()
            self.assertEqual(load_token(Path("chosen")), "file")
            read.assert_called_once_with(Path("chosen"), encoding="utf-8")
            del os.environ["BRIDGE_TOKEN"]
            self.assertEqual(load_token(None), "file")
            read.assert_called_with(Path("/example/token"), encoding="utf-8")
