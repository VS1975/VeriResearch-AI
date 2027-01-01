"""Opt-in persistent report store for the serverless deployment.

Local mode continues using the existing JSON ReportStore.
"""
import os
from pathlib import Path
from typing import Any, Dict, List
from urllib.parse import urlsplit

import httpx

from .report_store import ReportStore


class SupabaseReportStore:
    def __init__(self, url: str, key: str, *, transport=None):
        parsed = urlsplit(url)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment or parsed.path not in ("", "/"):
            raise ValueError("SUPABASE_URL must be an HTTPS project origin")
        if not key.startswith("sb_secret_"):
            raise ValueError("A server-only Supabase secret key is required")
        self._url = url.rstrip("/") + "/rest/v1/portfolio_reports"
        self._headers = {"apikey": key}
        self._transport = transport

    async def _request(self, method: str, **kwargs):
        async with httpx.AsyncClient(timeout=15, transport=self._transport, follow_redirects=False) as client:
            response = await client.request(method, self._url, headers={**self._headers, **kwargs.pop("headers", {})}, **kwargs)
        if not response.is_success:
            # Do not leak provider responses or credentials through the API.
            raise RuntimeError("Report storage request failed")
        return response.json() if response.content else None

    async def list_reports(self, report_ids: List[str] | None = None) -> List[Dict[str, Any]]:
        if report_ids is not None:
            reports = [await self.get_report(report_id) for report_id in report_ids]
            return [report for report in reports if report is not None]
        result = []
        offset = 0
        while True:
            rows = await self._request("GET", params={"select": "payload", "order": "id.asc", "limit": 100, "offset": offset})
            result.extend(row["payload"] for row in rows)
            if len(rows) < 100:
                return result
            offset += 100

    async def get_report(self, report_id: str) -> Dict[str, Any] | None:
        rows = await self._request("GET", params={"id": "eq." + report_id, "select": "payload", "limit": 1})
        return rows[0]["payload"] if rows else None

    async def upsert_report(self, report_id: str, report: Dict[str, Any]) -> None:
        await self._request("POST", params={"on_conflict": "id"}, headers={"Prefer": "resolution=merge-duplicates,return=minimal"}, json={"id": report_id, "payload": report})

    async def delete_report(self, report_id: str) -> bool:
        rows = await self._request("DELETE", params={"id": "eq." + report_id}, headers={"Prefer": "return=representation"})
        return bool(rows)


def create_report_store(path: Path):
    url, key = os.getenv("SUPABASE_URL"), os.getenv("SUPABASE_SECRET_KEY")
    if not url and not key:
        return ReportStore(path)
    if not url or not key:
        raise RuntimeError("Configure both SUPABASE_URL and SUPABASE_SECRET_KEY")
    return SupabaseReportStore(url, key)
