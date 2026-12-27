// What the pages show as paused, and proof that a tool named as using no AI uses none (Dec 27, 2026).
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const root = join(__dirname, ".."), file = require.resolve(join(root, "api/_pause.js"));
let failed = 0;
const check = (n, ok) => { console.log(`${ok ? "ok  " : "FAIL"} ${n}`); if (!ok) failed++; };
const load = (env) => { if (env === undefined) delete process.env.REPORTS_PAUSED; else process.env.REPORTS_PAUSED = env; delete require.cache[file]; return require(file); };
let p = load();
if (p.aiPaused()) {
  check("AI paused: the tools that use it show as paused", ["roi", "transition"].every((t) => p.shownPaused().includes(t)));
  check("AI paused: the rule-based protocol generator doesn't", !p.shownPaused().includes("vpg"));
}
check("a tool paused by name is always shown as paused", p.pausedTools().every((t) => p.shownPaused().includes(t)));
p = load("all"); check("the emergency switch still pauses everything, this one included", p.shownPaused().length === p.TOOLS.length && p.isPaused("vpg"));
p = load("vpg"); check("… and can pause it by name", p.shownPaused().includes("vpg"));
p = load();
// Every file a no-AI tool runs, followed from its page and its route: none may reach an AI.
const RUNS = { vpg: ["public/validation-protocol/index.html", "api/generate-protocol.js", "api/vpg-engines.js"] };
const AI = /anthropic|_relay|_gate|\/api\/synthesize|\/api\/suggest|https?\.request|messages\s*:\s*\[/i;
const reach = (starts, read) => { const seen = new Set(), todo = [...starts]; while (todo.length) { const f = todo.pop(); if (seen.has(f)) continue; seen.add(f);
  for (const m of read(f).matchAll(/require\(["']\.\/([\w-]+\.js)["']\)/g)) todo.push(`api/${m[1]}`); } return [...seen]; };
const code = (s) => s.replace(/^\s*(\/\/|<!--).*$/gm, "");
const users = (starts, read) => reach(starts, read).filter((f) => AI.test(code(read(f))) || (f.startsWith("api/") && /\bfetch\s*\(/.test(code(read(f)))));
const disk = (f) => readFileSync(join(root, f), "utf8");
const plant = { "api/a.js": 'require("./_b.js")', "api/_b.js": 'require("./_relay.js")', "api/_relay.js": "" };
check("planted: an AI call two files down is caught", users(["api/a.js"], (f) => plant[f]).length === 1);
for (const t of p.NO_AI) { check(`${t}: its files are listed here`, Boolean(RUNS[t])); const u = users(RUNS[t] ?? [], disk); check(`${t}: none of its ${reach(RUNS[t] ?? [], disk).length} files reaches an AI${u.length ? ` (${u.join(", ")})` : ""}`, u.length === 0); }
console.log(failed ? `\n${failed} failed` : "\nAll pass."); process.exit(failed ? 1 : 0);
