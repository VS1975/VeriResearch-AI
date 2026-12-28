"use client";

import { useState } from "react";

type Source = { id: number; title: string; url: string; excerpt: string };
type Report = { id: string; question: string; answer: string; queries: string[]; sources: Source[] };
type Item = { id: string; question: string; created_at: string };
const authUrl = process.env.NEXT_PUBLIC_PORTFOLIO_SUPABASE_URL;
const publicKey = process.env.NEXT_PUBLIC_PORTFOLIO_SUPABASE_KEY;

export default function ServerlessResearch() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [question, setQuestion] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [history, setHistory] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function api(path: string, session: string, body?: object) {
    const response = await fetch("/api/portfolio/" + path, {
      method: body ? "POST" : "GET", headers: { "X-Portfolio-Session": "Bearer " + session, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined, cache: "no-store",
    });
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Request failed (HTTP ${response.status})`);
    return data;
  }
  async function login(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      if (!authUrl || !publicKey) throw new Error("Sign-in is not configured");
      const res = await fetch(authUrl + "/auth/v1/token?grant_type=password", {
        method: "POST", headers: { apikey: publicKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }), cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data.access_token) throw new Error("Sign-in failed");
      const previous = await api("reports", data.access_token);
      setToken(data.access_token); setHistory(previous.reports);
    } catch (err) { setError(err instanceof Error ? err.message : "Sign-in failed"); }
    finally { setPassword(""); setBusy(false); }
  }
  async function run(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setReport(null);
    try {
      const result = await api("research", token, { question });
      setReport(result);
      setHistory((await api("reports", token)).reports);
    } catch (err) { setError(err instanceof Error ? err.message : "Research failed"); }
    finally { setBusy(false); }
  }
  async function load(id: string) {
    setBusy(true); setError("");
    try { setReport(await api("reports/" + id, token)); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not load report"); }
    finally { setBusy(false); }
  }
  function signOut() { setToken(""); setHistory([]); setReport(null); setQuestion(""); setError(""); }
  function download() {
    if (!report) return;
    const contents = report.answer + "\n\nSources\n" + report.sources.map(s => "[" + s.id + "] " + s.title + " — " + s.url).join("\n");
    const url = URL.createObjectURL(new Blob([contents], { type: "text/plain" }));
    const a = document.createElement("a"); a.href = url; a.download = "veriresearch-" + report.id + ".txt"; a.click(); URL.revokeObjectURL(url);
  }
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-12">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div><h1 className="text-2xl font-bold text-cyan-300">VeriResearch AI</h1><p className="text-sm text-slate-400">Secure serverless research</p></div>
          {token && <button type="button" onClick={signOut} disabled={busy} className="border border-slate-600 rounded px-3 py-2">Sign out</button>}
        </header>
        {error && <p role="alert" className="text-red-300 bg-red-950 p-3 rounded">{error}</p>}
        {!token ? <form onSubmit={login} className="max-w-md space-y-4 rounded-xl border border-slate-700 p-6">
          <h2 className="text-xl font-semibold">Sign in</h2>
          <label className="block">Email<input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} className="block w-full mt-1 rounded bg-slate-800 p-3"/></label>
          <label className="block">Password<input required type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className="block w-full mt-1 rounded bg-slate-800 p-3"/></label>
          <button disabled={busy} className="rounded bg-cyan-600 px-4 py-2 font-semibold">{busy ? "Signing in…" : "Sign in"}</button>
        </form> : <>
          <form onSubmit={run} className="rounded-xl border border-slate-700 p-6 space-y-4">
            <label className="block text-lg font-semibold">Research question<textarea required minLength={3} maxLength={500} rows={3} value={question} onChange={e => setQuestion(e.target.value)} className="block mt-2 w-full rounded bg-slate-800 p-3 text-base font-normal"/></label>
            <button type="button" onClick={() => setQuestion("What does recent evidence say about the benefits and limitations of retrieval-augmented generation?")} className="text-sm text-cyan-300 underline">Use evidence-first starter</button>
            <p className="text-slate-400 text-sm">Two web searches, up to six sources, three research requests per user per UTC day.</p>
            <button disabled={busy} className="rounded bg-cyan-600 px-4 py-2 font-semibold">{busy ? "Working…" : "Research"}</button>
          </form>
          {report && <section className="rounded-xl border border-slate-700 p-6 space-y-4">
            <div className="flex items-start justify-between gap-3"><h2 className="text-xl font-bold">{report.question}</h2><button type="button" onClick={download} className="text-cyan-300 text-sm">Download report</button></div>
            <p className="whitespace-pre-wrap leading-relaxed">{report.answer}</p>
            <h3 className="font-bold">Retrieved sources</h3>
            <ol className="space-y-2">{report.sources.map(s => <li key={s.id}><a href={s.url} target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline">[{s.id}] {s.title}</a><p className="text-xs text-slate-400 break-all">{s.url}</p></li>)}</ol>
          </section>}
          <section className="space-y-2"><h2 className="text-lg font-semibold">Saved reports</h2>{history.length === 0 ? <p className="text-slate-400">No saved reports.</p> : history.map(item => <button key={item.id} disabled={busy} onClick={() => load(item.id)} className="w-full block rounded border border-slate-700 text-left p-3 hover:bg-slate-800">{item.question}</button>)}</section>
        </>}
      </div>
    </main>
  );
}
