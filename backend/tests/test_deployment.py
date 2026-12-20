import unittest
from collections import deque
from unittest.mock import patch

from fastapi.testclient import TestClient

from app import main


class DeploymentTests(unittest.TestCase):
    def test_protected_api_and_health(self):
        with patch.object(main, "password", "test"), TestClient(main.app) as client:
            self.assertEqual(client.get("/health").status_code, 200)
            self.assertEqual(client.get("/").status_code, 401)
            self.assertEqual(client.delete("/api/repositories/archive/1").status_code, 401)
            self.assertEqual(client.get("/", headers={"Authorization": "Basic !"}).status_code, 401)
            self.assertEqual(client.get("/", auth=("explorer", "test")).status_code, 200)

    def test_limit_expires(self):
        with (patch.object(main, "password", "test"),
              patch.object(main, "analysis_times", deque([0] * 30)),
              patch.object(main, "monotonic") as clock,
              TestClient(main.app) as client):
            path = "/api/repositories/preview"
            clock.return_value = 59
            self.assertEqual(client.post(path, auth=("explorer", "test")).status_code, 429)
            clock.return_value = 60
            self.assertEqual(client.post(path, auth=("explorer", "test")).status_code, 422)
