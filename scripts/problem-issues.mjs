// One GitHub issue per problem, from the problem records (Lindsay, Dec 27, 2026).
//
//   REPO=owner/name node scripts/problem-issues.mjs <records folder>          make the issues match the records
//   REPO=owner/name node scripts/problem-issues.mjs <records folder> --look   say what it would do, change nothing
//
// The records (scripts/problems.mjs) decide what's open. The issues are where Lindsay reads one, writes notes and
// closes it. This only follows: a new record gets an issue, a closed record's issue is closed with why.
//
// HARD STOP: it never closes an issue that a person has to close (a safety finding, or a check that reads a sample).
//   Enforced in `close()` below, and the PR guards (F24) try it with planted cases.
// DECISION(issue-closed-early): Closing an issue the checks can test themselves means "I think it's sorted". The
//   record waits for the next run. It passes: closed. It fails: the same issue opens again, still one problem, so it's
//   never counted as one that came back.
// DECISION(old-bunched-issues): On the switch, an old bunched issue closes with links to where each open problem went,
//   and each keeps its first date. One that holds a safety finding isn't closed: it becomes that finding's own issue.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { plain, TODO } from "./qc-issue.mjs";
import { SAFETY_FINDING_AGENTS } from "./safety-agents.mjs";

export const LABEL = "site-problem";
export const OLD = { "site-health": "Site health:", "site-weekly": "Site weekly:", "site-agents": "Site agents:" };
const mark = (id) => `<!-- site-problem:${id} -->`;
const kindOf = (rec) => rec.key.split("|")[0];
const day = (t) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" });
/** A person closes this one. Read from the record and from the safety list, so either is enough to stop it. */
export const byPerson = (rec) => Boolean(rec.hand) || rec.ids.some((id) => SAFETY_FINDING_AGENTS.includes(id));

export const titleOf = (rec) => { const t = plain(rec.title); return `${rec.id} · ${rec.word} · ${t.length > 170 ? `${t.slice(0, 169)}…` : t}`; };
export function bodyOf(rec, repo) {
  const run = (n) => `https://github.com/${repo}/actions/runs/${n}`;
  const todo = /\|(key\||couldn't run$|no results$)/.test(rec.key) ? "Something didn't run, so what it covers wasn't checked. The run's page says why." : (TODO[rec.ids[0]] ?? [null, "Open the run for details."])[1];
  const safety = rec.ids.some((id) => SAFETY_FINDING_AGENTS.includes(id));
  return [`**What:** ${plain(rec.title)}${rec.detail ? ` (${plain(rec.detail)})` : ""}  `, `**What to do:** ${todo}`, "",
    ...(rec.members ? [`**All of them (${rec.members.length}):**`, ...rec.members.map((m) => `- ${plain(m.split("|").slice(2).join("|"))}`), ""] : []),
    `**Opened:** ${day(rec.opened)} ([run](${run(rec.openedRun)}))  `, `**Seen:** ${rec.times} time${rec.times === 1 ? "" : "s"}, last ${day(rec.last)} ([run](${run(rec.lastRun)}))  `,
    ...(rec.before ? [`**Came back:** last time it was ${rec.before}.  `] : []),
    `**How it closes:** ${safety ? "You close it, after the live-site check in docs/site-qc-switches.md (\"Closing a safety finding\"). Name that check in your closing comment." : rec.hand ? `You close it: ${rec.hand}.`
      : "By itself, once a run on main tests this again and it passes. Close it sooner if you think it's sorted: it opens again if the next run still finds it."}`,
    "", "Dates are Pacific.", mark(rec.id)].join("\n");
}

/** What has to change so the issues match the records. Nothing is done here.
 *  issues: [{ number, state, title, body, closed_at }], every one with the label and every open one. */
export function plan(s, issues, repo) {
  const out = [], map = s.issues ?? {}, by = new Map(issues.map((i) => [i.number, i])), taken = new Map();
  const open = s.records.filter((r) => !r.closed && !r.quiet);
  const old = issues.filter((i) => i.state === "open" && Object.values(OLD).some((p) => i.title.startsWith(p)));
  for (const i of old) { // a bunched issue with a safety finding becomes that finding's own
    const rec = open.find((r) => byPerson(r) && r.issue === i.number && !map[r.id]);
    if (rec) taken.set(rec.id, i);
  }
  for (const r of open) {
    const n = map[r.id]?.n ?? issues.find((i) => i.body?.includes(mark(r.id)))?.number;
    if (taken.has(r.id)) { out.push({ do: "adopt", rec: r, n: taken.get(r.id).number, title: titleOf(r) }); continue; }
    if (!n) { out.push({ do: "create", rec: r, title: titleOf(r), body: bodyOf(r, repo) }); continue; }
    const i = by.get(n);
    if (!map[r.id]) out.push({ do: "found", rec: r, n }); // made last time, but the save didn't go through
    if (!i) continue;
    // Seen failing after it was closed. Someone closing it after the last run is waiting for the next one instead.
    if (i.state === "closed" && i.closed_at < r.last) out.push({ do: "reopen", rec: r, n, why: `It failed again on ${day(r.last)}, so it's still open. https://github.com/${repo}/actions/runs/${r.lastRun}` });
    const body = map[r.id]?.adopted ? undefined : bodyOf(r, repo); // an adopted issue keeps its own words
    if (i.title !== titleOf(r) || (body !== undefined && i.body?.replace(/\r/g, "") !== body)) out.push({ do: "edit", rec: r, n, title: titleOf(r), body });
  }
  for (const r of s.records.filter((x) => x.closed && map[x.id] && !map[x.id].shut)) {
    const i = by.get(map[r.id].n);
    out.push(i?.state === "open" ? { do: "close", rec: r, n: i.number, why: `Closed: ${r.how}${r.closedRun ? ` https://github.com/${repo}/actions/runs/${r.closedRun}` : ""}` } : { do: "shut", rec: r });
  }
  for (const i of old) {
    if ([...taken.values()].includes(i)) continue;
    const kind = Object.keys(OLD).find((k) => i.title.startsWith(OLD[k]));
    // Anything from the agents that no safety record took over is left for a person, not guessed at.
    if (kind === "site-agents") { out.push({ do: "leave", n: i.number }); continue; }
    out.push({ do: "retire", n: i.number, recs: open.filter((r) => kindOf(r) === kind) });
  }
  return out;
}

/** The only way this closes an issue for a problem. */
export function close(step, gh) {
  if (byPerson(step.rec) && !step.rec.byHand) throw new Error(`${step.rec.id}: only a person closes this one, so its issue wasn't closed`);
  gh.comment(step.n, step.why); gh.close(step.n);
}

export function act(s, steps, gh) {
  s.issues ??= {};
  const did = [];
  for (const x of steps) {
    const id = x.rec?.id;
    if (x.do === "create") { s.issues[id] = { n: gh.create(x.title, x.body) }; did.push(`opened #${s.issues[id].n} for ${id}`); }
    else if (x.do === "found") s.issues[id] = { n: x.n };
    else if (x.do === "adopt") {
      gh.edit(x.n, { title: x.title, labels: [LABEL] });
      gh.comment(x.n, `This is now ${id}'s own issue (one issue per problem, Dec 27, 2026). It keeps its first date, ${day(x.rec.opened)}. It's still open, and only a person closes it, after the live-site check in docs/site-qc-switches.md ("Closing a safety finding").`);
      s.issues[id] = { n: x.n, adopted: true }; did.push(`#${x.n} is now ${id}'s own`);
    } else if (x.do === "reopen") { gh.reopen(x.n); gh.comment(x.n, x.why); did.push(`opened #${x.n} again (${id})`); }
    else if (x.do === "edit") gh.edit(x.n, { title: x.title, ...(x.body !== undefined ? { body: x.body } : {}) });
    else if (x.do === "close") { close(x, gh); s.issues[id].shut = true; did.push(`closed #${x.n} (${id})`); }
    else if (x.do === "shut") s.issues[id].shut = true;
    else if (x.do === "leave") did.push(`**left #${x.n} open:** no safety record took it over, so a person should look`);
    else if (x.do === "retire") {
      const where = x.recs.map((r) => `- ${r.id}: #${s.issues[r.id]?.n}, open since ${day(r.opened)}`);
      gh.comment(x.n, `Each problem has its own issue now (Dec 27, 2026). ${where.length ? `Still open, with its first date kept:\n${where.join("\n")}` : "Nothing in this one is still open."}\n\nEvery record, open and closed: https://github.com/${gh.repo}/blob/qc-records/PROBLEMS.md`);
      gh.close(x.n); did.push(`closed the old bunched #${x.n}`);
    }
  }
  return did;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2], repo = process.env.REPO, look = process.argv.includes("--look");
  if (!dir || !repo) { console.error("usage: REPO=owner/name node scripts/problem-issues.mjs <records folder> [--look]"); process.exit(2); }
  const say = (t) => { console.log(t); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, t + "\n"); };
  const run = (args, input) => execFileSync("gh", args, { encoding: "utf8", maxBuffer: 50 * 1024 * 1024, ...(input ? { input } : {}) });
  const list = (q) => run(["api", "--paginate", `repos/${repo}/issues?per_page=100&${q}`, "--jq", ".[] | select(.pull_request | not) | {number, state, title, body, closed_at}"]).split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const send = (method, path, o) => JSON.parse(run(["api", "-X", method, `repos/${repo}/${path}`, "--input", "-"], JSON.stringify(o)));
  const gh = { repo, create: (title, body) => send("POST", "issues", { title, body, labels: [LABEL] }).number, edit: (n, o) => send("PATCH", `issues/${n}`, o), comment: (n, body) => send("POST", `issues/${n}/comments`, { body }),
    close: (n) => send("PATCH", `issues/${n}`, { state: "closed" }), reopen: (n) => send("PATCH", `issues/${n}`, { state: "open" }) };
  const file = join(dir, "problems.json"), s = JSON.parse(readFileSync(file, "utf8"));
  const issues = [...new Map([...list(`state=all&labels=${LABEL}`), ...list("state=open")].map((i) => [i.number, i])).values()];
  const steps = plan(s, issues, repo);
  if (look) { say(steps.map((x) => `- ${x.do}${x.n ? ` #${x.n}` : ""}${x.rec ? ` ${x.rec.id}` : ""}${x.title ? `: ${x.title}` : ""}`).join("\n") || "Nothing to change."); process.exit(0); }
  // The label, once. GitHub refuses a second one with the same name, which is fine; anything else shows on the next call.
  if (steps.some((x) => x.do === "create" || x.do === "adopt")) try { send("POST", "labels", { name: LABEL, color: "5b5ea6", description: "One problem the site checks found" }); } catch { /* already there */ }
  try { const did = act(s, steps, gh); say(`## The issues match the records\n\n${did.map((d) => `- ${d}`).join("\n") || "Nothing to change."}`); }
  finally { writeFileSync(file, JSON.stringify(s, null, 1) + "\n"); } // what did go through is remembered even if a later one failed
}
