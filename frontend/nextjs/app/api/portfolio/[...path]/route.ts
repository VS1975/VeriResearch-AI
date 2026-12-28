import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 100;

const accessCookie = "__Host-portfolio-access";
const refreshCookie = "__Host-portfolio-refresh";
const cookieOptions = { httpOnly: true, secure: true, sameSite: "strict" as const, path: "/" };
const reply = (detail: string, status: number) => NextResponse.json({ detail }, { status, headers: { "Cache-Control": "no-store" } });

async function session(request: NextRequest) {
  if (request.cookies.get(accessCookie)?.value)
    return NextResponse.json({ ready: true }, { headers: { "Cache-Control": "no-store" } });
  const url = process.env.NEXT_PUBLIC_PORTFOLIO_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_PORTFOLIO_SUPABASE_KEY;
  if (!url || !key) return reply("Guest access is not configured", 503);
  const refresh = request.cookies.get(refreshCookie)?.value;
  if (!refresh && request.nextUrl.searchParams.get("restore") === "1") return reply("Guest session required", 401);
  try {
    const result = await fetch(url.replace(/\/$/, "") + (refresh ? "/auth/v1/token?grant_type=refresh_token" : "/auth/v1/signup"), {
      method: "POST", headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify(refresh ? { refresh_token: refresh } : {}), cache: "no-store",
      redirect: "error", signal: AbortSignal.timeout(10000),
    });
    const data = await result.json();
    if (!result.ok || !data.access_token || !data.refresh_token || data.user?.is_anonymous !== true) {
      const response = reply(result.status === 429 ? "Guest access is temporarily busy. Please try again later." : "Guest session unavailable. Please try again.", result.status === 429 ? 429 : 503);
      if (refresh && [400, 401, 403].includes(result.status)) {
        response.cookies.set(accessCookie, "", { ...cookieOptions, maxAge: 0 });
        response.cookies.set(refreshCookie, "", { ...cookieOptions, maxAge: 0 });
      }
      return response;
    }
    const response = NextResponse.json({ ready: true }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(accessCookie, data.access_token, { ...cookieOptions, maxAge: Math.max(1, Math.min(3300, Number(data.expires_in || 3600) - 30)) });
    response.cookies.set(refreshCookie, data.refresh_token, { ...cookieOptions, maxAge: 7 * 86400 });
    return response;
  } catch {
    return reply("Guest session unavailable. Please try again.", 503);
  }
}

async function proxy(request: NextRequest, { params }: { params: { path: string[] } }) {
  const path = params.path.join("/");
  if (request.method === "POST" && request.headers.get("origin") !== request.nextUrl.origin) return reply("Forbidden", 403);
  if (request.method === "POST" && path === "session") return session(request);
  const allowed = (request.method === "POST" && path === "research") ||
    (request.method === "GET" && (path === "reports" || /^reports\/[0-9a-f-]{36}$/i.test(path)));
  if (!allowed) return NextResponse.json({ detail: "Not found" }, { status: 404 });
  const token = request.cookies.get(accessCookie)?.value;
  if (!token || token.length > 4089) return reply("Guest session required", 401);
  const auth = "Bearer " + token;
  const base = process.env.PORTFOLIO_BACKEND_URL;
  if (!base) return NextResponse.json({ detail: "Backend is not configured" }, { status: 503 });
  let body: string | undefined;
  if (request.method === "POST") {
    if (!request.headers.get("content-type")?.startsWith("application/json")) return reply("JSON required", 415);
    const reader = request.body?.getReader();
    const decoder = new TextDecoder();
    let total = 0;
    body = "";
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > 2048) { await reader.cancel(); return reply("Request too large", 413); }
        body += decoder.decode(value, { stream: true });
      }
      body += decoder.decode();
    }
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
