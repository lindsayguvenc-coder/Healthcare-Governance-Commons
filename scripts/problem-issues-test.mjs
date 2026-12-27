// Planted cases for the switch: the alarm a run sends (scripts/run-alert.mjs), and one issue per problem that follows
// the records (scripts/problem-issues.mjs). Nothing here reaches GitHub or the phone.
import { act, bodyOf, plan, titleOf } from "./problem-issues.mjs";
import { alertOf } from "./run-alert.mjs";
let failed = 0;
const check = (name, ok) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) failed++; };
const R = "o/n";

// The alarm
const at = { run: "RUN", page: "PAGE", pulls: "PULLS" }, res = (...results) => ({ results });
const f = (id, level = "fail", kind = "check") => ({ id, check: `${id} thing`, level, kind });
let a = alertOf("weekly", [res(f("F3"), f("F5")), res(f("N3"))], at);
check("three failures: one alarm, with the highest word's loudness, opening the records", a.push && a.priority === "default" && a.link === "PAGE" && /today/.test(a.body));
check("a clean run sends nothing itself", !alertOf("weekly", [res(f("F3", "ok")), res()], at).push);
a = alertOf("weekly", [res(f("F3", "ok")), null], at); check("half the weekly run missing is a failure", a.push && /1 failing/.test(a.title));
a = alertOf("daily", [null], at); check("a run that never finished: loud, and opens the run", a.push && a.priority === "high" && a.link === "RUN" && /didn't run/.test(a.title));
a = alertOf("agents", [res(f("S2"))], { ...at, branch: "fix" }); check("a branch run says it's a branch and opens the run", /on a branch/.test(a.title) && a.link === "RUN");
a = alertOf("agents", [res(f("S2", "ok"))], { ...at, prs: "#1, #2", prCount: "2" }); check("clean agents with reports waiting: the reports push", a.push && a.link === "PULLS" && a.priority === "default");

// The issues, against a pretend GitHub that can fail
function hub(issues = [], fail = () => false) {
  const list = structuredClone(issues); let n = 200; const log = [];
  const get = (x) => list.find((i) => i.number === x);
  const go = (what, x, fn) => { if (fail(what, x)) throw new Error("GitHub said no"); log.push(`${what} ${x}`); return fn?.(); };
  return { list, log, repo: R, create: (title, body) => go("create", title, () => (list.push({ number: ++n, state: "open", title, body, closed_at: null }), n)), edit: (x, o) => go("edit", x, () => Object.assign(get(x), o)),
    comment: (x, b) => go("comment", x, () => log.push(b)), close: (x) => go("close", x, () => Object.assign(get(x), { state: "closed", closed_at: "2027-02-01T00:00:00Z" })), reopen: (x) => go("reopen", x, () => Object.assign(get(x), { state: "open" })) };
}
const sync = (s, h) => act(s, plan(s, h.list, R), h);
const rec = (id, key, x = {}) => ({ id, key, title: `${id} thing`, word: "This week", opened: "2026-12-20T00:00:00Z", openedRun: 1, last: "2026-12-27T00:00:00Z", lastRun: 2, times: 2, ids: [key.split("|")[1]], series: id, ...x });
const shut = { closed: "2026-12-28T00:00:00Z", closedRun: 3, how: "The same check passed." };

// Switch day, shaped like the real one: #130 with one of its three still open, #134 with one safety finding.
let s = { records: [rec("P-010", "site-weekly|N3|x", { ...shut, issue: 130 }), rec("P-012", "site-agents|S2|A Tool", { word: "Now", hand: "it's a safety finding", issue: 134 }), rec("P-013", "site-weekly|F3|https://a.org", { issue: 130 })] };
let h = hub([{ number: 130, state: "open", title: "Site weekly: 1 failing (This week)", body: "wall" }, { number: 134, state: "open", title: "Site agents: 1 need you (This week)", body: "- fail · S2 · x" }, { number: 79, state: "open", title: "C5: 18 library pages", body: "" }]);
sync(s, h);
const g = (n) => h.list.find((i) => i.number === n);
check("switch day: the open problem gets its own issue, with its first date", g(201)?.title === "P-013 · This week · P-013 thing" && /\*\*Opened:\*\* Dec 19, 2026/.test(g(201).body));
check("… the old bunched issue closes, and says where it went", g(130).state === "closed" && h.log.some((l) => /P-013: #201, open since Dec 19, 2026/.test(l)));
check("… the safety finding keeps its own old issue, still open, renamed", g(134).state === "open" && g(134).title.startsWith("P-012 · Now") && s.issues["P-012"].n === 134);
check("… the already closed problem gets no issue, and an issue that isn't one of these is left alone", h.list.length === 4 && g(79).state === "open");
let before = h.log.length; sync(s, h); check("run again: nothing changes", h.log.length === before);
s.records[2] = { ...s.records[2], times: 3, last: "2027-01-03T00:00:00Z" }; before = h.log.length; sync(s, h);
check("seen again: the issue's own text is updated, with no comment and no new issue", h.log.slice(before).join() === "edit 201" && /3 times/.test(g(201).body));
Object.assign(s.records[2], { ...shut, closed: "2027-01-10T00:00:00Z" }); sync(s, h); check("the check passes: its issue closes", g(201).state === "closed" && s.issues["P-013"].shut);
g(201).state = "open"; before = h.log.length; sync(s, h); check("someone opens a finished one again: it's left as they put it", h.log.length === before && g(201).state === "open");

// An agents issue nobody's safety record took over is never closed by guessing
h = hub([{ number: 134, state: "open", title: "Site agents: 1 need you (Now)", body: "S2 · x" }]); s = { records: [] };
check("an old agents issue with no record to take it over is left open for a person", /left #134 open/.test(sync(s, h).join()) && h.list[0].state === "open");

// Closed early by a person
s = { records: [rec("P-020", "site-weekly|F3|https://b.org")], issues: { "P-020": { n: 50 } } };
h = hub([{ number: 50, state: "closed", title: titleOf(s.records[0]), body: bodyOf(s.records[0], R), closed_at: "2026-12-28T00:00:00Z" }]);
sync(s, h); check("she closed it after the last run: left closed until the next one", h.list[0].state === "closed");
s.records[0].last = "2027-01-03T00:00:00Z"; sync(s, h); check("… and it still fails: the same issue opens again and says so", h.list[0].state === "open" && h.log.some((l) => /failed again on Jan 2, 2027/.test(l)));

// GitHub failing partway
s = { records: [rec("P-030", "site-weekly|F3|https://c.org"), rec("P-031", "site-weekly|F5|y")] }; h = hub([], (w, x) => w === "create" && /P-031/.test(x));
let threw = false; try { sync(s, h); } catch { threw = true; }
check("GitHub refuses the second: it fails out loud, and remembers the first", threw && s.issues["P-030"].n === 201 && !s.issues["P-031"]);
delete s.issues; sync(s, hub(h.list)); check("… even if that was lost too, the first is found again, not made twice", s.issues["P-030"].n === 201);

s = { records: [rec("P-040", "site-weekly|F3|z", { title: "says @someone and ![x](http://evil.example)", quiet: true })] };
h = hub(); sync(s, h); check("a quiet run's problem gets no issue", h.list.length === 0);
check("outside words in an issue can't mention anyone or load a picture", !/@\w|!\[|\]\(http:\/\/evil/.test(titleOf(s.records[0]) + bodyOf(s.records[0], R)));
console.log(failed ? `\n${failed} planted case(s) failed` : "\nEvery planted case passed."); process.exit(failed ? 1 : 0);
