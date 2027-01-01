"use client";
import { useEffect, useState } from "react";
import { Report, Mode, modes, modeLabel, sections, summary, words, safeLink, chunks, citationIds } from "./report";
import { downloadPdf, downloadTxt } from "./pdf";

type Item = { id:string; question:string; created_at:string };
function Citations({text, report}:{text:string;report:Report}) {
  return <>{chunks(text).map((part,i)=>{
    const ids=citationIds(part);
    return ids.length && ids.every(id=>report.sources.some(s=>s.id===id))
      ? <span key={i}>{ids.map(id=><a key={id} href={"#source-"+id} className="text-cyan-300 underline mx-0.5">[{id}]</a>)}</span>
      : <span key={i}>{part}</span>;
  })}</>;
}

export default function ServerlessResearch() {
  const [question,setQuestion]=useState("");
  const [mode,setMode]=useState<Mode>("quick");
  const [length,setLength]=useState("");
  const [report,setReport]=useState<Report|null>(null);
  const [history,setHistory]=useState<Item[]>([]);
  const [stage,setStage]=useState("");
  const [error,setError]=useState("");
  const [exporting,setExporting]=useState(false);
  const busy=Boolean(stage);
  async function api(path:string,body?:object) {
    const response=await fetch("/api/portfolio/"+path,{method:body?"POST":"GET",headers:{"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,cache:"no-store"});
    const data=await response.json();
    if(!response.ok) throw new Error(typeof data.detail==="string"?data.detail:`Request failed (HTTP ${response.status})`);
    return data;
  }
  useEffect(()=>{
    let active=true;
    api("session?restore=1",{}).then(()=>api("reports")).then(data=>{if(active)setHistory(data.reports);}).catch(()=>{});
    return()=>{active=false;};
  },[]);
  async function run(e:React.FormEvent) {
    e.preventDefault();setStage("Preparing your private guest session…");setError("");setReport(null);
    try {
      await api("session",{});
      setStage("Research running on the server: planning, searching and synthesizing evidence…");
      const result=await api("research",{question,mode,...(length?{preferred_words:Number(length)}:{})});
      setReport(result);setStage("Research saved. Refreshing report history…");
      setHistory((await api("reports")).reports);
    } catch(err){setError(err instanceof Error?err.message:"Research failed");}
    finally{setStage("");}
  }
  async function load(id:string) {
    setStage("Loading your saved report…");setError("");
    try{await api("session",{});setReport(await api("reports/"+id));}
    catch(err){setError(err instanceof Error?err.message:"Could not load report");}
    finally{setStage("");}
  }
  async function pdf() {
    if(!report)return;
    setExporting(true);setError("");
    try{await downloadPdf(report);}catch{setError("PDF export failed. TXT export is still available.");}
    finally{setExporting(false);}
  }
  return <main className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-12">
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-center justify-between border-b border-slate-800 pb-4 gap-3">
        <div><h1 className="text-2xl font-bold text-cyan-300">VeriResearch AI</h1><p className="text-sm text-slate-400">Adaptive evidence-first research</p></div>
        <span className="text-sm text-cyan-300">Free guest access</span>
      </header>
      {error&&<p role="alert" className="text-red-300 bg-red-950 p-3 rounded">{error}</p>}
      <form onSubmit={run} className="rounded-xl border border-slate-700 p-5 md:p-6 space-y-4">
        <label className="block text-lg font-semibold">Research question<textarea required minLength={3} maxLength={500} rows={3} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ask a question or enter a website to research…" className="block mt-2 w-full rounded bg-slate-800 p-3 text-base font-normal"/></label>
        <button type="button" onClick={()=>setQuestion("What does recent evidence say about the benefits and limitations of retrieval-augmented generation?")} className="text-sm text-cyan-300 underline">Use evidence-first starter</button>
        <fieldset className="space-y-2"><legend className="font-semibold">Research mode</legend>
          <div className="grid gap-2 md:grid-cols-3">{(Object.keys(modes) as Mode[]).map(key=><label key={key} className={`rounded-lg border p-3 cursor-pointer ${mode===key?"border-cyan-400 bg-cyan-950":"border-slate-700 bg-slate-900"}`}>
            <input type="radio" name="mode" value={key} checked={mode===key} onChange={()=>{setMode(key);setLength("");}} className="mr-2 accent-cyan-400"/>
            <span className="font-semibold">{modes[key].label}</span><span className="block text-sm text-slate-400 mt-1">{key==="quick"?"Concise overview":key==="student"?"Structured learning guide":"Broader evidence synthesis"} · aims for {modes[key].sources} sources</span>
          </label>)}</div>
        </fieldset>
        <label className="block text-sm">Requested words (optional, not guaranteed)<input type="number" min={modes[mode].min} max={modes[mode].max} step={1} value={length} onChange={e=>setLength(e.target.value)} placeholder="Adaptive length" className="block mt-1 rounded bg-slate-800 p-2 w-full sm:w-52"/></label>
        <p className="text-slate-400 text-sm">Up to {modes[mode].searches} searches. Length and source coverage adapt to available evidence, provider reliability and the free execution budget. Requested word counts are planning preferences, not guarantees; short or incomplete reports are possible. 3 reports per guest and 8 total per UTC day. History is private to this browser.</p>
        <button disabled={busy} className="rounded bg-cyan-600 px-5 py-2 font-semibold disabled:opacity-50">{busy?"Working…":"Research"}</button>
        {stage&&<p role="status" className="text-sm text-cyan-200">{stage}</p>}
      </form>
      {report&&<section className="rounded-xl border border-slate-700 p-5 md:p-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><h2 className="text-xl font-bold flex-1 min-w-[180px]">{report.question}</h2><div className="flex gap-3 items-center"><button disabled={exporting} type="button" onClick={pdf} className="rounded bg-cyan-600 px-3 py-2 font-semibold text-sm">{exporting?"Preparing PDF…":"Download PDF"}</button><button type="button" onClick={()=>downloadTxt(report)} className="text-cyan-300 underline text-sm">TXT</button></div></div>
        <p className="text-sm text-slate-400">{modeLabel(report.mode)} · {words(report).toLocaleString()} words · {report.sources.length} retrieved sources · {report.queries.length} searches</p>
        {report.coverage&&report.coverage!=="available"&&<p className="rounded bg-amber-950 text-amber-200 p-3">Evidence coverage: {report.coverage}. This report may omit planned sections due to limited evidence, provider errors or execution limits. Review the sources and searches below.</p>}
        {summary(report)&&<div className="space-y-2"><h3 className="font-bold text-lg">Executive summary</h3><p className="whitespace-pre-wrap leading-relaxed"><Citations text={summary(report)} report={report}/></p></div>}
        {sections(report).map((s,i)=><div className="space-y-2" key={i}><h3 className="font-bold text-lg text-cyan-100">{i+1}. {s.title}</h3>{s.paragraphs.map((p,j)=><p key={j} className="whitespace-pre-wrap leading-relaxed"><Citations text={p} report={report}/></p>)}</div>)}
        <details className="text-sm text-slate-300"><summary className="cursor-pointer font-semibold">Searches performed ({report.queries.length})</summary><ul className="list-disc pl-5 mt-2">{report.queries.map((q,i)=><li key={i}>{q}</li>)}</ul>{Boolean(report.failed_searches)&&<p>{report.failed_searches} search request(s) failed.</p>}</details>
        <h3 className="font-bold">References</h3>
        {report.sources.length===0?<p className="text-slate-400">No usable references retrieved.</p>:<ol className="space-y-3">{report.sources.map(s=><li key={s.id} id={"source-"+s.id}><a href={safeLink(s.url)} target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline">[{s.id}] {s.title}</a><p className="text-xs text-slate-400 break-all">{s.kind?s.kind+" · ":""}{s.url}</p></li>)}</ol>}
        <p className="text-xs text-slate-400">AI-assisted research. Citation references are checked against retrieved sources, not independently fact-checked.</p>
      </section>}
      <section className="space-y-2"><h2 className="text-lg font-semibold">Saved reports</h2>{history.length===0?<p className="text-slate-400">No saved reports.</p>:history.map(item=><button key={item.id} disabled={busy} onClick={()=>load(item.id)} className="w-full block rounded border border-slate-700 text-left p-3 hover:bg-slate-800">{item.question}</button>)}</section>
    </div>
  </main>;
}
