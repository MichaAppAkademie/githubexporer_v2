import json
import unittest
from unittest.mock import patch

import httpx

from app.schemas.github_schema import DocumentationAnalysis, ProjectFile, ProjectFileScan
from app.services.llm_service import analyze_documentation


class EvidenceTests(unittest.IsolatedAsyncioTestCase):
    async def test_only_sent_markdown_paths_are_allowed(self):
        scan = ProjectFileScan(incomplete=False, files=[
            ProjectFile(path="README.md", content="Siehe docs/other.md"),
            ProjectFile(path="docs/Quick Start.md", content="Installation"),
            ProjectFile(path="empty.md", content="  "),
            ProjectFile(path="go.mod", content="module example"),
        ])
        response = httpx.Response(200, request=httpx.Request("POST", "https://example.org"),
            json={"choices": [{"message": {"content": json.dumps({
                "summary": "Test", "topics": [], "evidence_paths": ["README.md"]
            })}}]})
        with patch.dict("os.environ", OPENAI_API_KEY="test"), patch.object(
            httpx.AsyncClient, "post", return_value=response
        ) as post:
            await analyze_documentation(scan, DocumentationAnalysis, "Test")
        payload = post.call_args.kwargs["json"]
        schema = payload["response_format"]["json_schema"]["schema"]
        allowed = schema["properties"]["evidence_paths"]["items"]["enum"]
        self.assertEqual(allowed, ["README.md", "docs/Quick Start.md"])
        self.assertEqual(allowed, list(json.loads(payload["messages"][1]["content"])))
