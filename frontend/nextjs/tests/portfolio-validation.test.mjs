import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const home = readFileSync(new URL("../app/(gr)/_components/HomeScreen.tsx", import.meta.url), "utf8");
const manifest = JSON.parse(readFileSync(new URL("../public/manifest.json", import.meta.url), "utf8"));

test("evidence-first starter requests source links and uncertainty", () => {
  const suggestions = home.match(/const suggestions\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(suggestions, "starter list missing");
  const starter = suggestions[1].match(/["'](Evidence-first research:[^"']+)["']/);
  assert.ok(starter, "evidence-first prompt missing");
  assert.match(starter[1], /primary sources/);
  assert.match(starter[1], /conflicting evidence/);
  assert.match(starter[1], /cite source links/);
  assert.match(starter[1], /unresolved questions/);
});

test("starter button fills and focuses the composer without submitting", () => {
  const button = home.match(/suggestions\.map\([\s\S]*?<button([\s\S]*?)<\/button>/);
  assert.ok(button, "starter button missing");
  assert.match(button[1], /type="button"/);
  assert.match(button[1], /setQuestion\(s\)/);
  assert.match(button[1], /getElementById\(['"]question['"]\)\?\.focus\(\)/);
  assert.doesNotMatch(button[1], /(?:onSubmit|\.submit|requestSubmit|handleSubmit)\s*\(/);
});

test("custom SVG is present and referenced by the app manifest", () => {
  assert.equal(manifest.name, "VeriResearch AI");
  assert.ok(manifest.icons.some((icon) => icon.src === "/veriresearch-mark.svg"));
  const svg = readFileSync(new URL("../public/veriresearch-mark.svg", import.meta.url), "utf8");
  assert.match(svg, /<svg\b/);
});
