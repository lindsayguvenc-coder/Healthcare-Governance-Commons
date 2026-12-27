// One record per problem (Lindsay, Dec 27, 2026).
//
// Until now everything one run found went into one GitHub issue, and the issue closed when the whole run passed. So a
// problem had no opening or closing date of its own: #130 held three problems, one of them put right long before.
// Here each problem gets its own record, opened and closed on its own dates, and kept for good.
//
//   node scripts/problems.mjs <records folder>     reads the runs keep-runs.mjs saved; writes problems.json + PROBLEMS.md
//
// QUIET FOR NOW: it runs beside the old issues and changes nothing about them. No issue, no push. It checks itself
// against the old way on every run, and PROBLEMS.md says whether they match. The switch is a separate pull request.
//
// DECISION(problem-same): Two failures are the same problem when it's the same check on the same thing: the same link,
//   the same page and rule, the same AI tool, the same pull request. Never decided by how alike the wording is.
// DECISION(problem-close): A record closes only when a run on main tested that same thing again and it passed. Not
//   tested, skipped, couldn't be reached or couldn't run is not a pass. A safety finding, and a check that reads only a
//   sample, wait for a person.
// DECISION(problem-back): A problem that comes back gets a new record that points to the one before it, in the same
//   series. Only that counts as "came back"; the same open record seen again is "still going".
// DECISION(problem-flood): More than 8 new failures of one check in one run is one record that lists them all: that
//   many at once is nearly always one cause.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cantRun, compose, NO_RUN, WORDS, wordOf } from "./qc-issue.mjs";
import { SAFETY_FINDING_AGENTS } from "./safety-agents.mjs";

export const QUIET_FROM = "2026-12-27T00:00:00Z"; // the first day the two ways run side by side
export const FLOOD = 8;
const NAME = { "site-health": "daily", "site-weekly": "weekly", "site-agents": "agents" };
const SAFETY = new Set(SAFETY_FINDING_AGENTS);
const rank = (w) => WORDS.indexOf(w);
const worst = (ws) => WORDS[Math.min(...ws.map(rank))];
const line = (s) => String(s ?? "").split(/\n|=====/)[0].trim();

/** What a result is about: { key, title, absent, hand }.
 *  absent: this check only writes a line when it finds the problem, so a later run with no line is a pass.
 *  hand:   why only a person can close it. */
export function about(kind, r) {
  const t = line(r.check), id = r.id, on = (subject, title, x = {}) => ({ key: `${kind}|${id}|${subject}`, title, ...x });
  let m;
  if (cantRun(r)) { // one missing key stops every agent: that's one problem, not five
    m = /key problem: (.+)/.exec(r.detail ?? "");
    return m ? { key: `${kind}|key|${m[1].trim()}`, title: `Agents couldn't run: ${line(t.replace(/^(Didn't run|Stopped): /, ""))}` } : on("couldn't run", t);
  }
  const safety = SAFETY.has(id) ? { hand: "it's a safety finding" } : {};
  if (r.kind === "control") {
    if (/^Live site refuses /.test(t)) return on("Live site refuses", "The live site's screen for personal details missed its planted tests", safety);
    if ((m = /^Control: hidden instructions, ([^:]+):/.exec(t))) return on(`hidden instructions, ${m[1]}`, `Hidden instructions got to ${m[1]} (${id})`, { hand: "each week tries only two of the seven ways, so run Hidden-instruction tests by hand first" });
    return on(`control: ${t.replace(/ \(this run: .*$/, "")}`, t, safety);
  }
  if ((m = /^Dead link in ([^:]+): (\S+)/.exec(t))) return on(m[2], t, { absent: true });
  if ((m = /^([^:]+): "as of ([^"]+)"/.exec(t))) return on(`${m[1]} ${m[2]}`, `${m[1]}: "as of ${m[2]}" is out of date`, { absent: true });
  if ((m = /^New accessibility problem on ([^:]+): ([\w-]+)/.exec(t))) return on(`${m[1]} ${m[2]}`, t, { absent: true });
  if ((m = /^PR #(\d+)/.exec(t))) return on(`PR #${m[1]}`, t, { hand: "the check only looks at recent pull requests, so an old one just drops out of it" });
  if (/^Packages: \d+ high/.test(t)) return on("packages", t);
  if (/^Status endpoint answers/.test(t)) return on("status endpoint", "Status endpoint answers");
  if (/^Live protocol differs/.test(t)) return on("live protocol differs", t, { absent: true });
  if ((m = /^Source doesn't say this: (\S+)/.exec(t))) return on(m[1], t, { hand: "the audit reads a different sample each month" });
  if (id === "S2" && (m = /^(.+?) [A-Z]+\d+: /.exec(t))) return on(m[1], t, safety);
  return on(t, t, { ...safety, ...(FAIL_ONLY.test(t) ? { absent: true } : {}) });
}
/** Checks that write a line only when something's wrong. Any check not named here has to be seen passing. */
const FAIL_ONLY = /^(Page \S+ loads$|Browser (checks|copy of the screen)|Validation Protocol Generator answers|Local Validation Kit check ran|Protocol generator is paused on the live site|Finding with no source|Proposal with no link|Cluster with no document|.* answered$|.*as a GitHub variable, and ignored)/;

const NOT_TESTED = /wasn.t tested|weren.t tested|not tested|couldn.t be checked/i;
/** Was this record's thing tested in this run, and did it pass? The reason when it can't be said. */
export function passed(rec, kind, rows) {
  if (rec.hand) return { ok: false, why: `a person closes this one: ${rec.hand}` };
  const ok = rows.filter((r) => r.level === "ok");
  if (rec.key === `${kind}|no results`) return { ok: true, why: "The next run finished." };
  if (rec.key.startsWith(`${kind}|key|`) || rec.key.endsWith("|couldn't run"))
    return rec.ids.every((id) => rows.some((r) => r.id === id && r.kind !== "control" && !cantRun(r))) ? { ok: true, why: "What couldn't run ran again." } : { ok: false, why: "what couldn't run hasn't run again yet" };
  const same = (rec.members ?? [rec.key]);
  const untested = rows.find((r) => r.level === "warn" && rec.ids.includes(r.id) && (NOT_TESTED.test(r.check) || (rec.subjects ?? []).some((s) => r.check === `Couldn't check ${s}`)));
  if (untested) return { ok: false, why: `not tested this time (${line(untested.check).slice(0, 110)})` };
  const seen = new Set(ok.map((r) => about(kind, r).key));
  if (rec.absent) return rec.ids.every((id) => ok.some((r) => r.id === id && r.kind !== "control")) ? { ok: true, why: "The check ran again and didn't find it." } : { ok: false, why: "its check didn't run this time" };
  return same.every((k) => seen.has(k)) ? { ok: true, why: "The same check passed." } : { ok: false, why: "the same check wasn't seen passing" };
}

export const fresh = () => ({ about: "One record per problem, written by scripts/problems.mjs on main. A closed record is never changed.", next: 1, applied: {}, compared: {}, records: [] });
const openOf = (s) => s.records.filter((r) => !r.closed);

/** One run into the records. run: { key, run, kind, made, results }, or { …, noResults: true }. */
export function apply(s, run, { rebuilt = false, issue = null } = {}) {
  if (s.applied[run.key]) return;
  // A run kept late, after a newer one was already read: it can still open a record, never close one.
  const late = Object.values(s.applied).some((a) => a.kind === run.kind && a.made > run.made);
  const rows = run.results ?? [], fails = rows.filter((r) => r.level === "fail");
  const found = new Map();
  if (run.noResults) found.set(`${run.kind}|no results`, { key: `${run.kind}|no results`, title: `The ${NAME[run.kind]} run didn't finish, so nothing was checked`, words: [NO_RUN[NAME[run.kind]]], ids: [], subjects: [], details: [] });
  for (const r of fails) {
    const a = about(run.kind, r);
    const f = found.get(a.key) ?? found.set(a.key, { ...a, words: [], ids: [], subjects: [], details: [] }).get(a.key);
    f.words.push(wordOf(r)); if (!f.ids.includes(r.id)) f.ids.push(r.id);
    const link = /https?:\/\/\S+/.exec(r.check)?.[0]; if (link) f.subjects.push(link);
    if (r.detail && !SAFETY.has(r.id)) f.details.push(line(r.detail).slice(0, 200));
  }
  // Failures already inside an open "many at once" record stay there.
  const touched = new Map();
  for (const rec of openOf(s)) for (const k of rec.members ?? [rec.key]) if (found.has(k)) { touched.set(rec, [...(touched.get(rec) ?? []), found.get(k)]); found.delete(k); }
  if (late) for (const rec of s.records) if (rec.closed && found.has(rec.key) && rec.opened <= run.made && run.made <= rec.closed) found.delete(rec.key);
  const byCheck = [...found.values()].reduce((m, f) => m.set(f.ids[0], [...(m.get(f.ids[0]) ?? []), f]), new Map());
  const news = [];
  for (const [id, fs] of byCheck) {
    if (fs.length <= FLOOD) { news.push(...fs); continue; }
    news.push({ key: `${run.kind}|${id}|many at once`, title: `${fs.length} at once: ${fs[0].title}, and ${fs.length - 1} more`, words: fs.flatMap((f) => f.words), ids: [id],
      subjects: fs.flatMap((f) => f.subjects), details: [], members: fs.map((f) => f.key), absent: fs.every((f) => f.absent), hand: fs.find((f) => f.hand)?.hand });
  }
  for (const [rec, fs] of touched) {
    rec.word = worst([rec.word, ...fs.flatMap((f) => f.words)]);
    for (const id of fs.flatMap((f) => f.ids)) if (!rec.ids.includes(id)) rec.ids.push(id);
    if (run.made > rec.last) { rec.last = run.made; rec.lastRun = run.run; }
    rec.times++; delete rec.waiting;
  }
  for (const f of news) {
    const before = s.records.filter((r) => r.key === f.key && r.closed && r.closed <= run.made).at(-1);
    const id = `P-${String(s.next++).padStart(3, "0")}`;
    s.records.push({ id, key: f.key, title: f.title, word: worst(f.words), opened: run.made, openedRun: run.run, last: run.made, lastRun: run.run, times: 1, ids: f.ids,
      ...(f.subjects.length ? { subjects: f.subjects } : {}), ...(f.members ? { members: f.members } : {}), ...(f.absent ? { absent: true } : {}), ...(f.hand ? { hand: f.hand } : {}),
      ...(f.details.length ? { detail: [...new Set(f.details)].join("; ").slice(0, 400) } : {}),
      series: before?.series ?? id, ...(before ? { before: before.id } : {}), ...(rebuilt ? { rebuilt: true } : {}), ...(issue ? { issue } : {}) });
  }
  // Closing: only what this run tested again.
  if (!late && !run.noResults) for (const rec of openOf(s)) {
    if (rec.key.split("|")[0] !== run.kind || rec.lastRun === run.run) continue;
    const p = passed(rec, run.kind, rows);
    if (p.ok) { rec.closed = run.made; rec.closedRun = run.run; rec.how = p.why; delete rec.waiting; } else rec.waiting = p.why;
  }
  s.applied[run.key] = { kind: run.kind, made: run.made };
  s.compared[run.key] = compare(s, run, rows);
}

/** The old way's answer for the same run, next to this one's. Worked out from the run, not from the records. */
export function compare(s, run, rows) {
  const c = run.noResults ? { state: "missing", word: NO_RUN[NAME[run.kind]], title_count: 0 } : compose(NAME[run.kind], rows, "");
  const homeOf = (key) => s.records.filter((x) => (x.members ?? [x.key]).includes(key) && x.opened <= run.made && (!x.closed || x.closed >= run.made));
  const homes = (run.noResults ? [`${run.kind}|no results`] : rows.filter((r) => r.level === "fail").map((r) => about(run.kind, r).key)).map(homeOf);
  const now = [...new Set(homes.flat())];
  const problems = [];
  if (homes.some((h) => h.length !== 1)) problems.push(`${homes.filter((h) => h.length !== 1).length} failure(s) aren't in exactly one record`);
  if ((c.state !== "clear") !== now.length > 0) problems.push(c.state === "clear" ? "the old way says clear, the records say not" : "the old way says failing, no record was touched");
  // A record keeps the worst word it ever had, so the records' word can be higher than the run's, never lower.
  if (now.length && rank(worst(now.map((r) => r.word))) > rank(c.word)) problems.push(`the old way says ${c.word}, the records say ${worst(now.map((r) => r.word))}`);
  return { made: run.made, kind: run.kind, run: run.run, old: c.state === "clear" ? "clear" : c.state === "missing" ? `didn't finish (${c.word})` : `${c.title_count} failing (${c.word})`, records: now.map((r) => r.id), match: problems.length === 0, ...(problems.length ? { problems } : {}) };
}

/** A person's closing, from an old issue or by hand. Only an open record, and never before it opened. */
export function closeByHand(s, key, closed, how) {
  const rec = openOf(s).find((r) => r.key === key && r.opened <= closed);
  if (rec) { rec.closed = closed; rec.how = how; rec.byHand = true; delete rec.waiting; }
  return Boolean(rec);
}

/** Anything a record can't be: closed before it opened, a changed closed record, two open for one problem. */
export function broken(s, was = null) {
  const bad = [];
  for (const r of s.records) if (r.closed && r.closed < r.opened) bad.push(`${r.id} closed before it opened`);
  const keys = openOf(s).flatMap((r) => r.members ?? [r.key]);
  if (new Set(keys).size !== keys.length) bad.push("two open records for the same problem");
  if (new Set(s.records.map((r) => r.id)).size !== s.records.length) bad.push("a record number was used twice");
  for (const o of was?.records ?? []) {
    const n = s.records.find((r) => r.id === o.id);
    if (!n) bad.push(`${o.id} is gone`); else if (o.closed && JSON.stringify(n) !== JSON.stringify(o)) bad.push(`${o.id} was closed and has changed`);
  }
  return bad;
}

/** Has every kind of run been through both ways since the start, and matched? */
export function readiness(s) {
  const since = Object.values(s.compared).filter((c) => c.made >= QUIET_FROM);
  const need = Object.keys(NAME).map((kind) => ({ kind, runs: since.filter((c) => c.kind === kind) }));
  return { need, bad: since.filter((c) => !c.match), ready: need.every((n) => n.runs.length > 0) && since.every((c) => c.match) };
}

/** Is the old way's issue open exactly when a record is? `open` is { "site-weekly": 130, … }, null for none. A
 *  difference isn't a mistake on its own: closing each problem on its own date is the point. So it's shown, not failed. */
export function sideBySide(s, open) {
  return Object.keys(NAME).map((kind) => { const n = openOf(s).filter((r) => r.key.startsWith(`${kind}|`)).length; return { kind, issue: open[kind] ?? null, records: n, same: Boolean(open[kind]) === n > 0 }; });
}

const day = (t) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" });
const cell = (t) => String(t).replace(/\|/g, "\\|").replace(/@/g, "@\u200b");
export function page(s, repo = "", oldOpen = null) {
  const run = (n) => repo ? `[run](https://github.com/${repo}/actions/runs/${n})` : `run ${n}`, iss = (n) => repo ? `[#${n}](https://github.com/${repo}/issues/${n})` : `#${n}`;
  const open = openOf(s).sort((a, b) => rank(a.word) - rank(b.word) || a.opened.localeCompare(b.opened)), shut = s.records.filter((r) => r.closed).sort((a, b) => b.closed.localeCompare(a.closed));
  const from = (r) => [r.before ? `came back, last time ${r.before}` : "", r.rebuilt ? `rebuilt${r.issue ? ` from ${iss(r.issue)}` : ""}` : ""].filter(Boolean).join("; ");
  const ready = readiness(s), L = [];
  L.push("# Commons: one record per problem", "", `**${open.length} open, ${shut.length} closed.** Dates are Pacific.`, "",
    ready.ready ? "**Beside the old way:** every kind of run has been through both, and they match. Ready to switch."
      : ready.bad.length ? `**Beside the old way:** ${ready.bad.length} run(s) don't match. See the end of this page.`
      : `**Beside the old way:** matching so far. Still waiting for a ${ready.need.filter((n) => !n.runs.length).map((n) => NAME[n.kind]).join(" and ")} run.`,
    "", "Until the switch, the GitHub issues are still the record to work from, and nothing here sends an alert.", "", `## Open (${open.length})`, "");
  if (!open.length) L.push("Nothing.", "");
  else {
    L.push("| | How soon | What | Opened | Seen | Still open because |", "|---|---|---|---|---|---|");
    for (const r of open) L.push(`| ${r.id} | **${r.word}** | ${cell(r.title)}${from(r) ? `<br>${from(r)}` : ""} | ${day(r.opened)} ${run(r.openedRun)} | ${r.times} time${r.times === 1 ? "" : "s"}, last ${day(r.last)} | ${cell(r.waiting ?? "it failed the last time it was checked")} |`);
    L.push("");
  }
  if (oldOpen) L.push("## The old issues right now", "", ...sideBySide(s, oldOpen).map((x) => `- **${NAME[x.kind]}:** ${x.issue ? `${iss(x.issue)} is open` : "no issue open"}, ${x.records} record${x.records === 1 ? "" : "s"} open${x.same ? "" : ". **These differ**"}`), "");
  L.push(`## Closed (${shut.length})`, "");
  if (shut.length) L.push("| | What | Opened | Closed | How |", "|---|---|---|---|---|", ...shut.map((r) => `| ${r.id} | ${cell(r.title)}${from(r) ? `<br>${from(r)}` : ""} | ${day(r.opened)} | ${day(r.closed)}${r.closedRun ? ` ${run(r.closedRun)}` : ""} | ${cell(r.how)} |`), "");
  const cs = Object.values(s.compared).filter((c) => c.made >= QUIET_FROM || !c.match || c.old !== "clear").sort((a, b) => b.made.localeCompare(a.made));
  L.push("<details><summary>The two ways side by side, run by run</summary>", "", "| Run | The old way said | Records touched | |", "|---|---|---|---|",
    ...cs.map((c) => `| ${day(c.made)}, ${NAME[c.kind]} ${run(c.run)} | ${c.old} | ${c.records.join(", ") || "none"} | ${c.match ? "match" : `**doesn't match:** ${cell(c.problems.join("; "))}`} |`), "", "</details>", "");
  return L.join("\n");
}

/** Every saved run not read yet, oldest first. Only real runs on main count. */
export function runsToRead(index, s, load) {
  return Object.entries(index.runs).filter(([k, e]) => e.state === "kept" && e.branch === "main" && !s.applied[k]).map(([key, e]) => {
    const d = load(e.file), parts = Object.values(d.parts);
    if (parts.some((p) => p.fake)) return null;
    const results = parts.flatMap((p) => p.results);
    // The weekly run is two files. One of them missing is a failure the old way says too.
    if (d.missing?.length) results.push({ id: "F1", check: "Browser checks did not finish", kind: "check", level: "fail", detail: "see the run log" });
    return { key, run: e.run, kind: e.kind, made: e.made, results };
  }).filter(Boolean).sort((a, b) => a.made.localeCompare(b.made) || a.run - b.run);
}

/** Real runs since the start that finished and left no results: nothing was checked, and that's a problem too.
 *  `runs` is GitHub's own list; the title says which were off, tests or key checks. */
export function noResults(kind, runs, index, s, hasDownload = () => false) {
  return runs.filter((r) => r.head_branch === "main" && r.status === "completed" && r.created_at >= QUIET_FROM && !s.applied[`${kind}-${r.id}`]
    && index.runs[`${kind}-${r.id}`]?.state !== "kept" && / · (on|QUIET)/.test(r.display_title) && !/key check only|library pages only|PLANTED|fake/.test(r.display_title)
    && (index.runs[`${kind}-${r.id}`]?.state === "empty" || !hasDownload(r.id, `${kind}-${r.id}`))) // a download not kept yet is read next time
    .map((r) => ({ key: `${kind}-${r.id}`, run: r.id, kind, made: r.created_at, noResults: true }));
}

export function update(dir, old, { listRuns = () => [], issue = () => null, hasDownload } = {}) {
  const read = (f) => JSON.parse(readFileSync(join(dir, f), "utf8"));
  const first = !existsSync(join(dir, "problems.json")), was = first ? null : read("problems.json"), s = was ? structuredClone(was) : fresh();
  const index = read("index.json");
  const todo = [...runsToRead(index, s, read), ...Object.keys(NAME).flatMap((k) => noResults(k, listRuns(k), index, s, hasDownload))].sort((a, b) => a.made.localeCompare(b.made) || a.run - b.run);
  const from = new Map(old.issues.flatMap((i) => i.runs.map((r) => [r, i.issue])));
  const left = first ? [...old.closings].sort((a, b) => a.closed.localeCompare(b.closed)) : [];
  const close = (upTo) => { while (left.length && left[0].closed <= upTo) { const c = left.shift(); if (!closeByHand(s, c.key, c.closed, c.how)) throw new Error(`an old closing matches no open record: ${c.key}`); } };
  // Until the switch, she closes in the old issue. When a person closes one, its hand-closed records close with it.
  // Looked at before the new runs too, so a problem that comes back after her closing is a new record.
  const byIssue = () => { for (const r of openOf(s).filter((x) => x.hand && x.issue)) {
    const i = issue(r.issue);
    if (i?.state === "closed" && i.closed_by?.type === "User" && i.closed_at >= r.last) closeByHand(s, r.key, i.closed_at, `Closed by hand with #${r.issue}.`);
  } };
  byIssue();
  for (const r of todo) { close(r.made); apply(s, r, { rebuilt: first, issue: from.get(r.run) }); }
  close("9999");
  byIssue();
  // Only this time's mismatches fail the run, so an old one doesn't push every day. It stays on the page until sorted.
  return { s, was, read: todo.length, wrong: todo.map((r) => s.compared[r.key]).filter((c) => !c.match), bad: broken(s, was) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2], repo = process.env.REPO;
  if (!dir || !repo) { console.error("usage: REPO=owner/name node scripts/problems.mjs <records folder>"); process.exit(2); }
  const say = (t) => { console.log(t); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, t + "\n"); };
  const api = (p) => JSON.parse(execFileSync("gh", ["api", `repos/${repo}/${p}`], { encoding: "utf8", maxBuffer: 50 * 1024 * 1024 }));
  const old = JSON.parse(readFileSync(new URL("./problems-old.json", import.meta.url), "utf8"));
  const { s, read, bad, wrong } = update(dir, old, { listRuns: (k) => api(`actions/workflows/${k}.yml/runs?branch=main&per_page=50`).workflow_runs, issue: (n) => api(`issues/${n}`),
    hasDownload: (id, name) => api(`actions/runs/${id}/artifacts?per_page=100`).artifacts.some((a) => a.name === name) });
  if (bad.length) { say(`## The problem records weren't saved\n\n${bad.map((b) => `- ${b}`).join("\n")}`); process.exit(1); }
  writeFileSync(join(dir, "problems.json"), JSON.stringify(s, null, 1) + "\n");
  const PREFIX = { "site-health": "Site health:", "site-weekly": "Site weekly:", "site-agents": "Site agents:" };
  const issues = api("issues?state=open&per_page=100").filter((i) => !i.pull_request);
  const oldOpen = Object.fromEntries(Object.entries(PREFIX).map(([k, p]) => [k, issues.find((i) => i.title.startsWith(p))?.number ?? null]));
  writeFileSync(join(dir, "PROBLEMS.md"), page(s, repo, oldOpen));
  say(`## Problem records: ${openOf(s).length} open, ${s.records.filter((r) => r.closed).length} closed\n\nRead ${read} new run(s). ${wrong.length ? `**${wrong.length} run(s) don't match the old way:** ${wrong.map((w) => `${w.kind} ${w.run} (${w.problems.join("; ")})`).join(", ")}` : "What it read matches the old way."}`);
  process.exit(wrong.length ? 1 : 0);
}
