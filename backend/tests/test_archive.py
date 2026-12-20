import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.schemas.github_schema import RepositoryPreviewResponse
from app.services import archive


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.enterContext(patch.object(archive, "DATABASE", Path(directory.name) / "test.sqlite3"))
        self.fetch = self.enterContext(patch("app.routers.github_router.get_repo_metadata"))
        self.preview = RepositoryPreviewResponse(
            url="https://github.com/demo/project", owner="demo", repo="project",
            description="Version 1", languages={"Python": 200}, technologies=["pip"],
            project_files={"files": [], "incomplete": False}, readme=None,
            documentation={"summary": "Test", "topics": ["Test"], "evidence_paths": ["README.md"]},
        )
        self.fetch.return_value = self.preview

    def test_reopen_latest_snapshot_without_analysis(self):
        with TestClient(app) as client:
            for version in ("Version 1", "Version 2"):
                self.preview.description = version
                response = client.post("/api/repositories/preview", json={"url": self.preview.url})
                self.assertEqual(response.status_code, 200)
        self.fetch.reset_mock()
        with TestClient(app) as client:
            entries = client.get("/api/repositories/archive").json()
            self.assertEqual(len(entries), 1)
            saved = client.get(f"/api/repositories/archive/{entries[0]['id']}")
            self.assertEqual(saved.json(), self.preview.model_dump())
            self.assertEqual(client.get("/api/repositories/archive/999").status_code, 404)
        self.fetch.assert_not_called()

    def test_storage_error_preserves_result(self):
        with patch.object(archive, "save", side_effect=sqlite3.OperationalError), TestClient(app) as client:
            response = client.post("/api/repositories/preview", json={"url": self.preview.url})
            self.assertEqual(response.headers["X-Archive-Status"], "failed")
            self.assertEqual(response.json(), self.preview.model_dump())
