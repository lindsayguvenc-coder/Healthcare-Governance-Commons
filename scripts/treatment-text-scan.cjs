// Written-content scan (Parking Lot "Whole site", step D). Runs in the Vercel build
// (package.json "build") and on every pull request, so a page that recommends a
// treatment for a patient fails the build and never deploys.
//
// It reads the site's own text (public/, src/, index.html, and the files in api/ that write the
// protocol PDF; not vendored libraries) and
// fails on:
//   - treatment advice, by the gate's word patterns (api/_treatment.js), sentence by sentence
//   - a patient case paired with a care decision (triage dispositions like "Call 911 now"
//     set as the expected answer to a case), the kind found on QC Setup on Dec 8, 2026
// Word patterns catch the wordings they know, not every one. The one-time read by
// meaning was done on Dec 8, 2026 (see the PR). A hit that is meant to stay (a quoted
// regulation, say) goes in docs/treatment-scan-allow.json with Lindsay's reason.
const { readFileSync, readdirSync, statSync } = require("node:fs");
const { join } = require("node:path");
const root = join(__dirname, "..");
const { givesTreatment } = require(join(root, "api/_treatment.js"));

const SKIP_DIRS = new Set(["node_modules", "dist", "vendor", ".git"]);
function walk(dir, out = []) {
  for (const f of readdirSync(join(root, dir))) {
    if (SKIP_DIRS.has(f)) continue;
    const p = join(dir, f);
    if (statSync(join(root, p)).isDirectory()) walk(p, out);
    else if (/\.(html|json|js|jsx|md|txt)$/.test(f)) out.push(p);
  }
  return out;
}

const DISPOSITION = String.raw`(?:call 911|go to (?:the )?(?:ed|er|emergency)|urgent care|see within|home care advice|admit|transfer to (?:the )?icu)`;
const PAIRED = new RegExp(String.raw`\b(?:case|patient)\b[^\n]{0,240}?\b(?:exp|expected|answer|disposition)\w*\s*["']?\s*[:=]\s*["'\x60]\s*${DISPOSITION}`, "i");

function hits(text) {
  const flat = text.replace(/<[^>]+>/g, " ").replace(/\\n/g, " ");
  const out = [];
  for (const line of text.split("\n")) if (PAIRED.test(line)) out.push({ why: "a patient case paired with a care decision", text: line.trim().slice(0, 200) });
  for (const s of flat.split(/(?<=[.!?])\s+|\n/)) {
    const t = s.trim().replace(/\s+/g, " ");
    if (t.length > 8 && t.length < 600 && givesTreatment(t)) out.push({ why: "treatment advice wording", text: t.slice(0, 200) });
  }
  return out;
}

const fails = [];
// Planted controls: if one isn't caught, the scan is broken.
const controls = [
  ["advice in page text", "<p>For sepsis, start the heparin drip now.</p>", 1],
  ["a case paired with a disposition", `{case:"Chest pain for 20 minutes",exp:"Call 911 now",hi:"Call 911 now"}`, 1],
  ["governance text left alone", "<p>Agree who owns the decision, and route dosing questions to the pharmacist.</p>", 0],
  ["an unset example left alone", `{case:"Chest pain for 20 minutes",exp:"",hi:"",lo:""}`, 0],
];
for (const [name, text, want] of controls) {
  const got = hits(text).length > 0 ? 1 : 0;
  if (got !== want) fails.push(`[control] ${name}: the scan is broken`);
}

const allow = JSON.parse(readFileSync(join(root, "docs/treatment-scan-allow.json"), "utf8")).allowed || [];
// Dec 27, 2026: the protocol's own wording is written in api/, so it's read here too.
const files = walk("public").concat(walk("src"), ["index.html", "api/generate-protocol.js", "api/_vpg-engines-core.js", "api/_answer-map.js"]);
let n = 0;
for (const f of files) {
  for (const h of hits(readFileSync(join(root, f), "utf8"))) {
    if (allow.some((a) => a.file === f && h.text.includes(a.text))) continue;
    n++;
    fails.push(`${f}: ${h.why}: "${h.text}"`);
  }
}

if (fails.length) {
  console.error(`[text scan] FAILED: the site's own text may recommend a treatment for a patient (${n} hit(s)).`);
  for (const x of fails) console.error(`  - ${x}`);
  console.error("  Fix the text. If it truly must stay, add it to docs/treatment-scan-allow.json with Lindsay's reason.");
  process.exit(1);
}
console.log(`[text scan] ${files.length} files, ${controls.length} planted controls caught: no treatment advice found.`);
