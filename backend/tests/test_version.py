import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import main
from app.version import VersionInfo, version_info


class VersionTests(unittest.TestCase):
    def test_api_matches_openapi_and_is_stable(self):
        with patch.object(main, "password", None), TestClient(main.app) as client:
            response = client.get("/api/version")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), client.get("/api/version").json())
            self.assertEqual(response.json()["version"], main.app.version)
            with self.assertRaises(ValidationError):
                VersionInfo(**{**response.json(), "version": "01.2.0"})

    @patch.dict(os.environ, {
        "RAILWAY_GIT_COMMIT_SHA": "a7c9f2134567890",
        "RAILWAY_ENVIRONMENT_NAME": "production",
        "DEPLOYED_AT": "2026-12-21T13:45:00+01:00",
    }, clear=True)
    def test_deployment(self):
        info = version_info()
        self.assertEqual(info.environment, "Production")
        self.assertEqual(info.build, "a7c9f21")
        self.assertEqual(info.deployed_at.isoformat(), "2026-12-21T13:45:00+01:00")
