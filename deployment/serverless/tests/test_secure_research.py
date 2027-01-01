import asyncio
import json
import re
import os
import time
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
ENV = {"SUPABASE_URL": "https://example.supabase.co", "SUPABASE_SECRET_KEY": "sb_secret_test", "GEMINI_API_KEY": "test", "TAVILY_API_KEY": "test"}
def token(user=USER, expires=None):
    return {"X-Portfolio-Session": "Bearer " + main.sign_guest(user, expires if expires is not None else int(time.time()) + 600, ENV)}
TOKEN = token()

class TestResearch(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)
        self.calls = []
        self.rows = {}
        self.user = USER
        self.quota = LEASE
        self.answer = json.dumps({"summary":"Evidence [1].","sections":[{"title":"Findings","paragraphs":["Evidence [1]."]}]})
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
        if path.endswith("portfolio_claim_guest"):
            return httpx.Response(200, json=self.quota)
        if path.endswith("portfolio_release_guest"):
            return httpx.Response(204)
        if path.endswith(":generateContent"):
            self.gemini_count += 1
            payload = json.dumps({"intent":"general","entities":["test"],"alternatives":["test research evidence"],"subtopics":["evidence"],"queries":["test search one","test search two","test search three"]}) if self.gemini_count == 1 else self.answer
            return httpx.Response(200, json={"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": payload}]}}]})
        if request.url.host == "api.tavily.com":
            data = json.loads(request.content)
            assert data["search_depth"] == "basic" and data["max_results"] == 5 and not data["auto_parameters"]
            return httpx.Response(200, json={"results": [{"title": "Test source", "url": "https://example.org/article", "raw_content": "Evidence text"}]})
        if path.endswith("portfolio_save_browser_report"):
            self.assertEqual(request.headers["apikey"], "sb_secret_test")
            row = json.loads(request.content)
            self.rows[row["p_lease"]] = {"id":row["p_lease"], "user_id":row["p_user"], "payload":row["p_payload"], "created_at":"now"}
            return httpx.Response(204)
        if path.endswith("portfolio_read_browser_reports"):
            self.assertEqual(request.headers["apikey"], "sb_secret_test")
            data = json.loads(request.content)
            rows = [r for r in self.rows.values() if r["user_id"] == data["p_user"] and (not data.get("p_id") or r["id"] == data["p_id"])]
            return httpx.Response(200, json=rows)
        raise AssertionError(path)

    def test_fail_closed_and_auth(self):
        self.assertEqual(self.client.post("/research", json={"question":"test"}).status_code, 401)
        self.assertEqual(self.calls, [])
        self.assertEqual(self.client.post("/research", headers={"X-Portfolio-Session": TOKEN["X-Portfolio-Session"].replace(USER, OTHER)}, json={"question":"test"}).status_code, 401)
        self.assertEqual(self.client.get("/reports", headers=token(expires=int(time.time())-1)).status_code, 401)
        self.assertEqual(len(self.calls), 0)
        self.assertEqual(self.client.get("/docs").status_code, 404)
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(self.client.post("/research", headers=TOKEN, json={"question":"test"}).status_code, 503)

    def test_quota_stops_provider_calls(self):
        self.quota = "daily"
        self.assertEqual(self.client.post("/research", headers=TOKEN, json={"question":"test"}).status_code, 429)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.gemini_count, 0)

    def test_bounded_research_and_readback(self):
        res = self.client.post("/research", headers=TOKEN, json={"question":"test research"})
        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertEqual(len(data["sources"]), 1)
        self.assertEqual(self.gemini_count, 2)
        self.assertEqual(sum(host == "api.tavily.com" for _,host,_ in self.calls), 3)
        self.assertEqual(self.client.get("/reports/" + data["id"], headers=TOKEN).json(), data)
        self.assertTrue(self.calls[-1][2].endswith("portfolio_read_browser_reports"))
        self.assertTrue(any(path.endswith("portfolio_release_guest") for _,_,path in self.calls))

    def test_cross_guest_isolation(self):
        data = self.client.post("/research", headers=TOKEN, json={"question":"test research"}).json()
        self.assertEqual(self.client.get("/reports/" + data["id"], headers=token(OTHER)).status_code, 404)
        self.assertEqual(self.client.get("/reports", headers=token(OTHER)).json(), {"reports":[]})
        self.assertEqual(self.client.get("/reports").status_code, 401)

    def test_invalid_citation_no_report(self):
        self.answer = json.dumps({"summary":"Evidence [99].","sections":[{"title":"Findings","paragraphs":["Evidence [1]."]}]})
        self.assertEqual(self.client.post("/research", headers=TOKEN, json={"question":"test"}).status_code, 502)
        self.assertEqual(self.rows, {})
        self.assertTrue(self.calls[-1][2].endswith("portfolio_release_guest"))

    def test_long_modes_bound_calls_and_persist(self):
        for mode, count, cap in (("student",3,4500),("deep",4,7200)):
            with self.subTest(mode=mode):
                self.calls.clear()
                limits = []
                prompts = []
                original = self.handle
                def provider(request):
                    if request.url.path.endswith(":generateContent"):
                        self.calls.append((request.method,request.url.host,request.url.path))
                        data = json.loads(request.content)
                        prompt = data["contents"][0]["parts"][0]["text"]
                        limit = data["generationConfig"]["maxOutputTokens"]
                        if "Assigned section" not in prompt:
                            result = {"intent":"academic","entities":["test"],"queries":["test one","test two","test three","test four"],"outline":[{"title":f"Section {i+1}","scope":f"Unique scope {i+1}"} for i in range(count)]}
                        else:
                            i = int(re.search(r"Assigned section (\d+) of",prompt).group(1))
                            limits.append(limit)
                            prompts.append(prompt)
                            result = {"paragraphs":[f"Section {i} [1]."]}
                            if i == 1:
                                result["summary"] = "Overview [1]."
                        return httpx.Response(200,json={"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":json.dumps(result)}]}}]})
                    return original(request)
                self.handle = provider
                try:
                    response = self.client.post("/research",headers=TOKEN,json={"question":"test research","mode":mode})
                    self.assertEqual(response.status_code,200,response.text)
                    report = response.json()
                    self.assertEqual(len(limits), count)
                    self.assertLessEqual(sum(limits),cap)
                    self.assertEqual(sum(host=="generativelanguage.googleapis.com" for _,host,_ in self.calls),count+1)
                    self.assertTrue(all('"id": 1' in prompt and 'Whole outline' in prompt for prompt in prompts))
                    self.assertEqual(report["coverage"],"partial")
                    self.assertEqual(self.client.get("/reports/"+report["id"],headers=TOKEN).json(),report)
                finally:
                    self.handle = original

    def test_long_section_invalid_duplicates_and_deadline(self):
        evidence = [{"id":1,"title":"Example","url":"https://example.org","excerpt":"Evidence"}]
        calls = []
        async def fake(client,env,prompt,limit,json_output):
            i = int(re.search(r"Assigned section (\d+) of",prompt).group(1))
            calls.append(i)
            if i == 3:
                return json.dumps({"paragraphs":["Invalid [99]."]})
            return json.dumps({"summary":"Overview [1].","paragraphs":["Same sentence [1]."]})
        async def attempt(remaining):
            with patch.object(main,"gemini",side_effect=fake):
                return await main.synthesize_sections(None,ENV,"test","student","",1200,evidence,4500,"2026-12-31",asyncio.get_running_loop().time()+remaining)
        result, partial = asyncio.run(attempt(10))
        self.assertTrue(partial)
        self.assertEqual(len(calls),3)
        self.assertEqual(main.report_text(result).count("Same sentence"),1)
        self.assertNotIn("[99]",main.report_text(result))
        calls.clear()
        result, partial = asyncio.run(attempt(0))
        self.assertTrue(partial)
        self.assertEqual(calls,[])
        self.assertIn("No complete",result["summary"])

    def test_bad_mode_and_word_limit_no_quota(self):
        for data in ({"mode":"bad"},{"mode":"deep","preferred_words":9999},{"mode":"student","preferred_words":True}):
            self.assertEqual(self.client.post("/research",headers=TOKEN,json={"question":"test research",**data}).status_code,422)
        self.assertFalse(self.calls)

    def test_plan_and_source_rules(self):
        intent, entities, alternatives, subtopics, sites, queries = main.plan_queries("Research https://nexuswild.com/", json.dumps({"intent":"company","entities":["NexusWild"],"queries":["NexusWild company"]}))
        self.assertEqual(intent,"website")
        self.assertEqual(queries[0]["domain"],"nexuswild.com")
        self.assertIsNone(main.safe_source({"url":"http://127.0.0.1","content":"test"}))
        self.assertIsNone(main.safe_source({"url":"https://example.com:1234/a","content":"test"}))
        rows = [{"url":"https://nexuswild.com/article?utm_source=x","content":"NexusWild news","score":.9},{"url":"http://www.nexuswild.com/article","content":"NexusWild news","score":.8},{"url":"https://unrelated.org","content":"unrelated claims","score":.9}]
        ranked = main.rank_sources(rows,"NexusWild",["NexusWild"],[],sites,intent,6)
        self.assertEqual(len(ranked),1)
        self.assertEqual(ranked[0]["kind"],"requested website")
        self.assertTrue(main.citation_valid("A [1, 2].",2))
        self.assertFalse(main.citation_valid("A [1, 99].",2))

    def test_unknown_entity_rejects_generic_matches(self):
        q = "Verify whether the Qzvorynth-7729 Institute of Quantum Mango Cartography exists."
        intent, entities, alternatives, subtopics, sites, queries = main.plan_queries(q, json.dumps({"intent":"academic","entities":["Quantum","Mango"],"alternatives":["quantum cartography"]}))
        self.assertEqual(intent,"unknown")
        rows = [{"url":"https://example.org/article","title":"Quantum cartography","content":"Quantum mango research","score":.99}]
        self.assertEqual(main.rank_sources(rows,q,entities,alternatives,sites,intent,6),[])

    def test_insufficient_evidence_is_persisted(self):
        original = self.handle
        def empty(request):
            if request.url.host == "api.tavily.com":
                self.calls.append((request.method,request.url.host,request.url.path))
                return httpx.Response(200,json={"results":[]})
            return original(request)
        self.handle = empty
        report = self.client.post("/research",headers=TOKEN,json={"question":"unknown research"}).json()
        self.assertEqual(report["coverage"],"insufficient")
        self.assertEqual(report["source_count"],0)
        self.assertEqual(self.gemini_count,1)
        self.assertEqual(len(report["queries"]),3)
        self.assertEqual(self.client.get("/reports/"+report["id"],headers=TOKEN).json(),report)

    def test_oversize_no_quota_claim(self):
        res = self.client.post("/research", headers=TOKEN, json={"question": "x" * 3000})
        self.assertEqual(res.status_code, 413)
        self.assertEqual(len(self.calls), 0)

    def test_credentials_trim_outer_whitespace_and_reject_internal(self):
        with patch.dict(os.environ, {"SUPABASE_SECRET_KEY": " sb_secret_test\n", "GEMINI_API_KEY": "test\r\n", "TAVILY_API_KEY": "test " }):
            self.assertEqual(main.config()["SUPABASE_SECRET_KEY"], "sb_secret_test")
            self.assertEqual(self.client.get("/reports", headers=TOKEN).status_code, 200)
        with patch.dict(os.environ, {"SUPABASE_SECRET_KEY": "sb_secret_test\ninvalid"}):
            self.assertEqual(self.client.get("/reports", headers=TOKEN).status_code, 503)

    def test_guest_creation_and_renewal(self):
        first = self.client.post("/session").json()["token"]
        second = self.client.post("/session").json()["token"]
        self.assertNotEqual(first.split(".")[0], second.split(".")[0])
        headers = {"X-Portfolio-Session": "Bearer " + first}
        renewed = self.client.post("/session", headers=headers).json()["token"]
        self.assertEqual(first.split(".")[0], renewed.split(".")[0])
        self.assertEqual(self.client.get("/reports", headers=headers).status_code, 200)

if __name__ == "__main__":
    unittest.main()



