// One record per problem (Lindsay, Dec 27, 2026).
//
// Until now everything one run found went into one GitHub issue, and the issue closed when the whole run passed. So a
// problem had no opening or closing date of its own: #130 held three problems, one of them put right long before.
// Here each problem gets its own record, opened and closed on its own dates, and kept for good.
//
//   node scripts/problems.mjs <records folder>     reads the runs keep-runs.mjs saved; writes problems.json
//   node scripts/problems.mjs <records folder> --page   writes PROBLEMS.md from it
//
// These are the record to work from since the switch (Dec 27, 2026). scripts/problem-issues.mjs keeps one GitHub issue
// for each, and the check's own run sends the alarm (scripts/run-alert.mjs), so an alarm never waits on this. Every run
// is still counted a second way (`compare`), and a difference pushes to the phone.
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
import { allClear, cantRun, compose, NO_RUN, WORDS, wordOf } from "./qc-issue.mjs";
import { SAFETY_FINDING_AGENTS } from "./safety-agents.mjs";

export const QUIET_FROM = "2026-12-27T00:00:00Z"; // before this, a run that left no results isn't looked for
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

export const fresh = () => ({ about: "One record per problem, written by scripts/problems.mjs on main. A closed record is never changed.", next: 1, applied: {}, compared: {}, issues: {}, records: [] });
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
    rec.times++; delete rec.waiting; delete rec.said; if (!run.quiet) delete rec.quiet;
  }
  for (const f of news) {
    const before = s.records.filter((r) => r.key === f.key && r.closed && r.closed <= run.made).at(-1);
    const id = `P-${String(s.next++).padStart(3, "0")}`;
    s.records.push({ id, key: f.key, title: f.title, word: worst(f.words), opened: run.made, openedRun: run.run, last: run.made, lastRun: run.run, times: 1, ids: f.ids,
      ...(f.subjects.length ? { subjects: f.subjects } : {}), ...(f.members ? { members: f.members } : {}), ...(f.absent ? { absent: true } : {}), ...(f.hand ? { hand: f.hand } : {}),
      ...(f.details.length ? { detail: [...new Set(f.details)].join("; ").slice(0, 400) } : {}),
      series: before?.series ?? id, ...(before ? { before: before.id } : {}), ...(rebuilt ? { rebuilt: true } : {}), ...(issue ? { issue } : {}), ...(run.quiet ? { quiet: true } : {}) });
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

/** The run counted as one lump, next to the records it touched. Worked out from the run, not from the records. */
export function compare(s, run, rows) {
  const c = run.noResults ? { state: "missing", word: NO_RUN[NAME[run.kind]], title_count: 0 } : compose(NAME[run.kind], rows, "");
  const homeOf = (key) => s.records.filter((x) => (x.members ?? [x.key]).includes(key) && x.opened <= run.made && (!x.closed || x.closed >= run.made));
  const homes = (run.noResults ? [`${run.kind}|no results`] : rows.filter((r) => r.level === "fail").map((r) => about(run.kind, r).key)).map(homeOf);
  const now = [...new Set(homes.flat())];
  const problems = [];
  if (homes.some((h) => h.length !== 1)) problems.push(`${homes.filter((h) => h.length !== 1).length} failure(s) aren't in exactly one record`);
  if ((c.state !== "clear") !== now.length > 0) problems.push(c.state === "clear" ? "the run says clear, the records say not" : "the run says failing, no record was touched");
  // A record keeps the worst word it ever had, so the records' word can be higher than the run's, never lower.
  if (now.length && rank(worst(now.map((r) => r.word))) > rank(c.word)) problems.push(`the run says ${c.word}, the records say ${worst(now.map((r) => r.word))}`);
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

const day = (t) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" });
const cell = (t) => String(t).replace(/\|/g, "\\|").replace(/@/g, "@\u200b");
export function page(s, repo = "", now = Date.now()) {
  const run = (n) => repo ? `[run](https://github.com/${repo}/actions/runs/${n})` : `run ${n}`, iss = (n) => repo ? `[#${n}](https://github.com/${repo}/issues/${n})` : `#${n}`;
  const open = openOf(s).sort((a, b) => rank(a.word) - rank(b.word) || a.opened.localeCompare(b.opened)), shut = s.records.filter((r) => r.closed).sort((a, b) => b.closed.localeCompare(a.closed));
  const from = (r) => [r.before ? `came back, last time ${r.before}` : "", r.rebuilt ? `rebuilt${r.issue ? ` from ${iss(r.issue)}` : ""}` : ""].filter(Boolean).join("; ");
  const mine = (r) => s.issues?.[r.id]?.n ? iss(s.issues[r.id].n) : r.quiet ? "none (quiet run)" : "on its way";
  const newest = Object.values(s.applied).map((a) => a.made).sort().at(-1), bad = Object.values(s.compared).filter((c) => !c.match).length;
  const L = [];
  L.push("# Commons: one record per problem", "", `**${open.length} open, ${shut.length} closed.** Dates are Pacific.${newest ? ` Newest run read: ${new Date(newest).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" })}.` : ""}`, "",
    ...(bad ? [`**${bad} run(s) don't add up when counted a second way.** See the end of this page.`, ""] : []),
    "Open a problem's issue to write notes or close it.", "", `## Open (${open.length})`, "");
  if (!open.length) L.push("Nothing.", "");
  else {
    L.push("| | How soon | What | Issue | Opened | Seen | Still open because |", "|---|---|---|---|---|---|---|");
    for (const r of open) L.push(`| ${r.id} | **${r.word}** | ${cell(r.title)}${from(r) ? `<br>${from(r)}` : ""} | ${mine(r)} | ${day(r.opened)} ${run(r.openedRun)} | ${r.times} time${r.times === 1 ? "" : "s"}, last ${day(r.last)} | ${r.said ? `you closed its issue ${day(r.said)}; waiting for the next run to test it` : cell(r.waiting ?? "it failed the last time it was checked")} |`);
    L.push("");
  }
  const again = repeats(s, now);
  if (again.length) L.push("## Monday list: is the level still right?", "", "These came back after they were closed. No alert is sent for them.", "",
    ...again.map((x) => `- **${cell(x.title)}:** ${x.records.length} times in ${x.days} days (${x.records.join(", ")})`), "");
  L.push(`## Closed (${shut.length})`, "");
  if (shut.length) L.push("| | What | Opened | Closed | How |", "|---|---|---|---|---|", ...shut.map((r) => `| ${r.id} | ${cell(r.title)}${from(r) ? `<br>${from(r)}` : ""} | ${day(r.opened)} | ${day(r.closed)}${r.closedRun ? ` ${run(r.closedRun)}` : ""} | ${cell(r.how)} |`), "");
  const cs = Object.values(s.compared).filter((c) => c.made >= QUIET_FROM || !c.match || c.old !== "clear").sort((a, b) => b.made.localeCompare(a.made));
  L.push("<details><summary>Counted a second way, run by run</summary>", "", "| Run | The run itself said | Records touched | |", "|---|---|---|---|",
    ...cs.map((c) => `| ${day(c.made)}, ${NAME[c.kind]} ${run(c.run)} | ${c.old} | ${c.records.join(", ") || "none"} | ${c.match ? "match" : `**doesn't match:** ${cell(c.problems.join("; "))}`} |`), "", "</details>", "");
  return L.join("\n");
}

/** Every saved run not read yet, oldest first. Only real runs on main count. */
export function runsToRead(index, s, load) {
  return Object.entries(index.runs).filter(([k, e]) => e.state === "kept" && e.branch === "main" && !s.applied[k]).map(([key, e]) => {
    const d = load(e.file), parts = Object.values(d.parts);
    if (parts.some((p) => p.fake)) return null;
    const results = parts.flatMap((p) => p.results);
    // The weekly run is two files. One of them missing is a failure too.
    if (d.missing?.length) results.push({ id: "F1", check: "Browser checks did not finish", kind: "check", level: "fail", detail: "see the run log" });
    return { key, run: e.run, kind: e.kind, made: e.made, results, skipped: parts.flatMap((p) => p.skipped ?? []) };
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

/** The green push: a clean run that closed something. A run with failures already sent its one notification. */
export function goodNews(s, todo) {
  const run = todo.filter((r) => !r.quiet && !r.noResults && s.compared[r.key]?.old === "clear" && s.records.some((x) => x.closedRun === r.run)).at(-1);
  if (!run) return null;
  const shut = s.records.filter((x) => x.closedRun === run.run), left = openOf(s).filter((r) => r.key.startsWith(`${run.kind}|`)).length;
  const c = allClear(NAME[run.kind], run.results, run.skipped ?? []), n = `${shut.length} problem${shut.length === 1 ? "" : "s"} closed`;
  return { title: left ? `${c.push_title.split(":")[0]}: ${n}, ${left} still open` : c.push_title, body: `${n}: ${shut.map((r) => `${r.id} ${line(r.title).slice(0, 90)}`).join("; ")}. ${c.push_line}` };
}

/** DECISION(repeat-list): The Monday list. 2 of the same problem in 30 days, or 3 in 90 (Lindsay, Dec 27, 2026). The
 *  first time counts, and so does each time it was closed and came back. Still going counts once. Listed, never pushed. */
export function repeats(s, now) {
  const DAY = 86_400_000, out = [];
  for (const id of new Set(s.records.map((r) => r.series))) {
    const rs = s.records.filter((r) => r.series === id), within = (d) => rs.filter((r) => now - Date.parse(r.opened) <= d * DAY);
    const hit = [[30, 2], [90, 3]].find(([d, n]) => within(d).length >= n);
    if (hit) out.push({ series: id, title: rs.at(-1).title, records: within(hit[0]).map((r) => r.id), days: hit[0] });
  }
  return out;
}

export function update(dir, old, { listRuns = () => [], issue = () => null, notes = () => [], hasDownload } = {}) {
  const read = (f) => JSON.parse(readFileSync(join(dir, f), "utf8"));
  const first = !existsSync(join(dir, "problems.json")), was = first ? null : read("problems.json"), s = was ? structuredClone(was) : fresh();
  const index = read("index.json");
  const todo = [...runsToRead(index, s, read), ...Object.keys(NAME).flatMap((k) => noResults(k, listRuns(k), index, s, hasDownload))].sort((a, b) => a.made.localeCompare(b.made) || a.run - b.run);
  const titles = new Map(Object.keys(NAME).flatMap((k) => listRuns(k).map((r) => [r.id, r.display_title])));
  for (const r of todo) if (/ · QUIET/.test(titles.get(r.run) ?? "")) r.quiet = true; // quiet means no issue and no push
  const from = new Map(old.issues.flatMap((i) => i.runs.map((r) => [r, i.issue])));
  const left = first ? [...old.closings].sort((a, b) => a.closed.localeCompare(b.closed)) : [];
  const close = (upTo) => { while (left.length && left[0].closed <= upTo) { const c = left.shift(); if (!closeByHand(s, c.key, c.closed, c.how)) throw new Error(`an old closing matches no open record: ${c.key}`); } };
  // A person closes in the problem's issue. If only a person can close the record, that closes it. If a check can test
  // it, the record waits for that check. Looked at before the new runs too, so a problem that comes back after her
  // closing is a new record.
  const byIssue = () => { for (const r of openOf(s)) {
    const n = s.issues?.[r.id]?.n ?? (r.hand ? r.issue : null), i = n ? issue(n) : null;
    if (i?.state === "open") delete r.said;
    if (i?.state !== "closed" || i.closed_by?.type !== "User" || i.closed_at < r.last) continue;
    if (!r.hand) { r.said = i.closed_at; continue; }
    const note = notes(n).filter((c) => c.user?.type === "User").map((c) => /live-site check:[^\n]{0,160}/i.exec(c.body ?? "")?.[0]).filter(Boolean).at(-1);
    closeByHand(s, r.key, i.closed_at, `Closed by hand with #${n}.${note ? ` ${note}` : r.ids.some((id) => SAFETY.has(id)) ? " No live-site check is named there." : ""}`);
  } };
  byIssue();
  for (const r of todo) { close(r.made); apply(s, r, { rebuilt: first, issue: from.get(r.run) }); }
  close("9999");
  byIssue();
  // Only this time's mismatches fail the run, so an old one doesn't push every day. It stays on the page until sorted.
  return { s, was, good: first ? null : goodNews(s, todo), read: todo.length, wrong: todo.map((r) => s.compared[r.key]).filter((c) => !c.match), bad: broken(s, was) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2], repo = process.env.REPO;
  if (dir && repo && process.argv.includes("--page")) { // after the issues are matched, so the page can link to them
    writeFileSync(join(dir, "PROBLEMS.md"), page(JSON.parse(readFileSync(join(dir, "problems.json"), "utf8")), repo));
    process.exit(0);
  }
  if (!dir || !repo) { console.error("usage: REPO=owner/name node scripts/problems.mjs <records folder>"); process.exit(2); }
  const say = (t) => { console.log(t); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, t + "\n"); };
  const api = (p) => JSON.parse(execFileSync("gh", ["api", `repos/${repo}/${p}`], { encoding: "utf8", maxBuffer: 50 * 1024 * 1024 }));
  const old = JSON.parse(readFileSync(new URL("./problems-old.json", import.meta.url), "utf8"));
  const lists = new Map(), listRuns = (k) => lists.get(k) ?? lists.set(k, api(`actions/workflows/${k}.yml/runs?branch=main&per_page=50`).workflow_runs).get(k);
  const { s, read, bad, wrong, good } = update(dir, old, { listRuns, issue: (n) => api(`issues/${n}`), notes: (n) => api(`issues/${n}/comments?per_page=100`),
    hasDownload: (id, name) => api(`actions/runs/${id}/artifacts?per_page=100`).artifacts.some((a) => a.name === name) });
  if (bad.length) { say(`## The problem records weren't saved\n\n${bad.map((b) => `- ${b}`).join("\n")}`); process.exit(1); }
  writeFileSync(join(dir, "problems.json"), JSON.stringify(s, null, 1) + "\n");
  if (good && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `good=yes\ntitle=${good.title.replace(/[\r\n]+/g, " ")}\nbody=${good.body.replace(/[\r\n]+/g, " ")}\n`);
  say(`## Problem records: ${openOf(s).length} open, ${s.records.filter((r) => r.closed).length} closed\n\nRead ${read} new run(s). ${wrong.length ? `**${wrong.length} run(s) don't add up when counted a second way:** ${wrong.map((w) => `${w.kind} ${w.run} (${w.problems.join("; ")})`).join(", ")}` : "Counted a second way, it adds up."}`);
  process.exit(wrong.length ? 1 : 0);
}
