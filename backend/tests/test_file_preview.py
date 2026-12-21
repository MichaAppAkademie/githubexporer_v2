import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from app.main import app


class FilePreviewTests(unittest.TestCase):
    def fetch(self, data=b"", path="src/a #.ts", visibility="public", status=200):
        self.calls = []

        async def respond(transport, request):
            self.calls.append(request.url.raw_path)
            if len(self.calls) == 1:
                return httpx.Response(200, json={"visibility": visibility})
            return httpx.Response(status, content=data)

        with patch.object(httpx.AsyncHTTPTransport, "handle_async_request", respond), TestClient(app) as client:
            return client.get("/api/repositories/file", params={
                "url": "https://github.com/example/demo", "path": path,
            })

    def test_text(self):
        self.assertEqual(self.fetch(b"<script>\n").json(), {"content": "<script>\n"})
        self.assertEqual(self.calls[-1], b"/repos/example/demo/contents/src/a%20%23.ts")
        self.assertEqual(self.fetch().json(), {"content": ""})

    def test_public_only(self):
        self.assertEqual(self.fetch(visibility="private").status_code, 404)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.fetch(path="../secret").status_code, 400)
        self.assertFalse(self.calls)

    def test_preview_limits(self):
        self.assertEqual(self.fetch(b"a" * 500001).status_code, 413)
        self.assertEqual(self.fetch(b"a\0b").status_code, 400)
        self.assertEqual(self.fetch(b"\xff").status_code, 400)
        self.assertEqual(self.fetch(status=404).status_code, 404)
        self.assertEqual(self.fetch(status=429).status_code, 429)
