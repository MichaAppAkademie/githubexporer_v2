import os
import unittest
from unittest.mock import patch

import httpx

from app.services import github_service as github


class GitHubTokenTests(unittest.IsolatedAsyncioTestCase):
    @patch.dict(os.environ, {"GITHUB_TOKEN": "  test-token  "})
    async def test_token_on_discovery_and_repository_requests(self):
        requests = []

        async def respond(transport, request):
            requests.append(request)
            if request.url.path.startswith("/orgs/"):
                return httpx.Response(200, json=[])
            return httpx.Response(404)

        with patch.object(httpx.AsyncHTTPTransport, "handle_async_request", respond):
            await github.discover_repositories("https://github.com/example", "")
            with self.assertRaises(github.RepositoryNotFoundError):
                await github.get_repo_metadata("https://github.com/example/demo")

        self.assertCountEqual([request.url.path for request in requests], [
            "/orgs/example/repos", "/repos/example/demo",
            "/repos/example/demo/languages", "/repos/example/demo/readme",
        ])
        for request in requests:
            self.assertEqual(request.url.host, "api.github.com")
            self.assertEqual(request.headers.get("Authorization"), "Bearer test-token")

    @patch.dict(os.environ, {"GITHUB_TOKEN": " "})
    def test_empty_environment_uses_local_token_if_available(self):
        with patch.object(github, "dotenv_values", return_value={"GITHUB_TOKEN": " local "}):
            self.assertEqual(github.github_headers()["Authorization"], "Bearer local")
        with patch.object(github, "dotenv_values", return_value={}):
            self.assertNotIn("Authorization", github.github_headers())
