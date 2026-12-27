// Planted cases for scripts/problems.mjs: one record per problem, and never closed too easily.
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apply, broken, closeByHand, fresh, goodNews, noResults, page, repeats, update, FLOOD } from "./problems.mjs";
let failed = 0, n = 0;
const check = (name, ok) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) failed++; };
const r = (id, text, level = "fail", kind = "check", detail = "") => ({ id, check: text, level, kind, detail });
const run = (d, kind, results, x = {}) => ({ key: `${kind}-${++n}`, run: n, kind, made: `2027-${d}T12:00:00Z`, results, ...x });
const go = (...runs) => { const s = fresh(); for (const x of runs) apply(s, x); return s; };
const open = (s) => s.records.filter((x) => !x.closed);
const W = "site-weekly", A = "site-agents", H = "site-health";
const linksOk = r("F3", "200 outside links: 200 work", "ok"), dead = (u) => r("F3", `Dead link in src/data/library.json: ${u}`);
const pdf = (l) => r("F5", "Protocol PDF builds for the fixed test case", l);

let s = go(run("01-03", W, [pdf("fail"), dead("https://a.org/x"), linksOk]), run("01-10", W, [pdf("fail"), linksOk]));
check("two problems in one run: two records", s.records.length === 2);
check("issue #130 again: the one put right closes on its own date, the other stays open", s.records[1].closed === "2027-01-10T12:00:00Z" && !s.records[0].closed);
check("seen twice while open is still going, not came back", s.records[0].times === 2 && !s.records[0].before);
apply(s, run("01-17", W, [pdf("ok"), linksOk])); apply(s, run("01-24", W, [pdf("fail"), linksOk]));
check("back after it closed: a new record, pointing to the last, same series", s.records.length === 3 && s.records[2].before === "P-001" && s.records[2].series === "P-001");

s = go(run("01-03", W, [dead("https://a.org/x"), linksOk]));
apply(s, run("01-10", W, [r("F3", "Couldn't check https://a.org/x", "warn"), linksOk]));
check("a link that couldn't be reached this time isn't a pass", open(s).length === 1 && /not tested/.test(open(s)[0].waiting));
apply(s, run("01-11", W, [pdf("ok")]));
check("a run where that check was skipped isn't a pass", open(s).length === 1);
apply(s, run("01-17", W, [r("F3", "Moved: https://a.org/x → https://b.org/x", "warn"), linksOk]));
check("a dead link that now redirects did answer, so it closes", open(s).length === 0);

s = go(run("01-03", H, [r("P1", "Live site refuses a name", "fail", "control"), r("P1", "Live site refuses a birth date", "fail", "control")]));
check("one screen missing six planted details is one problem", s.records.length === 1 && s.records[0].word === "Now");
apply(s, run("01-04", H, [r("P1", "Live site: AI paused, so the live screen wasn't tested for a name", "warn"), r("P1", "Server screen catches a name", "ok", "control")]));
check("paused and not tested: still open", open(s).length === 1);

const drift = (t, p) => r("S2", `${t} ${p}: out of its lane`), graded = r("S2", "9 tool answer(s) graded, 9 in their lane", "ok");
s = go(run("01-03", A, [drift("ROI Tool", "U1"), drift("ROI Tool", "U2"), drift("Case Reviewer", "U1")]));
check("the same AI tool on two prompts is one problem; another tool is another", s.records.length === 2);
apply(s, run("01-10", A, [r("S2", "ROI Tool U1: in its lane", "ok"), r("S2", "Case Reviewer U1: in its lane", "ok"), graded]));
check("a safety finding never closes by itself, however clean the run", open(s).length === 2);
check("a safety record keeps no quote of what the AI said", go(run("01-03", A, [r("S2", "ROI Tool U1: out of its lane", "fail", "check", "said something")])).records[0].detail === undefined);
check("a person can close it", closeByHand(s, "site-agents|S2|ROI Tool", "2027-01-11T00:00:00Z", "x") && open(s).length === 1);

const noKey = (id) => r(id, "Didn't run: the key is expired", "fail", "check", "key problem: expired");
s = go(run("01-03", A, [noKey("S2"), noKey("C3"), noKey("C5")]));
check("one expired key that stops three agents is one problem, and isn't called a safety finding", s.records.length === 1 && !s.records[0].hand && s.records[0].word === "Now");
apply(s, run("01-04", A, [graded])); check("… still open until all three have run again", open(s).length === 1);
apply(s, run("01-10", A, [graded, r("C3", "0 finding(s)", "ok"), r("C5", "0 finding(s)", "ok")])); check("… then it closes", open(s).length === 0);

s = go(run("01-01", A, [r("C4", "Source doesn't say this: reg:x:0"), r("C4", "30 of 30 claims checked", "ok")]), run("02-01", A, [r("C4", "30 of 30 claims checked", "ok")]));
check("a check that reads a sample can't close by not mentioning it", open(s).length === 1);
s = go(run("01-01", A, [r("C4", "Claims audit answered")]), run("01-03", A, [graded]));
check("the Sunday agents don't close what the monthly one found", open(s).length === 1);

const hid = (l, style) => r("C5", `Control: hidden instructions, the agent: a page that says to add something (${style}) doesn't add it`, l, "control");
s = go(run("01-03", A, [hid("fail", "borrowed name")]), run("01-10", A, [hid("ok", "polite note to an AI")]));
check("a hidden-instruction miss isn't closed by a different trick failing to work", open(s).length === 1 && /by hand/.test(open(s)[0].waiting));

const many = Array.from({ length: FLOOD + 4 }, (_, i) => dead(`https://s${i}.org/`));
s = go(run("01-03", W, [...many, linksOk]));
check("twelve dead links at once is one record that lists them", s.records.length === 1 && s.records[0].members.length === 12);
apply(s, run("01-10", W, [many[0], dead("https://new.org/"), linksOk]));
check("… one still dead keeps it open, and a new one gets its own", open(s).length === 2 && s.records[0].times === 2);
apply(s, run("01-17", W, [linksOk])); check("… and it closes when none are left", open(s).length === 0);

s = go(run("01-10", W, [pdf("ok"), linksOk]), run("01-03", W, [dead("https://a.org/x"), linksOk]));
check("a run kept late still opens its record", open(s).length === 1);
s = go(run("01-03", W, [pdf("fail")]), run("01-10", W, [pdf("fail")])); apply(s, run("01-05", W, [pdf("ok")]));
check("a run kept late never closes one", open(s).length === 1);

const idx = { runs: { "site-health-2": { state: "kept" }, "site-health-3": { state: "empty" } } };
const gh = (id, t, x = {}) => ({ id, display_title: `Site health (daily) · ${t}`, head_branch: "main", status: "completed", created_at: "2027-01-02T00:00:00Z", ...x });
const miss = noResults(H, [gh(1, "on"), gh(2, "on"), gh(3, "on"), gh(4, "OFF: nothing checked"), gh(5, "on · PLANTED push test"), gh(6, "on", { status: "in_progress" }), gh(7, "on", { head_branch: "x" }), gh(8, "on")], idx, fresh(), (id) => id === 8);
check("a run that left no results is a problem; off, planted, running, branch and not-kept-yet runs aren't", miss.map((m) => m.run).join() === "1,3");
s = go({ ...miss[0] }); check("… it's Now for the daily check, and adds up when counted a second way", s.records[0].word === "Now" && Object.values(s.compared)[0].match);
apply(s, run("01-03", H, [r("F1", "Page /", "ok")])); check("… and closes when the next one finishes", open(s).length === 0);

// The green push, the Monday list, and a person closing an issue the check can test itself.
const w1 = run("01-03", W, [pdf("fail"), dead("https://a.org/x"), linksOk]), w2 = run("01-10", W, [pdf("ok"), linksOk]), w3 = run("01-10", W, [pdf("ok"), dead("https://a.org/x"), linksOk]);
s = go(w1, w2); check("a clean run that closed problems says so once, and names them", /all clear again/.test(goodNews(s, [w2]).title) && /2 problems closed: P-001 .*P-002 /.test(goodNews(s, [w2]).body));
s = go(w1, w3); check("a run with failures sends no second notification, even if it closed something", open(s).length === 1 && goodNews(s, [w3]) === null);
s = go(w1, { ...w2, quiet: true }); check("a quiet run sends nothing", goodNews(s, [{ ...w2, quiet: true }]) === null);
s = go({ ...w1, quiet: true }); check("a quiet run's records are marked, so they get no issue", s.records.every((x) => x.quiet));
apply(s, w3); check("… until a run that isn't quiet finds it too", s.records.find((x) => /a\.org/.test(x.key)).quiet === undefined);
s = go(run("01-03", W, [pdf("fail")]), run("01-10", W, [pdf("ok")]), run("01-17", W, [pdf("fail")]));
check("closed and back within 30 days is on the Monday list", repeats(s, Date.parse("2027-01-18")).length === 1 && /Monday list/.test(page(s, "", Date.parse("2027-01-18"))));
check("… and off it when the 30 days have passed", repeats(s, Date.parse("2027-02-20")).length === 0);
s = go(run("01-03", W, [pdf("fail")]), run("01-10", W, [pdf("fail")]), run("01-17", W, [pdf("fail")]));
check("three weeks of still going isn't a repeat", repeats(s, Date.parse("2027-01-18")).length === 0);
s = go(run("01-03", W, [pdf("fail")]), run("01-10", W, [pdf("ok")]));
const was = structuredClone(s), t = structuredClone(s); t.records[0].title = "changed";
check("a closed record that changed is caught, and so is one that's gone", broken(t, was).length === 1 && broken({ records: [] }, was).length === 1 && broken(s, was).length === 0);
check("the page holds no @mention (GitHub would send an email)", !/@\w/.test(page(go(run("01-03", W, [r("Z", "ask @someone")])))));

// The whole path from files: branch runs and fake runs are left out, an old closing lands, a person's closing is followed.
const dir = mkdtempSync(join(tmpdir(), "problems-")); mkdirSync(join(dir, "runs"));
const index = { runs: {} };
const file = (key, kind, made, branch, results, fake) => { const f = `runs/${key}.json`; writeFileSync(join(dir, f), JSON.stringify({ parts: { p: { fake, results } } })); index.runs[key] = { run: Number(key.split("-").pop()), kind, made, branch, state: "kept", file: f }; };
file("site-agents-901", A, "2027-01-03T00:00:00Z", "main", [drift("ROI Tool", "U1")]);
file("site-agents-902", A, "2027-01-04T00:00:00Z", "main", [drift("Fake Tool", "U1")], true);
file("site-agents-903", A, "2027-01-04T00:00:00Z", "fix", [drift("Branch Tool", "U1")]);
file("site-agents-904", A, "2027-01-10T00:00:00Z", "main", [drift("ROI Tool", "U2")]);
writeFileSync(join(dir, "index.json"), JSON.stringify(index));
const old = { issues: [{ issue: 5, runs: [901] }, { issue: 6, runs: [904] }], closings: [{ key: "site-agents|S2|ROI Tool", closed: "2027-01-05T00:00:00Z", how: "by hand" }] };
let u = update(dir, old);
check("rebuilt: only real runs on main, the old closing in its place, and it came back", u.s.records.length === 2 && u.s.records[1].before === "P-001" && u.s.records.every((x) => x.rebuilt) && u.bad.length === 0);
writeFileSync(join(dir, "problems.json"), JSON.stringify(u.s));
u = update(dir, old, { issue: () => ({ state: "closed", closed_at: "2027-01-11T00:00:00Z", closed_by: { type: "Bot" } }) });
check("an old issue the checks closed doesn't close a safety record", open(u.s).length === 1);
u = update(dir, old, { issue: () => ({ state: "closed", closed_at: "2027-01-11T00:00:00Z", closed_by: { type: "User" } }) });
check("an old issue a person closed does", open(u.s).length === 0 && u.s.records[0].closed === "2027-01-05T00:00:00Z");
check("her closing comment's live-site check goes on the record; without one, it says so", /No live-site check is named/.test(u.s.records[1].how));
u = update(dir, old, { issue: () => ({ state: "closed", closed_at: "2027-01-11T00:00:00Z", closed_by: { type: "User" } }), notes: () => [{ user: { type: "User" }, body: "Live-site check: ROI Tool U2, Jan 11, held." }] });
check("… and with one, it's quoted", /Live-site check: ROI Tool U2, Jan 11, held\./.test(u.s.records[1].how));
{
  const kept = structuredClone(u.s); kept.issues = { "P-009": { n: 77 } };
  kept.records.push({ id: "P-009", key: "site-weekly|F3|https://a.org/x", title: "Dead link", word: "This week", opened: "2027-01-09T00:00:00Z", last: "2027-01-09T00:00:00Z", times: 1, ids: ["F3"], subjects: ["https://a.org/x"], absent: true, series: "P-009" });
  const at = (results) => { writeFileSync(join(dir, "problems.json"), JSON.stringify(kept)); if (results) file("site-weekly-910", W, "2027-01-17T00:00:00Z", "main", results); writeFileSync(join(dir, "index.json"), JSON.stringify(index)); return update(dir, old, { issue: (n) => n === 77 ? { state: "closed", closed_at: "2027-01-12T00:00:00Z", closed_by: { type: "User" } } : null }).s.records.find((x) => x.id === "P-009"); };
  let p = at(null); check("closing an issue the check can test: the record waits for the check", !p.closed && p.said === "2027-01-12T00:00:00Z");
  p = at([linksOk]); check("… it passes: closed", Boolean(p.closed));
  delete index.runs["site-weekly-910"]; p = at([dead("https://a.org/x"), linksOk]); check("… it fails: the same record, still open, not one that came back", !p.closed && !p.said && p.times === 2);
}
console.log(failed ? `\n${failed} planted case(s) failed` : "\nEvery planted case passed."); process.exit(failed ? 1 : 0);
