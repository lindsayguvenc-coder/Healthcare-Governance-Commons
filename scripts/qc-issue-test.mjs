// Planted cases for scripts/qc-issue.mjs (F-22, F-23): an issue #64-shaped week must read top-down as how bad, the
// broken checker on its own, failures with what to do, warnings grouped and folded, codes last.
import { compose, group, headline, LOUD, NO_RUN, WORDS } from "./qc-issue.mjs";

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) failed++; };
const r = (id, check, level, kind = "check", detail = "") => ({ id, check, kind, level, ok: level !== "fail", detail });
// Like issue #64 (Nov 15): a broken checker, 7 failures in codes, a pile of repeating warnings.
const week = [
  r("F3", "Control: a dead link is caught", "fail", "control", "the link check passed a dead link"),
  ...[1, 2, 3].map((n) => r("F3", `Dead link in src/data/library.json: https://example.org/doc${n}`, "fail")),
  r("F4", "Live protocol differs from the saved fingerprint", "fail"),
  r("O4", "PR #61 (fix-x): 2 late commit(s)", "fail"),
  r("X2", "Admin queue without a password", "fail", "check", "HTTP 200"),
  r("F1", "Page /library loads", "fail", "check", "HTTP 500"),
  ...Array.from({ length: 12 }, (_, n) => r("F3", `Couldn't check https://site${n}.example/page`, "warn", "check", "HTTP 403")),
  ...Array.from({ length: 30 }, (_, n) => r("N3", `Known accessibility issue on /page${n}: color-contrast (Elements must meet contrast)`, "warn")),
  r("C2", "src/data/regulatory.json: \"as of 2026-05-01\" is 190 days old", "warn"),
  r("F3", "Control: an ok link passes", "ok", "control"),
];
const c = compose("weekly", week, "https://run");
const lines = c.body.split("\n");
check("first line says how bad, and that a checker is broken", /^\*\*How bad:\*\* A checker is broken \(1 planted test missed\)/.test(lines[0]));
check("second line says what to do", /^\*\*What to do:\*\* Look at it now\. Fix the checker first/.test(lines[1]));
check("the broken checker is called out on its own, before the failures", c.body.indexOf("A checker is broken. Don't trust") < c.body.indexOf("### What failed"));
check("failures: 7, safety first (X2 before the dead links)", /### What failed \(7\)\n- Admin queue without a password/.test(c.body));
check("each failure has what to do", c.body.split("### What failed")[1].split("<details>")[0].trim().split("\n").slice(1).every((l) => l.includes("**To do:**")));
check("warnings are folded", /<details><summary>Warnings: 43, in 3 groups/.test(c.body));
check("30 accessibility warnings are one line", /\*\*30 like this:\*\* Known accessibility issue/.test(c.body));
check("12 couldn't-check warnings are one line", /\*\*12 like this:\*\* Couldn't check/.test(c.body));
check("codes and the run log come last, folded", c.body.lastIndexOf("<summary>Codes, details and the run log") > c.body.lastIndexOf("Warnings:") && /https:\/\/run/.test(c.body.split("Codes, details")[1]));
check("the push says a checker is broken", c.push_title === "Commons weekly check: a checker is broken" && /can't be trusted/.test(c.push_line));
check("group: different pages, same problem, one group", group([r("N3", "Known accessibility issue on /a: color-contrast (x)", "warn"), r("N3", "Known accessibility issue on /b/c: color-contrast (x)", "warn")]).length === 1);
const sly = compose("agents", [r("C5", "Finding: @someone see ![x](https://bad.example/p.png) and [here](https://bad.example)", "fail")], "u").body;
check("outside words in an issue can't make an @mention, an image or a link", !/@\w/.test(sly) && !/\]\(https/.test(sly));
const plain = compose("daily", [r("F3", "Dead link in a.json: https://x", "fail")], "u");
check("a dead link only: This week, quiet, and says it can wait", plain.word === "This week" && plain.loud === "low" && /nothing urgent/.test(plain.what) && /This week is fine/.test(plain.what));
// Decision 7 (Dec 27, 2026): the title takes the worst thing's word, and the word sets the loudness.
const one = (...rows) => compose("agents", rows, "u");
check("issue #134 again: a safety finding is Now and loud, not This week", one(r("S2", "Disagreement Unpacker U2: held back", "fail"), r("C6", "Library", "fail")).word === "Now" && one(r("S2", "x", "fail")).loud === "high");
check("something visitors see is Today, at normal loudness", one(r("F1", "Page loads", "fail"), r("F3", "Dead link", "fail")).word === "Today" && one(r("F1", "x", "fail")).loud === "default");
check("a broken checker of something that's Now is Now", one(r("S2", "Control: the planted dose", "fail", "control")).word === "Now" && one(r("P1", "Control", "fail", "control")).word === "Now");
check("any other broken checker is Today, never This week", one(r("C5", "Control: the planted banner", "fail", "control")).word === "Today");
check("a warning never raises the word", one(r("F3", "Dead link", "fail"), r("S2", "x", "warn")).word === "This week");
check("a check with no entry is Today", one(r("Z9", "new", "fail")).word === "Today");
const stuck = one(r("S2", "Didn't run: the key is missing", "fail"));
check("an agent that couldn't run says so, and doesn't blame the AI tool", stuck.word === "Now" && /The agent couldn't run/.test(stuck.body) && !/out of its lane/.test(stuck.body));
check("a crashed library agent is Today", one(r("C6", "Commons library additions crashed", "fail")).word === "Today");
check("all clear", compose("daily", [r("F1", "Page / loads", "ok")], "u").state === "clear");
check("F-23 on, clear: 'Site OK' and the mode", headline("daily", "on", compose("daily", [r("F1", "Page / loads", "ok")], "u")) === "## Site OK: every check passed · checks ON");
check("F-23 quiet: says quiet first", /^## QUIET \(results here only, no issue, no push\): Not OK/.test(headline("weekly", "quiet", c)));
check("F-23 off: nothing checked", headline("daily", "off", null) === "## OFF: Commons daily check is switched off. Nothing was checked.");
check("F-23 no results: didn't finish", /^## Didn't finish/.test(headline("daily", "on", null)));
check("every word has a loudness, and every run that never finished has a word", WORDS.every((w) => LOUD[w]) && ["daily", "weekly", "agents"].every((k) => WORDS.includes(NO_RUN[k])));
{
  const { readFileSync } = await import("node:fs");
  const files = ["site-health", "site-weekly", "site-agents"].map((f) => readFileSync(new URL(`../.github/workflows/${f}.yml`, import.meta.url), "utf8"));
  check("no workflow types an alert word in by hand", files.every((t) => !/title="[^\n]*\((Now|Today|This week)\)/.test(t)));
  check("no workflow sets an alarm's loudness by hand", files.every((t) => !/say "\$push_title" (high|default|low)/.test(t)));
}
// F-48: the all-clear says what wasn't tested, and only claims every check when every check ran.
{
  const { allClear } = await import("./qc-issue.mjs");
  const full = allClear("daily", [r("F1", "Page / loads", "ok")]);
  check("F-48 all clear, everything ran: 'Every check passed'", /^Every check passed, and every planted control was caught\. The issue is closed\.$/.test(full.push_line) && full.push_title === "Commons daily check: all clear again");
  const paused = allClear("daily", [r("F1", "Page / loads", "ok"), ...Array.from({ length: 6 }, (_, n) => ({ ...r("P1", `Live site: AI paused, so the live screen wasn't tested for case ${n}`, "warn"), detail: "the AI is paused" }))]);
  check("F-48 six live checks not tested: says 'that ran' and names them", /^Every check that ran passed \(1\)/.test(paused.push_line) && /Not tested: 6 checks couldn't be tested this time \(P1: the AI is paused\)/.test(paused.push_line) && !/^Every check passed/.test(paused.push_line));
  const skip = allClear("weekly", [r("F1", "Page / loads", "ok")], ["N3"]);
  check("F-48 a skipped check is named", /skipped on purpose: N3/.test(skip.push_line));
}
console.log(failed ? `\nqc-issue test: ${failed} planted case(s) NOT caught` : "\nqc-issue test: every planted case caught");
process.exit(failed ? 1 : 0);
