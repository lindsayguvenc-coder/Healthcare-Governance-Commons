// F-63 (Lindsay, Dec 14, 2026): a new agent gets the new-agent checklist whatever the ask was called. Caught by what
// changed in the code, not by the words of the request: a pull request that adds an agent to the agents script's name
// list (NAMES in scripts/site-agents.mjs) or adds a schedule (a cron line) to any workflow fails unless its description
// carries the checklist (docs/new-agent-checklist.md) with every line marked: [x] done, or "n/a" with the reason.
// A hard stop over trust: the read-first page points to the checklist, and this makes sure it was used.
//
// Run by .github/workflows/checks.yml on every pull request (opened, pushed to, or its description edited), with
//   BASE_SHA  the commit the pull request goes into (fetched first)
//   PR_BODY   the pull request's description
// Off a pull request it runs only its planted controls. Exit 1 on a failure or a missed control.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";

/** The agent ids in NAMES. */
export const agentIds = (src) => [...(src.match(/const NAMES = \{([^}]*)\}/)?.[1] ?? "").matchAll(/\b([A-Z]\d+):/g)].map((m) => m[1]);
/** Every cron line in a set of workflow files, as "file: cron". */
export const crons = (files) => Object.entries(files).flatMap(([f, y]) => [...y.matchAll(/^\s*-\s*cron:\s*"([^"]+)"/gm)].map((m) => `${f}: ${m[1]}`));
/** What a pull request adds: new agent ids and new schedules. */
export function added(base, head) {
  const was = new Set(agentIds(base.agents)), wasCron = new Set(crons(base.workflows));
  return { agents: agentIds(head.agents).filter((a) => !was.has(a)), schedules: crons(head.workflows).filter((c) => !wasCron.has(c)) };
}
/** Problems with the checklist in a description, or [] when it's there and every line is marked. */
export function checklistProblems(body) {
  const b = String(body ?? "");
  const p = [];
  for (const h of ["## Its rules", "## Safety", "## Its tests", "## Before it counts"]) if (!b.includes(h)) p.push(`the checklist's "${h.slice(3)}" part is missing`);
  const open = b.split("\n").filter((l) => /^\s*- \[ \]/.test(l) && !/\bn\/a\b/i.test(l));
  if (open.length) p.push(`${open.length} line${open.length === 1 ? " isn't" : "s aren't"} marked ([x], or "n/a" with the reason): ${open.slice(0, 3).map((l) => l.trim().slice(6, 60)).join("; ")}${open.length > 3 ? "; …" : ""}`);
  return p;
}

const controls = [];
const control = (name, caught) => controls.push({ name, caught });
{ // planted controls, every run
  const NAMES = (ids) => `const NAMES = { ${ids.map((i) => `${i}: "x"`).join(", ")} };`;
  const a = added({ agents: NAMES(["C3", "S2"]), workflows: { "w.yml": '    - cron: "1 2 * * 0"' } },
    { agents: NAMES(["C3", "S2", "C9"]), workflows: { "w.yml": '    - cron: "1 2 * * 0"\n    - cron: "5 6 * * 1"' } });
  control("a made-up new agent (C9) is seen", a.agents.join() === "C9");
  control("a new schedule is seen; the old one isn't", a.schedules.length === 1 && a.schedules[0] === "w.yml: 5 6 * * 1");
  control("a description with no checklist fails", checklistProblems("Adds a weekly checker.").length >= 4);
  const full = "## Its rules\n- [x] one\n## Safety\n- [ ] n/a: reads no patient text\n## Its tests\n- [x] two\n## Before it counts\n- [x] three";
  control("a full checklist, every line marked or n/a with why, passes", checklistProblems(full).length === 0);
  control("an unmarked line fails", checklistProblems(full.replace("- [x] two", "- [ ] two")).length === 1);
}

const bad = [];
const base = process.env.BASE_SHA;
if (base) {
  const show = (f) => { try { return execFileSync("git", ["show", `${base}:${f}`], { encoding: "utf8" }); } catch { return ""; } };
  const wfDir = ".github/workflows";
  const headWf = Object.fromEntries(readdirSync(wfDir).filter((f) => /\.ya?ml$/.test(f)).map((f) => [f, readFileSync(`${wfDir}/${f}`, "utf8")]));
  const baseWf = Object.fromEntries(Object.keys(headWf).map((f) => [f, show(`${wfDir}/${f}`)]));
  const a = added({ agents: show("scripts/site-agents.mjs"), workflows: baseWf }, { agents: readFileSync("scripts/site-agents.mjs", "utf8"), workflows: headWf });
  if (a.agents.length || a.schedules.length) {
    const what = [...a.agents.map((x) => `agent ${x}`), ...a.schedules.map((x) => `schedule ${x}`)].join(", ");
    const p = checklistProblems(process.env.PR_BODY);
    if (p.length) bad.push(`This pull request adds ${what}, so its description needs the new-agent checklist (docs/new-agent-checklist.md), every line marked. ${p.join("; ")}.`);
    else console.log(`Adds ${what}; the checklist is in the description, every line marked.`);
  } else console.log("No new agent or schedule.");
} else console.log("Not a pull request: planted controls only.");

for (const c of controls) if (!c.caught) bad.push(`[control] ${c.name} was not caught: the guard is broken`);
console.log(`New-agent guard: controls caught ${controls.filter((c) => c.caught).length}/${controls.length}`);
for (const b of bad) console.log(`::error::${b}`);
process.exit(bad.length ? 1 : 0);
