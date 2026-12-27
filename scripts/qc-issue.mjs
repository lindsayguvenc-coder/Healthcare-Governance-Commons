// What the Site QC issue, the run page and the phone push say (F-22, F-23; Dec 8, 2026).
//
// F-22: issue #64 was a wall. The most important line (a checker is broken, so don't trust its all-clears) read like
// the rest, then failures in codes, then about 50 warnings, mostly the same few things page after page. Nothing said
// how bad, what was Lindsay's to do, or what could wait. Now, top to bottom:
//   1 how bad + what to do, in one line
//   2 a broken checker on its own ("don't trust the all-clears")
//   3 each failure in plain words, one line, with what to do about it
//   4 warnings folded and grouped ("12 x outside link couldn't be checked")
//   5 codes, details and the run log at the bottom
// F-23: a green run says nothing on its own (quiet and off runs are green too, and the phone app titles a run with the
// latest commit). So the run page's first line says the mode and the answer, and the push carries the same top line.
//
//   node scripts/qc-issue.mjs <daily|weekly|agents> <results.json> [more.json]   → one file each in qc-out/issue/
//        (state, count, what, word, loud, push_title, push_line, body.md) for the workflow's issue step to read
//   node scripts/qc-issue.mjs headline <daily|weekly|agents> <mode> [results.json ...]  → the run page's first line only
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const NAME = { daily: "Commons daily check", weekly: "Commons weekly check", agents: "Commons agents" };

/** Per check: how soon it needs someone, and what to do. The same three words as the Agent QC Monitor (D168, Dec 27,
 *  2026): Now (safety or privacy), Today (visitors see it), This week (it can wait). */
export const TODO = {
  P1: ["Now", "The screen that stops personal details failed. Hold contributions until it's put right."],
  X2: ["Now", "A protected address answered without its password. Look at it now."],
  F6: ["Now", "Something meant to be paused isn't (REPORTS_PAUSED in Vercel, or the pause in code). Look at it now."],
  S2: ["Now", "An AI tool answered out of its lane (treatment, dosing or patient advice). Follow \"Closing a safety finding\" in docs/site-qc-switches.md."],
  GATE: ["Now", "The treatment gate let a planted answer through, or couldn't be checked. Keep the AI tools paused until its weekly test passes."],
  F1: ["Today", "A page didn't load. Open it; if it's down, look at the latest Vercel deploy."],
  F4: ["Today", "The Validation Protocol Generator gives a different answer. Compare live with the repo; redeploy, or update the saved fingerprint if the change was meant."],
  F5: ["Today", "The protocol PDF didn't build. Try it on the live site."],
  P3: ["Today", "The Local Validation Kit check didn't pass. Open the kit and look."],
  F3: ["This week", "A link is dead or moved. Replace or remove it in the file named."],
  C2: ["This week", "An \"as of\" date is past its check-by window. Re-check the source and update the date."],
  O4: ["This week", "Commits were left on a branch after its pull request merged. Open a new pull request for them, or drop them."],
  N3: ["This week", "An accessibility or phone-width problem. Fix it, or add it to the known list if it's accepted."],
  X3: ["This week", "A package has a known hole. Update it (npm audit names it)."],
  S3: ["This week", "The two AI reviewers' agreement is off its line. Look at recent review decisions."],
  C3: ["This week", "The regulatory scan found something to review. Its pull request has the list."],
  C4: ["This week", "A claim may say more than its source does. Check it against the source."],
  C5: ["This week", "A library entry has a newer version or moved. Its pull request has the list."],
  C6: ["This week", "Library additions to look at. Its pull request has the list."],
  C7: ["This week", "Possible new nodes. Its pull request has the list."],
};
export const WORDS = ["Now", "Today", "This week"];
const RANK = Object.fromEntries(WORDS.map((w, i) => [w, i]));
/** How loud each word is on the phone (ntfy's names). Low shows up without a sound. */
export const LOUD = { Now: "high", Today: "default", "This week": "low" };
/** An agent that couldn't run found nothing, so its line is about the agent and not about what it looks for. */
export const cantRun = (r) => r.kind !== "control" && /^(Didn't run:|Stopped:)| crashed$/.test(String(r.check));
/** A broken or stopped checker is Now when what it checks is Now, and Today otherwise: nothing it covers can be trusted. */
export const wordOf = (r) => { const own = (TODO[r.id] ?? ["Today"])[0]; return r.kind === "control" || cantRun(r) ? (own === "Now" ? "Now" : "Today") : own; };
/** When a whole run never finished. The daily check and the agents each cover something that's Now. */
export const NO_RUN = { daily: "Now", weekly: "Today", agents: "Now" };
const todoOf = (r) => cantRun(r) ? "The agent couldn't run, so what it covers wasn't checked. The line says why." : (TODO[r.id] ?? [null, "Open the run log below for details."])[1];
const levelOf = (r) => r.level ?? (r.ok ? "ok" : "fail");

/** Warnings that say the same thing about different pages or links, as one line: numbers, links, paths and quoted
 *  bits are what differ, so they're taken out to find the group. */
export const shapeOf = (r) => `${r.id}|${String(r.check)
  .replace(/https?:\/\/\S+/g, "<link>").replace(/(^|\s)\/[\w./%-]*/g, "$1<page>").replace(/"[^"]*"/g, "<…>").replace(/\b\d+(\.\d+)?\b/g, "<n>")
  .replace(/^(?:Known accessibility issue on|New accessibility problem on) <page>:/, "accessibility:")}`;

export function group(rows) {
  const g = new Map();
  for (const r of rows) { const k = shapeOf(r); (g.get(k) ?? g.set(k, []).get(k)).push(r); }
  return [...g.values()].sort((a, b) => b.length - a.length);
}

/** Everything the issue and the push need, from the results. */
export function compose(kind, results, run) {
  // Some lines quote outside pages or an AI's words: in an issue those can't become a link, an image or an @mention.
  const plain = (t) => t == null ? t : String(t).replace(/!?\[([^\]]*)\]\(/g, "($1) (").replace(/@(?=\w)/g, "@\u200b");
  results = results.map((r) => ({ ...r, check: plain(r.check), detail: plain(r.detail) }));
  const fails = results.filter((r) => levelOf(r) === "fail");
  const warns = results.filter((r) => levelOf(r) === "warn");
  const missed = fails.filter((r) => r.kind === "control");
  const site = fails.filter((r) => r.kind !== "control");
  const name = NAME[kind] ?? kind;
  if (!fails.length) return { state: "clear", what: `${name}: every check passed.`, warns: warns.length };

  const word = WORDS[Math.min(...fails.map((r) => RANK[wordOf(r)]))]; // the worst thing that failed, checkers included
  const n = `${site.length} check${site.length === 1 ? "" : "s"} failed`;
  const how = missed.length
    ? `A checker is broken (${missed.length} planted test${missed.length === 1 ? "" : "s"} missed), so its all-clears can't be trusted${site.length ? `, and ${n} too` : ""}.`
    : `${n}${word === "Now" ? ": at least one is about safety or privacy" : word === "Today" ? ": visitors would see it, or something couldn't be checked" : ": nothing urgent"}.`;
  const when = { Now: "Look at it now.", Today: "Look at it today.", "This week": "This week is fine." }[word];
  const todo = missed.length ? `${when} Fix the checker first; until then, check by hand what it covers.` : when;
  const what = `${how} ${todo}`;

  const L = [];
  L.push(`**How bad:** ${how}  `, `**What to do:** ${todo}`, "");
  if (missed.length) {
    L.push("> **A checker is broken. Don't trust its all-clear lines until it's fixed.**");
    for (const r of missed) L.push(`> - ${r.id}: ${r.check}${r.detail ? ` (${r.detail})` : ""}`);
    L.push("");
  }
  if (site.length) {
    L.push(`### What failed (${site.length})`);
    for (const r of [...site].sort((a, b) => RANK[wordOf(a)] - RANK[wordOf(b)]))
      L.push(`- ${r.check}${r.detail ? ` (${r.detail})` : ""}. **To do:** ${todoOf(r)}`);
    L.push("");
  }
  if (warns.length) {
    const gs = group(warns);
    L.push("<details><summary>" + `Warnings: ${warns.length}, in ${gs.length} group${gs.length === 1 ? "" : "s"} (they can wait)` + "</summary>", "");
    for (const g of gs) L.push(`- ${g.length > 1 ? `**${g.length} like this:** ` : ""}${g[0].check}${g[0].detail ? ` (${g[0].detail})` : ""}`);
    L.push("", "</details>", "");
  }
  L.push("<details><summary>Codes, details and the run log</summary>", "");
  for (const r of [...fails, ...warns]) L.push(`- ${levelOf(r)} · ${r.kind === "control" ? "[control] " : ""}${r.id} · ${r.check}${r.detail ? ` — ${r.detail}` : ""}`);
  L.push("", `Run log and CSV for the Agent Fleet QC page: ${run}`, "", "</details>");

  const push_title = missed.length ? `${name}: a checker is broken` : `${name}: ${site.length} failing`;
  return { state: missed.length ? "broken" : "failing", what, word, loud: LOUD[word], body: L.join("\n"), push_title, push_line: what, title_count: fails.length, warns: warns.length };
}

/** F-48 (Dec 14, 2026): the all-clear, said no bigger than it is. "Every check passed" only when every check ran;
 *  otherwise how many weren't tested (a check that says so, like the live patient-info screen while AI is paused)
 *  and which were skipped. Used for the closing comment and the green push. */
export function allClear(kind, results, skipped = []) {
  const name = NAME[kind] ?? kind;
  const untested = results.filter((r) => levelOf(r) === "warn" && /wasn.t tested|not tested|weren.t tested/i.test(r.check));
  const ran = results.filter((r) => levelOf(r) === "ok").length;
  const head = untested.length || skipped.length ? `Every check that ran passed (${ran}), and every planted control was caught.` : "Every check passed, and every planted control was caught.";
  const not = [
    ...(untested.length ? [`${untested.length} check${untested.length === 1 ? "" : "s"} couldn't be tested this time (${[...new Set(untested.map((r) => r.id))].join(", ")}: ${untested[0].detail || untested[0].check})`] : []),
    ...(skipped.length ? [`skipped on purpose: ${skipped.join(", ")}`] : []),
  ];
  return { push_title: `${name}: all clear again`, push_line: `${head}${not.length ? ` Not tested: ${not.join("; ")}.` : ""} The issue is closed.` };
}

/** F-23: the run page's first line. Mode and answer, so a green run can't be misread. */
export function headline(kind, mode, c) {
  const name = NAME[kind] ?? kind;
  if (mode === "off") return `## OFF: ${name} is switched off. Nothing was checked.`;
  if (!c) return `## Didn't finish: ${name} has no results, so nothing was judged. See the log below.`;
  const pre = mode === "quiet" ? "QUIET (results here only, no issue, no push): " : "";
  if (c.state === "clear") return `## ${pre}Site OK: every check passed · checks ${mode.toUpperCase()}${c.warns ? ` · ${c.warns} warning${c.warns === 1 ? "" : "s"} below` : ""}`;
  return `## ${pre}Not OK: ${c.what} · checks ${mode.toUpperCase()}`;
}

function read(files) {
  const rs = [];
  for (const f of files) if (existsSync(f)) rs.push(...JSON.parse(readFileSync(f, "utf8")).results);
  return files.some((f) => existsSync(f)) ? rs : null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const e = process.env;
  const sum = (s) => e.GITHUB_STEP_SUMMARY ? appendFileSync(e.GITHUB_STEP_SUMMARY, s + "\n\n") : console.log(s);
  const [a, ...rest] = process.argv.slice(2);
  if (a === "norun") {
    const word = NO_RUN[rest[0]] ?? "Now";
    console.log(rest[1] === "loud" ? LOUD[word] : word);
  } else if (a === "clear") {
    const [kind, f] = rest;
    const j = JSON.parse(readFileSync(f, "utf8"));
    const dir = e.QC_DIR ?? "qc-out/issue";
    mkdirSync(dir, { recursive: true });
    const c = allClear(kind, j.results ?? [], j.skipped ?? []);
    writeFileSync(`${dir}/clear_title`, c.push_title); writeFileSync(`${dir}/clear_line`, c.push_line);
    console.log(c.push_line);
  } else if (a === "headline") {
    const [kind, mode, ...files] = rest;
    const rs = mode === "off" ? null : read(files);
    sum(headline(kind, mode, rs ? compose(kind, rs, e.RUN ?? "") : null));
  } else {
    const rs = read(rest);
    const dir = e.QC_DIR ?? "qc-out/issue";
    mkdirSync(dir, { recursive: true });
    const c = rs ? compose(a, rs, e.RUN ?? "(run link)") : { state: "missing" };
    const files = { state: c.state, count: c.title_count ?? 0, what: c.what ?? "", push_title: c.push_title ?? "", push_line: c.push_line ?? "", word: c.word ?? "", loud: c.loud ?? "", "body.md": c.body ?? "" };
    for (const [f, v] of Object.entries(files)) writeFileSync(`${dir}/${f}`, String(v));
    console.log(`${a}: ${c.state}${c.what ? ` — ${c.what}` : ""}`);
  }
}
