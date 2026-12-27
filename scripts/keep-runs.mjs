// Keeps every Site QC run's results for good (risk standard, decision 10; Lindsay, Dec 27, 2026).
//
// GitHub deletes a run's download after 90 days (daily) or 180 (weekly, agents). The repeat rules look back a year, and
// the old bunched issues can only be split into one record per problem from these files. So each run's results are
// copied to the qc-records branch, which nothing deletes. The first downloads go on Feb 13, 2027.
//
//   node scripts/keep-runs.mjs save <records folder>   copy every run that isn't kept yet, then read each copy back
//   node scripts/keep-runs.mjs check                   fail if a run has waited more than a week to be kept
//
// - Results only: which check, pass or fail, and the detail line. The screenshots, the replay and the AI answers the
//   lane check saves are left behind.
// - Each time it looks at every download GitHub still has, not only the newest, so a time it failed or never ran is
//   made up on the next one.
// - A kept file is never written over.
// - A run it can't read isn't marked as kept, and the step fails, so it's tried again and it's never silent.
// - A download GitHub deleted before it was kept is written down as lost.
// The issues are the record of what was said at the time. This is the record of what was found.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const FILES = {
  "site-health": ["site-health.json"],
  "site-weekly": ["site-weekly.json", "site-browser.json"],
  "site-agents": ["site-agents.json"],
};
export const WAIT_DAYS = 7;
const NAME = /^(site-health|site-weekly|site-agents)-(\d+)$/;
const DAY = 86_400_000;

/** The run downloads this keeps, oldest first. Anything else (the page tops, other workflows) isn't a run's results. */
export function runsOf(artifacts) {
  return artifacts.flatMap((a) => {
    const m = NAME.exec(a.name);
    return m ? [{ id: a.id, key: a.name, kind: m[1], run: Number(m[2]), made: a.created_at, gone: a.expired === true,
      branch: a.workflow_run?.head_branch ?? null, commit: a.workflow_run?.head_sha ?? null }] : [];
  }).sort((a, b) => a.made.localeCompare(b.made) || a.run - b.run);
}

export const notKept = (runs, index) => runs.filter((r) => !index.runs[r.key]);

/** Runs that have waited too long. Lost ones are in the index already, so they don't ring twice. */
export const waiting = (runs, index, now) => notKept(runs, index).filter((r) => now - Date.parse(r.made) > WAIT_DAYS * DAY);

/** One results file, checked and cut down to what a record needs. Throws if it isn't a results file. */
export function results(text, name) {
  const d = JSON.parse(text);
  if (!d || !Array.isArray(d.results)) throw new Error(`${name} has no results list`);
  const out = d.results.map((r, i) => {
    if (!r || typeof r.id !== "string" || typeof r.check !== "string") throw new Error(`${name}, result ${i + 1}: no check id or name`);
    const level = r.level ?? (r.ok === true ? "ok" : r.ok === false ? "fail" : null);
    if (!["ok", "warn", "fail"].includes(level)) throw new Error(`${name}, result ${i + 1}: can't tell if it passed`);
    return { id: r.id, check: r.check, kind: r.kind === "control" ? "control" : "check", level, detail: String(r.detail ?? "") };
  });
  return { agent: d.agent ?? null, time: d.time ?? null, ...(d.fake !== undefined ? { fake: Boolean(d.fake) } : {}), skipped: d.skipped ?? [], results: out };
}

export const pathOf = (r) => `runs/${r.made.slice(0, 4)}/${r.key}.json`;
const sha = (t) => createHash("sha256").update(t).digest("hex");

/** Keeps what isn't kept. `open(run)` gives { "site-health.json": text, … } for the files in that run's download. */
export function save(dir, artifacts, open) {
  const indexFile = join(dir, "index.json");
  const index = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, "utf8")) : { about: "Every Site QC run kept here, by scripts/keep-runs.mjs on main.", runs: {} };
  const did = { kept: [], empty: [], lost: [], problems: [] };
  for (const r of notKept(runsOf(artifacts), index)) {
    const base = { run: r.run, kind: r.kind, made: r.made, branch: r.branch, commit: r.commit };
    if (r.gone) { index.runs[r.key] = { ...base, state: "lost", why: "GitHub deleted the download before it was kept" }; did.lost.push(r.key); continue; }
    try {
      const files = open(r);
      const have = FILES[r.kind].filter((f) => files[f] !== undefined);
      // A key check, or a checker that stopped before it wrote anything: there is nothing to keep, and it says so.
      if (!have.length) { index.runs[r.key] = { ...base, state: "empty", why: "the download has no results file in it" }; did.empty.push(r.key); continue; }
      const parts = Object.fromEntries(have.map((f) => [f, results(files[f], f)]));
      const missing = FILES[r.kind].filter((f) => !have.includes(f));
      const text = JSON.stringify({ ...base, ...(missing.length ? { missing } : {}), parts }, null, 1) + "\n";
      const path = join(dir, pathOf(r));
      if (existsSync(path) && readFileSync(path, "utf8") !== text) throw new Error("a different copy is already there, and a kept file is never written over");
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
      const back = JSON.parse(readFileSync(path, "utf8"));
      const count = (p) => Object.values(p).reduce((n, x) => n + x.results.length, 0);
      const source = have.reduce((n, f) => n + JSON.parse(files[f]).results.length, 0);
      if (count(back.parts) !== source) throw new Error(`read back ${count(back.parts)} results, the download has ${source}`);
      const all = Object.values(back.parts).flatMap((p) => p.results);
      index.runs[r.key] = { ...base, state: "kept", file: pathOf(r), results: all.length, failed: all.filter((x) => x.level === "fail").length,
        ...(missing.length ? { missing } : {}), sha256: sha(text) };
      did.kept.push(r.key);
    } catch (e) { did.problems.push(`${r.key}: ${String(e.message).slice(0, 200)}`); }
  }
  // Everything kept so far still has to be there and unchanged.
  for (const [key, e] of Object.entries(index.runs)) {
    if (e.state !== "kept") continue;
    const p = join(dir, e.file);
    if (!existsSync(p)) did.problems.push(`${key}: its kept file is missing`);
    else if (sha(readFileSync(p, "utf8")) !== e.sha256) did.problems.push(`${key}: its kept file has changed since it was kept`);
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(indexFile, JSON.stringify(index, null, 1) + "\n");
  return { index, did };
}

export function report({ index, did }) {
  const all = Object.values(index.runs), n = (s) => all.filter((x) => x.state === s).length;
  const L = [`## ${did.problems.length ? `Not all kept: ${did.problems.length} problem${did.problems.length === 1 ? "" : "s"}` : did.kept.length ? `Kept ${did.kept.length} more run${did.kept.length === 1 ? "" : "s"}` : "Nothing new to keep"}`, "",
    `In all: ${n("kept")} kept, ${n("empty")} with no results in them, ${n("lost")} deleted by GitHub first.`];
  if (did.lost.length) L.push("", "Lost this time:", ...did.lost.map((x) => `- ${x}`));
  if (did.problems.length) L.push("", "Problems (tried again next time):", ...did.problems.map((x) => `- ${x}`));
  return L.join("\n");
}

const gh = (args, opt = {}) => execFileSync("gh", args, { maxBuffer: 200 * 1024 * 1024, ...opt });
function listArtifacts(repo) {
  const text = gh(["api", "--paginate", `repos/${repo}/actions/artifacts?per_page=100`, "--jq", ".artifacts[]"], { encoding: "utf8" });
  return text.split("\n").filter(Boolean).map((l) => JSON.parse(l));
}
/** Reads the named results files straight out of the zip. Nothing else in it is unpacked, and nothing is run. */
export function readZip(zip, kind) {
  const inside = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).split("\n");
  return Object.fromEntries(FILES[kind].filter((f) => inside.includes(f)).map((f) => [f, execFileSync("unzip", ["-p", zip, f], { encoding: "utf8", maxBuffer: 50 * 1024 * 1024 })]));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [what, dir] = process.argv.slice(2), repo = process.env.REPO;
  const say = (s) => { console.log(s); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, s + "\n"); };
  if (!repo) throw new Error("REPO isn't set (owner/name)");
  if (what === "save" && dir) {
    const tmp = mkdtempSync(join(tmpdir(), "runs-"));
    const done = save(dir, listArtifacts(repo), (r) => {
      const zip = join(tmp, `${r.run}.zip`);
      writeFileSync(zip, gh(["api", `repos/${repo}/actions/artifacts/${r.id}/zip`]));
      try { return readZip(zip, r.kind); } finally { rmSync(zip, { force: true }); }
    });
    rmSync(tmp, { recursive: true, force: true });
    say(report(done));
    process.exit(done.did.problems.length ? 1 : 0);
  } else if (what === "check") {
    let index = { runs: {} };
    try { index = JSON.parse(gh(["api", "-H", "Accept: application/vnd.github.raw+json", `repos/${repo}/contents/index.json?ref=qc-records`], { encoding: "utf8" })); }
    catch (e) { if (!/404/.test(String(e.stderr ?? e.message))) throw e; } // no branch yet: nothing is kept, so everything is waiting
    const late = waiting(runsOf(listArtifacts(repo)), index, Date.now());
    say(late.length ? `## ${late.length} run${late.length === 1 ? " has" : "s have"} waited more than ${WAIT_DAYS} days to be kept\n\nRun **Keep run records** by hand (Actions → Keep run records → Run workflow). Oldest: ${late[0].key}, ${late[0].made.slice(0, 10)}.`
      : `Run records: every run older than ${WAIT_DAYS} days is kept.`);
    process.exit(late.length ? 1 : 0);
  } else { console.error("usage: REPO=owner/name node scripts/keep-runs.mjs save <folder> | check"); process.exit(2); }
}
