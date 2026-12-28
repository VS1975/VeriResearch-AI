import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 100;

const accessCookie = "__Host-portfolio-guest";
const cookieOptions = { httpOnly: true, secure: true, sameSite: "strict" as const, path: "/" };
const reply = (detail: string, status: number) => NextResponse.json({ detail }, { status, headers: { "Cache-Control": "no-store" } });

// Vercel injects the short-lived workload identity into the server invocation.
// Forward it only to this project's verified backend origin; never to the browser.
function backendConnection(request: NextRequest) {
  const base = process.env.PORTFOLIO_BACKEND_URL?.replace(/\/$/, "");
  const allowed = new Set([
    "https://veriresearch-ai-api-varun-ffba.vercel.app",
    "https://veriresearch-ai-api.vercel.app",
  ]);
  const oidc = request.headers.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN;
  if (!base || !allowed.has(base) || !oidc) return null;
  return { base, headers: { "x-vercel-trusted-oidc-idp-token": oidc } };
}

async function session(request: NextRequest) {
  const token = request.cookies.get(accessCookie)?.value;
  if (!token && request.nextUrl.searchParams.get("restore") === "1") return reply("Guest session required", 401);
  const connection = backendConnection(request);
  if (!connection) return reply("Backend workload identity or origin is not configured", 503);
  try {
    const result = await fetch(connection.base + "/session", {
      method: "POST", headers: { ...connection.headers, "Content-Type": "application/json", ...(token ? { "X-Portfolio-Session": "Bearer " + token } : {}) }, body: "{}",
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (!result.ok) {
      const isJson = result.headers.get("content-type")?.includes("application/json") === true;
      console.warn("Guest backend session HTTP", result.status, isJson ? "json" : "non-json");
      const error = isJson ? await result.json().catch(() => null) : null;
      const expired = result.status === 401 && error?.detail === "Invalid or expired guest session";
      const response = reply(expired ? "Guest session expired. Please try again." : `Guest session unavailable (backend HTTP ${result.status}).`, expired ? 401 : 503);
      if (expired) response.cookies.set(accessCookie, "", { ...cookieOptions, maxAge: 0 });
      return response;
    }
    const data = await result.json();
    if (typeof data.token !== "string" || !/^[0-9a-f-]{36}\.[0-9]+\.[0-9a-f]{64}$/.test(data.token)) {
      console.warn("Guest backend session response invalid");
      return reply("Guest session unavailable (invalid backend response).", 503);
    }
    const response = NextResponse.json({ ready: true }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(accessCookie, data.token, { ...cookieOptions, maxAge: 30 * 86400 });
    return response;
  } catch (error) {
    console.warn("Guest backend session connection failed", error instanceof Error ? error.name : "unknown");
    return reply("Guest session unavailable (backend connection failed).", 503);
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
  if (!token || token.length > 153) return reply("Guest session required", 401);
  const auth = "Bearer " + token;
  const connection = backendConnection(request);
  if (!connection) return reply("Backend workload identity or origin is not configured", 503);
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
    const result = await fetch(connection.base + "/" + path, {
      method: request.method, body, headers: { ...connection.headers, "X-Portfolio-Session": auth, "Content-Type": "application/json" },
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
