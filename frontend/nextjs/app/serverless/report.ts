export type Source = { id: number; title: string; url: string; excerpt: string; kind?: string };
export type Section = { title: string; paragraphs: string[] };
export type Report = {
  id: string; question: string; answer?: string; summary?: string; sections?: Section[];
  queries: string[]; sources: Source[]; mode?: string; created_at?: string; word_count?: number;
  source_count?: number; coverage?: string; failed_searches?: number; preferred_words?: number;
};
export const modes = {
  quick: { label: "Quick research", min: 300, max: 600, sources: "3–6", searches: 3 },
  student: { label: "Student learning", min: 1200, max: 2000, sources: "6–10", searches: 4 },
  deep: { label: "Deep research", min: 2000, max: 3500, sources: "10–15", searches: 4 },
};
export type Mode = keyof typeof modes;
export const modeLabel = (mode?: string) => modes[mode as Mode]?.label || "Original research";
export const sections = (r: Report): Section[] => r.sections || [{ title: "Research findings", paragraphs: (r.answer || "").split(/\n\n+/).filter(Boolean) }];
export const summary = (r: Report) => r.summary || "";
export const bodyText = (r: Report) => [summary(r), ...sections(r).map(s => s.title + "\n" + s.paragraphs.join("\n\n"))].filter(Boolean).join("\n\n");
export const words = (r: Report) => r.word_count ?? bodyText(r).trim().split(/\s+/).filter(Boolean).length;
export const filename = (r: Report) => "veriresearch-" + (r.question.normalize("NFKD").replace(/[^a-zA-Z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,70).toLowerCase() || "report");
export function safeLink(url: string) {
  try { const u = new URL(url); return ["https:", "http:"].includes(u.protocol) && !u.username && !u.password ? u.href : undefined; } catch { return undefined; }
}
export const chunks = (text: string) => text.split(/(\[\d+(?:\s*,\s*\d+)*\])/g);
export const citationIds = (text: string) => /^\[\d+(?:\s*,\s*\d+)*\]$/.test(text) ? text.slice(1,-1).split(",").map(Number) : [];
