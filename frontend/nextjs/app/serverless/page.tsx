"use client";

import { useEffect, useState } from "react";

type Source = { id: number; title: string; url: string; excerpt: string };
type Report = { id: string; question: string; answer: string; queries: string[]; sources: Source[] };
type Item = { id: string; question: string; created_at: string };

export default function ServerlessResearch() {
  const [question, setQuestion] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [history, setHistory] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function api(path: string, body?: object) {
    const response = await fetch("/api/portfolio/" + path, {
      method: body ? "POST" : "GET", headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined, cache: "no-store",
    });
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Request failed (HTTP ${response.status})`);
    return data;
  }
  useEffect(() => {
    let active = true;
    // Only restore existing sessions on page load; create a guest on first research.
    api("session?restore=1", {}).then(() => api("reports")).then(data => { if (active) setHistory(data.reports); }).catch(() => {});
    return () => { active = false; };
  }, []);
  async function run(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setReport(null);
    try {
      await api("session", {});
      const result = await api("research", { question });
      setReport(result);
      setHistory((await api("reports")).reports);
    } catch (err) { setError(err instanceof Error ? err.message : "Research failed"); }
    finally { setBusy(false); }
  }
  async function load(id: string) {
    setBusy(true); setError("");
    try { await api("session", {}); setReport(await api("reports/" + id)); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not load report"); }
    finally { setBusy(false); }
  }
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
          <span className="text-sm text-cyan-300">Free guest access</span>
        </header>
        {error && <p role="alert" className="text-red-300 bg-red-950 p-3 rounded">{error}</p>}
        <>
          <form onSubmit={run} className="rounded-xl border border-slate-700 p-6 space-y-4">
            <label className="block text-lg font-semibold">Research question<textarea required minLength={3} maxLength={500} rows={3} value={question} onChange={e => setQuestion(e.target.value)} className="block mt-2 w-full rounded bg-slate-800 p-3 text-base font-normal"/></label>
            <button type="button" onClick={() => setQuestion("What does recent evidence say about the benefits and limitations of retrieval-augmented generation?")} className="text-sm text-cyan-300 underline">Use evidence-first starter</button>
            <p className="text-slate-400 text-sm">Two web searches, up to six sources, 3 per guest and 8 total per UTC day. History is private to this browser.</p>
            <button disabled={busy} className="rounded bg-cyan-600 px-4 py-2 font-semibold">{busy ? "Working…" : "Research"}</button>
          </form>
          {report && <section className="rounded-xl border border-slate-700 p-6 space-y-4">
            <div className="flex items-start justify-between gap-3"><h2 className="text-xl font-bold">{report.question}</h2><button type="button" onClick={download} className="text-cyan-300 text-sm">Download report</button></div>
            <p className="whitespace-pre-wrap leading-relaxed">{report.answer}</p>
            <h3 className="font-bold">Retrieved sources</h3>
            <ol className="space-y-2">{report.sources.map(s => <li key={s.id}><a href={s.url} target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline">[{s.id}] {s.title}</a><p className="text-xs text-slate-400 break-all">{s.url}</p></li>)}</ol>
          </section>}
          <section className="space-y-2"><h2 className="text-lg font-semibold">Saved reports</h2>{history.length === 0 ? <p className="text-slate-400">No saved reports.</p> : history.map(item => <button key={item.id} disabled={busy} onClick={() => load(item.id)} className="w-full block rounded border border-slate-700 text-left p-3 hover:bg-slate-800">{item.question}</button>)}</section>
        </>
      </div>
    </main>
  );
}
