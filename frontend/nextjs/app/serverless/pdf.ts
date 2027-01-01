import { Report, bodyText, chunks, citationIds, filename, modeLabel, safeLink, sections, summary, words } from "./report";

export function pdfDefinition(r: Report) {
  const navy = "#0f2340", cyan = "#087c98", grey = "#526178";
  const inline = (s: string) => chunks(s).flatMap(part => {
    const ids = citationIds(part);
    return ids.length && ids.every(id => r.sources.some(source => source.id === id))
      ? ids.map(id => ({ text: "[" + id + "]", color: cyan, linkToDestination: "ref-" + id }))
      : [{ text: part }];
  });
  const longer = words(r) > 900;
  const generated = r.created_at ? new Date(r.created_at).toLocaleDateString("en-GB", {timeZone:"UTC", day:"numeric",month:"long",year:"numeric"}) : "Date not recorded";
  return {
    pageSize:"A4", pageMargins:[48,60,48,54],
    info:{title:r.question,author:"VeriResearch AI",subject:modeLabel(r.mode)},
    defaultStyle:{font:"Roboto",fontSize:11,color:navy,lineHeight:1.25},
    styles:{
      brand:{fontSize:17,bold:true,color:cyan}, coverTitle:{fontSize:28,bold:true,color:navy,margin:[0,24,0,20]},
      heading:{fontSize:15,bold:true,color:navy,margin:[0,16,0,8]}, paragraph:{margin:[0,0,0,9]},
      muted:{color:grey,fontSize:10}, reference:{fontSize:10,margin:[0,0,0,10]},
    },
    header:(page:number) => page === 1 ? null : {text:"VERIRESEARCH AI  /  RESEARCH REPORT",fontSize:9,color:cyan,margin:[48,24,48,0]},
    footer:(page:number,total:number) => ({columns:[{text:"AI-assisted research · verify important claims",color:grey},{text:page+" / "+total,alignment:"right",color:grey}],fontSize:9,margin:[48,16,48,0]}),
    content:[
      {text:"VeriResearch AI",style:"brand",margin:[0,50,0,0]},
      {text:"EVIDENCE-BASED RESEARCH REPORT",fontSize:10,color:grey,margin:[0,12,0,0]},
      {text:r.question,style:"coverTitle"},
      {text:modeLabel(r.mode)+"  |  "+generated,style:"muted"},
      {text:words(r)+" words · "+r.sources.length+" retrieved sources",margin:[0,10,0,28]},
      {text:"AI-assisted research disclosure",bold:true,margin:[0,18,0,6]},
      {text:"Generated using AI-assisted research and retrieved web evidence. Citation numbers identify retrieved sources, not independent fact verification. Coverage may be incomplete. Check the original sources before relying on findings.",style:"muted",pageBreak:"after"},
      ...(longer?[{toc:{title:{text:"Contents",style:"heading"}},pageBreak:"after"}]:[]),
      ...(summary(r)?[{text:"Executive summary",style:"heading",tocItem:longer},{text:inline(summary(r)),style:"paragraph"}]:[]),
      ...sections(r).flatMap((s,i)=>[{text:(i+1)+". "+s.title,style:"heading",tocItem:longer},...s.paragraphs.map(p=>({text:inline(p),style:"paragraph"}))]),
      ...(r.coverage && r.coverage!=="available"?[{text:"Evidence coverage: "+r.coverage,style:"heading"},{text:"Results may be incomplete because of limited evidence, provider limits or execution deadlines.",style:"muted"}]:[]),
      {text:"Search queries",style:"heading",tocItem:longer},
      {ul:r.queries.length?r.queries.map(q=>({text:q})):[{text:"No recorded queries"}],style:"paragraph"},
      {text:"References",style:"heading",tocItem:longer},
      ...r.sources.map(s=>({stack:[{text:"["+s.id+"] "+s.title,bold:true,id:"ref-"+s.id},{text:s.url,link:safeLink(s.url),color:cyan,decoration:"underline"},{text:s.kind||"Retrieved source",style:"muted"}],style:"reference"})),
      ...(!r.sources.length?[{text:"No usable references retrieved.",style:"muted"}]:[]),
    ],
  };
}
export async function downloadPdf(r: Report) {
  const [{default:pdfMake}, fonts] = await Promise.all([import("pdfmake/build/pdfmake"), import("pdfmake/build/vfs_fonts")]);
  pdfMake.addVirtualFileSystem(fonts.default || fonts);
  pdfMake.createPdf(pdfDefinition(r)).download(filename(r)+".pdf");
}
export function downloadTxt(r: Report) {
  const contents = r.question+"\n\n"+bodyText(r)+"\n\nSources\n"+r.sources.map(s=>"["+s.id+"] "+s.title+" — "+s.url).join("\n");
  const url=URL.createObjectURL(new Blob([contents],{type:"text/plain;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=filename(r)+".txt";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
