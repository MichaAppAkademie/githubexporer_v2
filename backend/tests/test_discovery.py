import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from app.main import app


ORG = "https://github.com/example"


def repo(identifier, name, visibility="public"):
    return {"id": identifier, "name": name, "visibility": visibility, "html_url": f"{ORG}/{name}",
            "created_at": "2024-01-01T00:00:00Z", "updated_at": "2026-02-01T00:00:00Z"}


class DiscoveryTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def test_links(self):
        for url in (ORG, "https://github.com/orgs/example/repositories/"):
            result = self.client.post("/api/repositories/validate", json={"url": url})
            self.assertEqual(result.json(), {"owner": "example", "type": "organization"})
        result = self.client.post("/api/repositories/validate", json={"url": ORG + "/demo"})
        self.assertEqual(result.json(), {"owner": "example", "type": "repository", "repo": "demo"})
        for url in ("https://example.com/org", ORG + "/..", ORG + "/demo/tree/main"):
            self.assertEqual(self.client.post("/api/repositories/validate", json={"url": url}).status_code, 400)

    def test_discovery(self):
        pages = []

        def github(request):
            self.assertEqual(request.url.path, "/orgs/example/repos")
            self.assertEqual(request.url.params["type"], "public")
            page = request.url.params["page"]
            pages.append(page)
            if page == "1":
                return httpx.Response(200, json=[repo(1, "archiv-ols-fs-a"), repo(2, "ols-fs-b")],
                                      headers={"Link": '<https://api.github.com/orgs/example/repos?page=2>; rel="next"'})
            self.assertEqual(page, "2")
            return httpx.Response(200, json=[repo(2, "ols-fs-b"), repo(3, "OLS-FS-c"), repo(4, "ols-fs-d", "private")])

        for prefix, expected in [
            ("ols-fs-", ["ols-fs-b", "OLS-FS-c"]),
            ("archiv-, OLS-FS-b", ["archiv-ols-fs-a", "ols-fs-b"]),
            ("ols-, , ols-fs-, OLS-,", ["ols-fs-b", "OLS-FS-c"]),
            ("", ["archiv-ols-fs-a", "ols-fs-b", "OLS-FS-c"]),
            ("absent", []),
        ]:
            pages.clear()
            client = httpx.AsyncClient(transport=httpx.MockTransport(github))
            with patch("app.services.github_service.httpx.AsyncClient", return_value=client):
                result = self.client.post("/api/repositories/discover", json={"url": ORG, "prefix": prefix})
            self.assertEqual(pages, ["1", "2"])
            self.assertEqual([item["name"] for item in result.json()], expected)
            for item in result.json():
                self.assertEqual(item["created_at"], "2024-01-01T00:00:00Z")
                self.assertEqual(item["updated_at"], "2026-02-01T00:00:00Z")
