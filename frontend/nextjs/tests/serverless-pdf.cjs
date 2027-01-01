// Offline PDF regression: real selectable-text PDF generated from synthetic fixture, no AI calls.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file,"utf8"), {compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true,target:ts.ScriptTarget.ES2020}}).outputText,file);
const {pdfDefinition} = require("../app/serverless/pdf.ts");
const pdfMake = require("pdfmake/build/pdfmake");
pdfMake.addVirtualFileSystem(require("pdfmake/build/vfs_fonts"));
const report = {id:"fixture",question:"Research fixture — résumé, café, α",mode:"student",created_at:"2026-12-30T00:00:00Z",summary:"Synthetic export verification [1].",sections:Array.from({length:9},(_,i)=>({title:"Section "+(i+1),paragraphs:Array.from({length:5},()=>("Synthetic evidence, pagination and selectable text. ".repeat(8)+" [1]."))})),queries:["fixture query"],sources:[{id:1,title:"Example reference",url:"https://example.org/research",excerpt:"Fixture."}]};
const original=JSON.stringify(report);
const def=pdfDefinition(report);
assert.equal(def.pageSize,"A4");
assert.equal(def.content.find(x=>x.toc).toc.title.text,"Contents");
assert.equal(def.content.find(x=>x.stack).stack[1].link,"https://example.org/research");
pdfMake.createPdf(def).getBuffer(buffer=>{
  assert.ok(buffer.length>10000);
  assert.equal(JSON.stringify(report),original,"PDF export must not mutate the React report");
  assert.equal(buffer.subarray(0,4).toString(),"%PDF");
  if(process.env.PDF_TEST_OUTPUT)fs.writeFileSync(process.env.PDF_TEST_OUTPUT,buffer);
  console.log("PDF generation, table of contents and reference links passed ("+buffer.length+" bytes)");
});
