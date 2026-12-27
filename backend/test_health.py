import unittest

from fastapi.testclient import TestClient

from main import app


class HealthTest(unittest.TestCase):
    def test_health(self):
        with TestClient(app) as client:
            for route in ("/health", "/api/health"):
                with self.subTest(route=route):
                    response = client.get(route)
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.json(), {"status": "ok"})
