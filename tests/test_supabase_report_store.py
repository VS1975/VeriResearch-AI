"""Targeted contract checks; no external credentials required."""
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx

from backend.server.supabase_report_store import SupabaseReportStore, create_report_store
from backend.server.report_store import ReportStore


class TestSupabaseReportStore(unittest.IsolatedAsyncioTestCase):
    async def test_crud(self):
        data = {}
        def handle(request):
            self.assertEqual(request.headers["apikey"], "sb_secret_test-only")
            self.assertEqual(request.url.path, "/rest/v1/portfolio_reports")
            if request.method == "POST":
                self.assertEqual(request.headers["prefer"], "resolution=merge-duplicates,return=minimal")
                row = json.loads(request.content)
                data[row["id"]] = row["payload"]
                return httpx.Response(201)
            identifier = request.url.params.get("id", "").removeprefix("eq.")
            if request.method == "DELETE":
                value = data.pop(identifier, None)
                return httpx.Response(200, json=[{"payload": value}] if value is not None else [])
            rows = ([data[identifier]] if identifier in data else []) if identifier else list(data.values())
            return httpx.Response(200, json=[{"payload": value} for value in rows])
        store = SupabaseReportStore("https://example.supabase.co", "sb_secret_test-only", transport=httpx.MockTransport(handle))
        await store.upsert_report("report-1", {"id": "report-1"})
        self.assertEqual(await store.get_report("report-1"), {"id": "report-1"})
        self.assertEqual(await store.list_reports(), [{"id": "report-1"}])
        self.assertEqual(await store.list_reports(["missing", "report-1"]), [{"id": "report-1"}])
        self.assertTrue(await store.delete_report("report-1"))
        self.assertFalse(await store.delete_report("report-1"))

    def test_local_default_and_partial_configuration(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {}, clear=True):
            self.assertIsInstance(create_report_store(Path(tmp) / "reports.json"), ReportStore)
            os.environ["SUPABASE_URL"] = "https://example.supabase.co"
            with self.assertRaisesRegex(RuntimeError, "Configure both"):
                create_report_store(Path(tmp) / "reports.json")

    async def test_no_provider_error_leak(self):
        transport = httpx.MockTransport(lambda request: httpx.Response(403, text="private provider details"))
        store = SupabaseReportStore("https://example.supabase.co", "sb_secret_test-only", transport=transport)
        with self.assertRaisesRegex(RuntimeError, "^Report storage request failed$"):
            await store.get_report("report-1")


if __name__ == "__main__":
    unittest.main()
