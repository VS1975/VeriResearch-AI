import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 100;

async function proxy(request: NextRequest, { params }: { params: { path: string[] } }) {
  const path = params.path.join("/");
  const allowed = (request.method === "POST" && path === "research") ||
    (request.method === "GET" && (path === "reports" || /^reports\/[0-9a-f-]{36}$/i.test(path)));
  if (!allowed) return NextResponse.json({ detail: "Not found" }, { status: 404 });
  const auth = request.headers.get("x-portfolio-session") || request.headers.get("authorization");
  if (!auth || !auth.startsWith("Bearer ") || auth.length > 4096)
    return NextResponse.json({ detail: "Sign in required" }, { status: 401 });
  const base = process.env.PORTFOLIO_BACKEND_URL;
  if (!base) return NextResponse.json({ detail: "Backend is not configured" }, { status: 503 });
  let body: string | undefined;
  if (request.method === "POST") {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > 2048)
      return NextResponse.json({ detail: "Request too large" }, { status: 413 });
    body = text;
  }
  try {
    const result = await fetch(base.replace(/\/$/, "") + "/" + path, {
      method: request.method, body, headers: { "X-Portfolio-Session": auth, "Content-Type": "application/json" },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(95000),
    });
    if (!result.headers.get("content-type")?.includes("application/json"))
      return NextResponse.json({ detail: "Backend is unavailable or protected" }, { status: 503 });
    const payload = await result.json();
    if (!result.ok && typeof payload.detail !== "string") {
      console.warn("Portfolio backend rejected request", result.status);
      return NextResponse.json({ detail: `Backend request rejected (HTTP ${result.status})` }, { status: result.status, headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json(payload, { status: result.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ detail: "Backend unavailable or timed out" }, { status: 502 });
  }
}
export const GET = proxy;
export const POST = proxy;
