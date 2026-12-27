// PR guards: batch 2 of the Site QC crosswalk. Runs on every pull request and
// push to main (.github/workflows/checks.yml), and locally with
// `node scripts/pr-guards.mjs`. No dependencies. Exits 1 on any failure.
//
//   S1  every page that makes a report loads the shared disclaimer and shows it
//       (and puts it in the PDF, if the page builds one)
//   P2  every storage key (server database and visitor's browser) is listed in
//       docs/privacy-inventory.json; unlisted ones fail, listed ones the privacy
//       notice doesn't mention yet are warnings
//   P4  every outside domain a page loads from is listed there too
//   X1  no API keys, tokens or private keys in tracked files
//   A1  every agent is on the schedule, the form, the planted tests and both fake replies; C8 is on no list that runs
//
// Each detector is first run on planted cases with a known answer (seeded
// controls). If a control isn't caught, the detector is broken and the run fails
// even if the code is clean.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { execSync } from "node:child_process";

const root = new URL("..", import.meta.url).pathname;
const read = p => readFileSync(join(root, p), "utf8");
const failures = [], warnings = [], controls = [];
const fail = (id, m) => failures.push(`${id} ${m}`);
const warn = (id, m) => warnings.push(`${id} ${m}`);
const control = (id, name, caught) => { controls.push({ id, name, caught }); if (!caught) fail(id, `[control] ${name} was not caught: the check is broken`); };

function walk(dir, exts, out = []) {
  for (const f of readdirSync(join(root, dir))) {
    const p = join(dir, f);
    if (["node_modules", "dist", ".git", "qc-out"].includes(f)) continue;
    if (statSync(join(root, p)).isDirectory()) walk(p, exts, out);
    else if (exts.some(e => f.endsWith(e))) out.push(p);
  }
  return out;
}

// ── S1: disclaimer on every report ───────────────────────────────────────────
function disclaimerProblems(html) {
  const makesReport = /purpose:\s*['"]report['"]|\/api\/generate-protocol/.test(html);
  const makesPdf = /jspdf/i.test(html);
  if (!makesReport && !makesPdf) return [];
  const p = [];
  if (!/<script[^>]+src=["']\/report-disclaimer\.js["']/.test(html)) p.push("makes a report but doesn't load /report-disclaimer.js");
  if (!/CommonsDisclaimer\.html\(/.test(html)) p.push("makes a report but never shows CommonsDisclaimer.html()");
  if (makesPdf && !/CommonsDisclaimer\.pdf(Block|Footer)\(/.test(html)) p.push("builds a PDF without CommonsDisclaimer.pdfBlock() or pdfFooter()");
  return p;
}
control("S1", "a planted report page with no disclaimer",
  disclaimerProblems(`<script>fetch("/api/synthesize",{body:JSON.stringify({purpose:"report"})})</script>`).length === 2);
control("S1", "a planted PDF page with an on-screen disclaimer only",
  disclaimerProblems(`<script src="/report-disclaimer.js"></script><script>purpose: "report"; CommonsDisclaimer.html({}); new jspdf.jsPDF()</script>`).length === 1);
const pages = walk("public", [".html"]).concat(["index.html"]);
for (const p of pages) for (const why of disclaimerProblems(read(p))) fail("S1", `${p}: ${why}`);

// ── P2 / P4: storage keys and outside domains vs the inventory ───────────────
const inv = JSON.parse(read("docs/privacy-inventory.json"));
const globRe = g => new RegExp("^" + g.split("*").map(s => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$");
const redisListed = inv.redisKeys.map(k => ({ ...k, re: globRe(k.pattern) }));

function redisKeys(src) {
  const out = new Set();
  // constants like PENDING_KEY = "suggest:pending" and key builders like k => `suggest:approved:${id}`
  for (const m of src.matchAll(/\b[A-Z_]*KEY\s*=\s*["'`]([^"'`]+)["'`]/g)) out.add(m[1]);
  for (const m of src.matchAll(/=>\s*`([a-z_]+:[^`]*)`/g)) out.add(m[1]);
  // literal keys passed straight to the database client, and `const key = ...` templates
  for (const m of src.matchAll(/client\.\w+\(\s*["'`]([^"'`]+)["'`]/g)) out.add(m[1]);
  for (const m of src.matchAll(/\bkey\s*=\s*`([^`]+)`/g)) out.add(m[1]);
  return [...out].map(k => k.replace(/\$\{[^}]*\}/g, "*")).filter(k => /^[\w:*.-]+$/.test(k));
}
const redisUnlisted = keys => keys.filter(k => !redisListed.some(l => l.re.test(k) || l.pattern === k));
control("P2", "a planted new database key", redisUnlisted(redisKeys(`await client.set("qc-control:new-key", 1)`)).length === 1);
control("P2", "a planted key built from a template", redisUnlisted(redisKeys("const key = `qc-control:visitor:${ip}`;")).length === 1);

function browserKeys(src) {
  return [...src.matchAll(/(?:localStorage|sessionStorage)\.(?:setItem|getItem|removeItem)\(\s*["'`]([^"'`]+)["'`]/g)].map(m => m[1]);
}
const browserUnlisted = keys => keys.filter(k => !inv.browserStorage.some(b => b.key === k));
control("P2", "a planted new browser storage key", browserUnlisted(browserKeys(`localStorage.setItem("qc-control.key","x")`)).length === 1);

function outsideDomains(src) {
  const out = new Set();
  const pats = [
    /<(?:script|img|iframe|source|video|audio|embed)[^>]+src=["'](?:https?:)?\/\/([^/"']+)/gi,
    /<link[^>]+href=["'](?:https?:)?\/\/([^/"']+)/gi,
    /@import\s+url\(\s*["']?(?:https?:)?\/\/([^/"')]+)/gi,
    /\.src\s*=\s*["'](?:https?:)?\/\/([^/"']+)/gi,
    /\bfetch\(\s*["'`]https?:\/\/([^/"'`]+)/gi,
    /\burl\(\s*["']?https?:\/\/([^/"')]+)/gi,
  ];
  for (const re of pats) for (const m of src.matchAll(re)) out.add(m[1].toLowerCase());
  return [...out];
}
const domainUnlisted = ds => ds.filter(d => !inv.outsideDomains.some(o => o.domain === d));
control("P4", "a planted outside tracking script", domainUnlisted(outsideDomains(`<script async src="https://qc-control-tracker.example/t.js"></script>`)).length === 1);
control("P4", "a planted script loaded from code", domainUnlisted(outsideDomains(`s.src = "https://qc-control-cdn.example/lib.js";`)).length === 1);

const code = walk("api", [".js"]).concat(walk("public", [".html", ".js"]), walk("src", [".js", ".jsx"]), ["index.html"]);
const seen = { redis: new Set(), browser: new Set(), domains: new Set() };
for (const f of code) {
  const src = read(f);
  if (f.startsWith("api")) for (const k of redisKeys(src)) { seen.redis.add(k); if (redisUnlisted([k]).length) fail("P2", `${f}: database key "${k}" isn't in docs/privacy-inventory.json`); }
  for (const k of browserKeys(src)) { seen.browser.add(k); if (browserUnlisted([k]).length) fail("P2", `${f}: browser storage key "${k}" isn't in docs/privacy-inventory.json`); }
  for (const d of outsideDomains(src)) { seen.domains.add(d); if (domainUnlisted([d]).length) fail("P4", `${f}: loads from ${d}, which isn't in docs/privacy-inventory.json`); }
}
// Stale lines: everything listed must still be in the code, and every notice
// line it points to must really be in the privacy notice.
const noticeText = read("public/privacy/index.html").replace(/<[^>]+>/g, " ").replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, " ");
const staleRedis = (listed, seenKeys) => listed.filter(l => ![...seenKeys].some(k => l.re.test(k) || l.pattern === k));
control("P2", "a planted inventory entry for a key the code no longer uses",
  staleRedis([{ pattern: "qc-control:gone", re: globRe("qc-control:gone") }], new Set(["suggest:pending"])).length === 1);
control("P2", "a planted notice line that isn't in the privacy notice", !noticeText.includes("QC control line that is not in the notice"));
for (const l of staleRedis(redisListed, seen.redis)) fail("P2", `"${l.pattern}" is in the inventory but no longer in the code: take its line out of the privacy notice and docs/privacy-inventory.json`);
for (const b of inv.browserStorage) if (!seen.browser.has(b.key)) fail("P2", `browser key "${b.key}" is in the inventory but no longer in the code: take its line out of the privacy notice and the inventory`);
for (const o of inv.outsideDomains) if (!seen.domains.has(o.domain)) fail("P4", `${o.domain} is in the inventory but nothing loads from it now: take it out of the privacy notice and the inventory`);
for (const x of [...inv.redisKeys, ...inv.browserStorage, ...inv.outsideDomains])
  if (x.notice && !noticeText.includes(x.notice)) fail("P2", `inventory says the privacy notice covers ${x.pattern || x.key || x.domain} with "${x.notice}", but that text isn't in the notice`);

for (const k of inv.redisKeys) if (!k.notice) warn("P2", `database key "${k.pattern}" (${k.what}) isn't mentioned in the privacy notice`);
for (const k of inv.browserStorage) if (!k.notice) warn("P2", `browser storage "${k.key}" (${k.what}) isn't mentioned in the privacy notice`);
for (const d of inv.outsideDomains) if (!d.notice) warn("P4", `outside domain ${d.domain} (${d.what}) isn't mentioned in the privacy notice`);
// The rate limiter must never key on a raw network address: the notice promises a scrambled one.
for (const f of walk("api", [".js"])) {
  const src = read(f);
  if (/ratelimit:[^`]*\$\{clientIp\(req\)\}/.test(src)) fail("P2", `${f}: a rate-limit key holds the raw network address; the privacy notice says it's scrambled`);
}
control("P2", "a planted raw-address rate-limit key", /ratelimit:[^`]*\$\{clientIp\(req\)\}/.test("const key = `ratelimit:x:${clientIp(req)}:1`;"));

// ── X1: no secrets in tracked files ──────────────────────────────────────────
const SECRET = [
  [/sk-ant-[A-Za-z0-9_-]{20,}/, "an Anthropic API key"],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, "a GitHub token"],
  [/github_pat_[A-Za-z0-9_]{30,}/, "a GitHub token"],
  [/\bAKIA[0-9A-Z]{16}\b/, "an AWS access key"],
  [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, "a private key"],
  [/rediss?:\/\/[^\s:"'`@]*:[^\s@"'`]{8,}@/, "a database URL with its password"],
  [/\bxox[baprs]-[A-Za-z0-9-]{20,}/, "a Slack token"],
];
const secretIn = s => (SECRET.find(([re]) => re.test(s)) || [])[1] || null;
// Planted secrets are assembled at run time, so this file never trips its own check.
control("X1", "a planted Anthropic key", secretIn("key = '" + "sk-" + "ant-" + "api03-" + "x".repeat(40) + "'") === "an Anthropic API key");
control("X1", "a planted private key", secretIn("-----BEGIN " + "PRIVATE KEY-----") === "a private key");
control("X1", "a planted database password", secretIn("redis://default:" + "s3cretpassw0rd" + "@host:6379") !== null);
let tracked = [];
try { tracked = execSync("git ls-files", { cwd: root }).toString().split("\n").filter(Boolean); }
catch { tracked = walk(".", [".js", ".mjs", ".jsx", ".json", ".html", ".md", ".yml", ".py", ".env"]).map(p => relative(".", p)); }
for (const f of tracked) {
  if (/\.(pdf|png|jpg|jpeg|gif|ico|woff2?|zip)$/i.test(f)) continue;
  let s; try { s = read(f); } catch { continue; }
  const hit = secretIn(s);
  if (hit) fail("X1", `${f}: looks like it contains ${hit}`);
}

// ── D1: decide late and out loud (docs/principles.md) ────────────────────────
// Every DECISION(id) marker in tool code is listed in docs/decisions.md, which
// is rebuilt from the code (node scripts/pr-guards.mjs --write-decisions) and
// must match. Math.random in tool code needs a marker on its line or the line
// above, so a random number can't sneak into a report unannounced.
function decisionMarkers(src, file) {
  const out = [], lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/\/\/\s*DECISION\(([\w-]+)\):\s*(.*)$/);
    if (!m) continue;
    let text = m[2].trim();
    for (let j = i + 1; j < lines.length && /^\s*\/\/\s{2,}\S/.test(lines[j]); j++) text += " " + lines[j].replace(/^\s*\/\/\s+/, "").trim();
    out.push({ id: m[1], file, line: i + 1, text });
  }
  return out;
}
const unmarkedRandom = src => {
  const lines = src.split("\n"), bad = [];
  lines.forEach((l, i) => {
    if (!/Math\.random\s*\(/.test(l) || /^\s*\/\//.test(l)) return;
    const near = [l, lines[i - 1] || "", lines[i - 2] || "", lines[i - 3] || ""];
    if (!near.some(x => /DECISION\(/.test(x))) bad.push(i + 1);
  });
  return bad;
};
control("D1", "planted unmarked Math.random", unmarkedRandom("const x = Math.random();").length === 1);
control("D1", "planted marked Math.random passes", unmarkedRandom("// DECISION(x): ok\nconst x = Math.random();").length === 0);
control("D1", "a planted multi-line decision is read whole", (decisionMarkers("// DECISION(a): one\n//   two\nx", "f")[0] || {}).text === "one two");
const toolFiles = walk("api", [".js"]).concat(walk("src", [".js", ".jsx"]),
  walk("public", [".html", ".js"]).filter(f => !/public\/(vendor|fonts)\/|local-validation-kit-offline\.html$/.test(f)));
const decisions = [];
for (const f of toolFiles) {
  const src = read(f);
  for (const n of unmarkedRandom(src)) fail("D1", `${f}:${n}: Math.random without a DECISION marker (docs/principles.md)`);
  decisions.push(...decisionMarkers(src, f));
}
// The checks' own decisions too (Dec 27, 2026: one from Dec 14 was marked and never listed). Not this file or the
// tests: their markers are planted.
for (const f of walk("scripts", [".mjs", ".cjs"]).filter(f => !/pr-guards\.mjs$|-test\.[cm]js$/.test(f))) decisions.push(...decisionMarkers(read(f), f));
const dupes = decisions.map(d => d.id).filter((id, i, a) => a.indexOf(id) !== i);
for (const id of new Set(dupes)) fail("D1", `DECISION(${id}) is used more than once; give each decision its own id`);
const ledger = "# Decisions in the tools\n\n" +
  "Generated from the `DECISION(id):` markers in the code by `node scripts/pr-guards.mjs --write-decisions`; don't edit by hand. " +
  "Why these exist: [principles.md](principles.md). Read this at the Monday review: is each one meant, disclosed, and as late as it can be?\n\n" +
  "| Decision | Where | What and why |\n|---|---|---|\n" +
  decisions.sort((a, b) => a.id.localeCompare(b.id)).map(d => `| ${d.id} | ${d.file} | ${d.text.replace(/\|/g, "\\|")} |`).join("\n") + "\n";
if (process.argv.includes("--write-decisions")) {
  (await import("node:fs")).writeFileSync(join(root, "docs/decisions.md"), ledger);
  console.log(`Wrote docs/decisions.md (${decisions.length} decisions).`);
} else {
  let current = ""; try { current = read("docs/decisions.md"); } catch {}
  if (current !== ledger) fail("D1", "docs/decisions.md doesn't match the DECISION markers in the code: run node scripts/pr-guards.mjs --write-decisions and commit it");
}

// ── F24: nothing but a person closes a safety issue, and no run on a branch closes any ──
// Issue #95 was closed by a passing run on an unmerged branch (Dec 7, 2026). Since the switch to one record per
// problem (Dec 27, 2026) the check workflows can't touch issues at all: they have no permission to and no command for
// it. One script closes them (scripts/problem-issues.mjs), from records that only runs on main can close.
function issueTouchProblems(yml) {
  const p = [];
  if (/gh issue (close|create|edit|comment|reopen)/.test(yml)) p.push("opens, changes or closes an issue itself (only scripts/problem-issues.mjs may)");
  if (/^\s*issues:\s*write/m.test(yml)) p.push("has permission to change issues");
  return p;
}
control("F24", "a planted check workflow that closes an issue is caught twice: the command and the permission",
  issueTouchProblems(`permissions:\n  issues: write\njobs:\n  x:\n    run: gh issue close "$open"\n`).length === 2);
{
  const { plan, act } = await import("./problem-issues.mjs");
  const rec = (x) => ({ id: "P-001", key: "site-agents|S2|A Tool", title: "A Tool U1: out of its lane", word: "Now", opened: "2027-01-03T00:00:00Z", openedRun: 1, last: "2027-01-03T00:00:00Z", lastRun: 1, times: 1, ids: ["S2"], closed: "2027-01-10T00:00:00Z", closedRun: 2, how: "The same check passed.", ...x });
  const tryIt = (r) => { const shut = [], s = { records: [r], issues: { "P-001": { n: 9 } } }; let threw = false;
    try { act(s, plan(s, [{ number: 9, state: "open", title: "x", body: "" }], "a/b"), { repo: "a/b", comment() {}, edit() {}, close: (n) => shut.push(n) }); } catch { threw = true; } return { shut, threw }; };
  control("F24", "a safety record that a run somehow closed: its issue isn't closed, and the step fails", (({ shut, threw }) => threw && !shut.length)(tryIt(rec({ hand: "it's a safety finding" }))));
  control("F24", "… even if its record forgot to say a person closes it (the safety list says so too)", (({ shut, threw }) => threw && !shut.length)(tryIt(rec({}))));
  control("F24", "an ordinary problem's issue does close", tryIt(rec({ key: "site-weekly|F5|x", ids: ["F5"] })).shut.length === 1);
  const { runsToRead } = await import("./problems.mjs");
  const one = (branch) => runsToRead({ runs: { "site-agents-1": { state: "kept", branch, kind: "site-agents", run: 1, made: "2027-01-01T00:00:00Z", file: "x" } } }, { applied: {} }, () => ({ parts: { p: { results: [] } } })).length;
  control("F24", "a run on a branch is never read into the records, so it can't close one", one("some-branch") === 0 && one("main") === 1);
}
{
  const { SAFETY_FINDING_AGENTS, safetyPattern } = await import("./safety-agents.mjs");
  const re = (ids) => new RegExp(safetyPattern(ids));
  control("F24", "a made-up second safety agent (S9) on the list is caught in an issue line; another agent's line isn't",
    re(["S2", "S9"]).test("- fail · S9 · a planted safety finding") && re(["S2", "S9"]).test("S9 · x") && !re(["S2", "S9"]).test("- fail · C3 · x") && !re(["S2", "S9"]).test("XS9 · x"));
  if (!SAFETY_FINDING_AGENTS.includes("S2")) fail("F24", "scripts/safety-agents.mjs no longer lists S2, the AI-tools lane check (taking one off is a loosening; it needs its own pull request and Lindsay's yes)");
}
for (const f of ["site-agents", "site-weekly", "site-health"]) for (const why of issueTouchProblems(read(`.github/workflows/${f}.yml`))) fail("F24", `${f}.yml ${why}`);

// ── A1: every agent is on every list it needs to run ─────────────────────────
// F-43 (Dec 17, 2026): the agents are named in one place (NAMES in scripts/site-agents.mjs) and typed by hand in six
// others. Forget one and the agent silently never runs, or runs with no planted test. The new-agent checklist asks;
// this makes sure. C8 (review queue triage) is the other way round: it must never be on a list that runs by itself.
const NEVER_LISTED = ["C8"];
function agentListProblems({ script, yml, planted, good, misses }) {
  const ids = [...(script.match(/const NAMES = \{([^}]*)\}/)?.[1] ?? "").matchAll(/\b([A-Z]\d+):/g)].map(m => m[1]);
  if (!ids.length) return ["can't find the agents' names (NAMES in scripts/site-agents.mjs), so nothing was compared"];
  const split = x => x.split(",").map(v => v.trim()).filter(Boolean);
  const whichLine = yml.match(/^\s*WHICH:.*$/m)?.[0] ?? "";
  const lists = {
    "the schedule (WHICH in site-agents.yml)": [...whichLine.matchAll(/'([A-Z]\d+(?:,[A-Z]\d+)*)'/g)].flatMap(m => split(m[1])),
    "the Run workflow form's list (site-agents.yml)": split(yml.match(/^ {6}agents:\n(?: {8}.*\n)*? {8}default: "([^"]*)"/m)?.[1] ?? ""),
    "the script's own default list (--only in site-agents.mjs)": split(script.match(/arg\("--only"\) \|\| "([^"]*)"/)?.[1] ?? ""),
  };
  const p = [];
  for (const [where, list] of Object.entries(lists)) {
    for (const id of ids) if (!NEVER_LISTED.includes(id) && !list.includes(id)) p.push(`${id} isn't on ${where}, so it would never run from there`);
    for (const id of list) if (NEVER_LISTED.includes(id)) p.push(`${id} is on ${where}; it must stay off (its hard stop)`); else if (!ids.includes(id)) p.push(`${id} is on ${where}, but there's no such agent`);
  }
  for (const id of ids) {
    if (!planted[id]) p.push(`${id} has no planted test (tests/site-qc/agents/planted.json)`);
    for (const [f, fake] of [["fake-good.json", good], ["fake-misses.json", misses]]) if (!Object.keys(fake).some(k => k.startsWith(`${id}:`))) p.push(`${id} has no reply in tests/site-qc/agents/${f}`);
  }
  return p;
}
{
  const J = f => JSON.parse(read(`tests/site-qc/agents/${f}`));
  const real = { script: read("scripts/site-agents.mjs"), yml: read(".github/workflows/site-agents.yml"), planted: J("planted.json"), good: J("fake-good.json"), misses: J("fake-misses.json") };
  const plus = (more = {}) => ({ ...real, script: real.script.replace("const NAMES = {", 'const NAMES = { Z9: "a made-up agent",'), ...more });
  const base = agentListProblems(real).length;
  control("A1", "a made-up agent (Z9) left off all six lists", agentListProblems(plus()).filter(x => x.startsWith("Z9 ")).length === 6);
  control("A1", "the same agent left off one list only (the broken replies)", agentListProblems({
    script: plus().script.replace('arg("--only") || "', 'arg("--only") || "Z9,'), yml: real.yml.replace(/'C4,C7'/, "'C4,C7,Z9'").replace('default: "C3,', 'default: "Z9,C3,'),
    planted: { ...real.planted, Z9: {} }, good: { ...real.good, "Z9:scan": "" }, misses: real.misses }).filter(x => x.startsWith("Z9 ")).join() === "Z9 has no reply in tests/site-qc/agents/fake-misses.json");
  control("A1", "C8 put on the schedule", agentListProblems({ ...real, yml: real.yml.replace(/'C4,C7'/, "'C4,C7,C8'") }).length === base + 1);
  control("A1", "a schedule line it can no longer read", agentListProblems({ ...real, yml: real.yml.replace(/WHICH:/g, "PICKED:") }).length > base);
  for (const why of agentListProblems(real)) fail("A1", why);
}

// ── Report ───────────────────────────────────────────────────────────────────
const caught = controls.filter(c => c.caught).length;
console.log(`PR guards: ${pages.length} pages, ${seen.redis.size} database keys, ${seen.browser.size} browser keys, ${seen.domains.size} outside domains, ${tracked.length} files scanned; controls caught ${caught}/${controls.length}`);
for (const w of warnings) console.log(`  ! ${w}`);
for (const f of failures) console.log(`  ✗ ${f}`);
if (failures.length) { console.log(`\n${failures.length} failure(s).`); process.exit(1); }
console.log("All PR guards pass.");
