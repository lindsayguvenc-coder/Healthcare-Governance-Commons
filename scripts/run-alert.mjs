// What one check run says on the phone and on its own page (the switch to one record per problem; Lindsay, Dec 27, 2026).
//
//   node scripts/run-alert.mjs <daily|weekly|agents> <results.json> [second.json]
//
// One run, one notification, with the highest word (Lindsay, Dec 27). The alarm goes out from the check's own run, so
// it never waits on the problem records. The records and their issues are written a few minutes later by Keep run
// records. This opens, changes and closes no issue. A clean run says nothing here: if it closed a problem, Keep run
// records says so.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { compose, LOUD, NO_RUN } from "./qc-issue.mjs";

const NAME = { daily: "Commons daily check", weekly: "Commons weekly check", agents: "Commons agents" };

/** parts: the results files in order, null for one that isn't there. */
export function alertOf(kind, parts, { run, page, branch = "main", prs = "", prCount = "", pulls = "" }) {
  const onMain = branch === "main";
  const waiting = prs ? ` Also ${prCount} report(s) to review as pull requests: ${prs}.` : "";
  if (!parts[0]) return { push: true, title: `${NAME[kind]} didn't run`, priority: LOUD[NO_RUN[kind]], link: run, tag: "rotating_light",
    body: `Nothing was checked. That's the checker, not necessarily the site.${waiting}`, summary: "The checks didn't finish, so nothing was checked. The log is on this page." };
  const results = parts.filter(Boolean).flatMap((p) => p.results);
  if (parts.some((p) => !p)) results.push({ id: "F1", check: "Browser checks did not finish", kind: "check", level: "fail", detail: "see the run log" });
  const c = compose(kind, results, run);
  if (c.state === "clear") return prs ? { push: true, title: `Commons agents: ${prCount} report(s) to review`, priority: "default", link: pulls, tag: "memo", body: `The agents pass. Waiting as pull requests: ${prs}.`, summary: "" } : { push: false, summary: "" };
  // A run on a branch isn't the live site, and never makes or closes a record. So its alarm opens the run, not the records.
  return { push: true, title: `${c.push_title}${onMain ? "" : " (on a branch)"}`, priority: c.loud, link: onMain ? page : run, tag: "rotating_light", body: `${c.push_line}${waiting}`,
    summary: `${c.body}\n\n${onMain ? `Each problem's own record: [PROBLEMS.md](${page}), a few minutes after this run.` : "A run on a branch makes no records: it isn't the live site."}` };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [kind, ...files] = process.argv.slice(2), e = process.env;
  if (!NAME[kind] || !files.length) { console.error("usage: node scripts/run-alert.mjs <daily|weekly|agents> <results.json> [more.json]"); process.exit(2); }
  const base = `${e.GITHUB_SERVER_URL}/${e.GITHUB_REPOSITORY}`;
  let a;
  try { a = alertOf(kind, files.map((f) => existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null), { run: `${base}/actions/runs/${e.GITHUB_RUN_ID}`, page: `${base}/blob/qc-records/PROBLEMS.md`,
    branch: e.GITHUB_REF_NAME, prs: e.PRS ?? "", prCount: (e.PR_COUNT ?? "").trim(), pulls: `${base}/pulls` }); }
  // Never silent: if this can't read the results, the phone says that instead.
  catch (err) { a = { push: true, title: `${NAME[kind]}: couldn't read its own results`, priority: LOUD[NO_RUN[kind]], link: `${base}/actions/runs/${e.GITHUB_RUN_ID}`, tag: "rotating_light", body: "The checks ran, but the alarm couldn't tell what they found. Open the run.", summary: `The alarm couldn't read the results: ${String(err.message).slice(0, 200)}` }; }
  if (a.summary && e.GITHUB_STEP_SUMMARY) appendFileSync(e.GITHUB_STEP_SUMMARY, `${a.summary}\n`);
  if (a.push && e.GITHUB_OUTPUT) {
    const one = (t) => String(t).replace(/[\r\n]+/g, " ");
    appendFileSync(e.GITHUB_OUTPUT, ["push=yes", ...["title", "priority", "link", "tag", "body"].map((k) => `${k}=${one(a[k])}`)].join("\n") + "\n");
  }
  console.log(a.push ? `${a.title}: ${a.body}` : "All clear.");
}
