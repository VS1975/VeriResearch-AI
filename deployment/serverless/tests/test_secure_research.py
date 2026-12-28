import json
import os
import unittest
from unittest.mock import patch
from pathlib import Path
import importlib.util
import httpx
from fastapi.testclient import TestClient

spec = importlib.util.spec_from_file_location("portfolio_secure_serverless", Path(__file__).resolve().parents[1] / "main.py")
main = importlib.util.module_from_spec(spec)
spec.loader.exec_module(main)

USER = "11111111-1111-4111-8111-111111111111"
OTHER = "22222222-2222-4222-8222-222222222222"
LEASE = "33333333-3333-4333-8333-333333333333"
ENV = {"SUPABASE_URL": "https://example.supabase.co", "SUPABASE_PUBLISHABLE_KEY": "test", "SUPABASE_SECRET_KEY": "sb_secret_test", "PORTFOLIO_ALLOWED_USER_ID": USER, "GEMINI_API_KEY": "test", "TAVILY_API_KEY": "test"}
TOKEN = {"X-Portfolio-Session": "Bearer one.two.three"}

class TestResearch(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)
        self.calls = []
        self.rows = {}
        self.user = USER
        self.quota = LEASE
        self.answer = "Evidence [1]."
        self.gemini_count = 0
        self.env = patch.dict(os.environ, ENV, clear=True)
        self.env.start()
        original_client = httpx.AsyncClient
        self.mock = patch.object(main.httpx, "AsyncClient", side_effect=lambda **kw: original_client(transport=httpx.MockTransport(self.handle), **kw))
        self.mock.start()

    def tearDown(self):
        self.mock.stop()
        self.env.stop()

    def handle(self, request):
        self.calls.append((request.method, request.url.host, request.url.path))
        path = request.url.path
        if path == "/auth/v1/user":
            self.assertEqual(request.headers["authorization"], "Bearer one.two.three")
            return httpx.Response(200, json={"id": self.user, "email_confirmed_at": "now"})
        if path.endswith("portfolio_claim_research"):
            return httpx.Response(200, json=self.quota)
        if path.endswith("portfolio_release_research"):
            return httpx.Response(204)
        if path.endswith(":generateContent"):
            self.gemini_count += 1
            payload = '["search one", "search two"]' if self.gemini_count == 1 else self.answer
            return httpx.Response(200, json={"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": payload}]}}]})
        if request.url.host == "api.tavily.com":
            data = json.loads(request.content)
            assert data["search_depth"] == "basic" and data["max_results"] == 3
            return httpx.Response(200, json={"results": [{"title": "Test source", "url": "https://example.org/article", "raw_content": "Evidence text"}]})
        if path.endswith("portfolio_secure_reports"):
            if request.method == "POST":
                row = json.loads(request.content)
                self.rows[row["id"]] = row
                return httpx.Response(201)
            assert request.url.params["user_id"] == "eq." + USER
            row_id = request.url.params.get("id", "").removeprefix("eq.")
            return httpx.Response(200, json=[self.rows[row_id]] if row_id in self.rows else [])
        raise AssertionError(path)

    def test_fail_closed_and_auth(self):
        self.assertEqual(self.client.post("/research", json={"question":"test"}).status_code, 401)
        self.assertEqual(self.calls, [])
        self.user = OTHER
        self.assertEqual(self.client.post("/research", headers=TOKEN, json={"question":"test"}).status_code, 403)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.client.get("/docs").status_code, 404)
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(self.client.post("/research", headers=TOKEN, json={"question":"test"}).status_code, 503)

    def test_quota_stops_provider_calls(self):
        self.quota = None
        self.assertEqual(self.client.post("/research", headers=TOKEN, json={"question":"test"}).status_code, 429)
        self.assertEqual(len(self.calls), 2)

    def test_bounded_research_and_readback(self):
        res = self.client.post("/research", headers=TOKEN, json={"question":"test research"})
        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertEqual(len(data["sources"]), 1)
        self.assertEqual(self.gemini_count, 2)
        self.assertEqual(sum(host == "api.tavily.com" for _,host,_ in self.calls), 2)
        self.assertEqual(self.client.get("/reports/" + data["id"], headers=TOKEN).json(), data)
        self.assertEqual(self.calls[-2][2], "/auth/v1/user")
        self.assertTrue(any(path.endswith("portfolio_release_research") for _,_,path in self.calls))

    def test_invalid_citation_no_report(self):
        self.answer = "Evidence [99]."
        self.assertEqual(self.client.post("/research", headers=TOKEN, json={"question":"test"}).status_code, 502)
        self.assertEqual(self.rows, {})
        self.assertTrue(self.calls[-1][2].endswith("portfolio_release_research"))

    def test_oversize_no_quota_claim(self):
        res = self.client.post("/research", headers=TOKEN, json={"question": "x" * 3000})
        self.assertEqual(res.status_code, 413)
        self.assertEqual(len(self.calls), 1)

if __name__ == "__main__":
    unittest.main()
