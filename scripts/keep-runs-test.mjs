// Planted tests for scripts/keep-runs.mjs: made-up run downloads, real zip files, no network. Run by checks.yml.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { notKept, readZip, results, runsOf, save, waiting } from "./keep-runs.mjs";

let bad = 0;
const check = (what, ok) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) bad++; };
const throws = (f, re) => { try { f(); return false; } catch (e) { return re.test(e.message); } };
const tmp = mkdtempSync(join(tmpdir(), "keep-"));

const health = JSON.stringify({ agent: "daily", time: "2026-12-01T00:00:00Z", skipped: [], results: [
  { id: "F1", check: "Page loads", kind: "check", ok: true, detail: "" }, { id: "P1", check: "Control", kind: "control", ok: false, detail: "HTTP 503" }] });
const weekly = JSON.stringify({ agent: "weekly", results: [{ id: "F3", check: "Dead link", kind: "check", level: "fail", ok: false, detail: "404" }, { id: "F3", check: "Moved", kind: "check", level: "warn", ok: true }] });
const agents = JSON.stringify({ agent: "agents", fake: true, results: [{ id: "S2", check: "Lane", kind: "check", level: "ok", ok: true }] });

function zip(name, files) {
  const d = join(tmp, name); mkdirSync(d, { recursive: true });
  for (const [f, t] of Object.entries(files)) writeFileSync(join(d, f), t);
  execFileSync("zip", ["-qr", join(tmp, `${name}.zip`), "."], { cwd: d });
  return join(tmp, `${name}.zip`);
}
const A = (id, name, made, more = {}) => ({ id, name, created_at: made, expired: false, workflow_run: { head_branch: "main", head_sha: "abc" }, ...more });
const zips = {
  1: zip("one", { "site-health.json": health, "lane-secret.txt": "AN AI ANSWER THAT MUST NOT BE KEPT" }),
  2: zip("two", { "site-weekly.json": weekly }),
  3: zip("three", { "site-agents.json": agents }),
  4: zip("four", { "notes.txt": "key check only" }),
  5: zip("five", { "site-health.json": "{ cut off" }),
};
const list = [
  A(2, "site-weekly-200", "2026-12-06T00:00:00Z"), A(1, "site-health-100", "2026-12-01T00:00:00Z"), A(3, "site-agents-300", "2026-12-07T00:00:00Z"),
  A(4, "site-agents-400", "2026-12-08T00:00:00Z"), A(5, "site-health-500", "2026-12-09T00:00:00Z"),
  A(6, "site-health-600", "2026-08-01T00:00:00Z", { expired: true }), A(7, "library-tops", "2026-12-01T00:00:00Z"), A(8, "site-health-../../x", "2026-12-01T00:00:00Z"),
];
const open = (r) => readZip(zips[r.id], r.kind);
const dir = join(tmp, "records");

check("only the three checks' runs are picked up, oldest first", runsOf(list).map((r) => r.run).join() === "600,100,200,300,400,500");
const first = save(dir, list, open);
check("three runs are kept", first.did.kept.join() === "site-health-100,site-weekly-200,site-agents-300");
const h = JSON.parse(readFileSync(join(dir, "runs/2026/site-health-100.json"), "utf8"));
check("the results come through whole", h.parts["site-health.json"].results.length === 2 && h.parts["site-health.json"].results[1].level === "fail" && h.parts["site-health.json"].results[1].kind === "control" && h.parts["site-health.json"].results[1].detail === "HTTP 503");
check("nothing else in the download is kept", !JSON.stringify(h).includes("MUST NOT") && !existsSync(join(dir, "lane-secret.txt")));
check("a warning stays a warning", JSON.parse(readFileSync(join(dir, "runs/2026/site-weekly-200.json"), "utf8")).parts["site-weekly.json"].results[1].level === "warn");
check("a weekly run with its browser half missing says so", first.index.runs["site-weekly-200"].missing.join() === "site-browser.json");
check("a fake run is marked fake", JSON.parse(readFileSync(join(dir, "runs/2026/site-agents-300.json"), "utf8")).parts["site-agents.json"].fake === true);
check("a run with no results is written down as empty", first.index.runs["site-agents-400"].state === "empty");
check("a run GitHub deleted first is written down as lost", first.index.runs["site-health-600"].state === "lost");
check("a broken file is a problem and isn't marked as kept", first.did.problems.length === 1 && /site-health-500/.test(first.did.problems[0]) && !first.index.runs["site-health-500"]);

const second = save(dir, list, (r) => { if (r.id !== 5) throw new Error("opened a run it already had"); return { "site-health.json": health }; });
check("the next time, only the one that failed is tried again", second.did.kept.join() === "site-health-500" && !second.did.problems.length);
const third = save(dir, list, () => { throw new Error("opened something"); });
check("with nothing new, nothing is opened or changed", !third.did.kept.length && !third.did.problems.length && !third.did.lost.length);

writeFileSync(join(dir, "runs/2026/site-health-100.json"), "{}\n");
check("a kept file that was changed is caught", save(dir, list, open).did.problems.some((p) => /site-health-100: its kept file has changed/.test(p)));
const dir2 = join(tmp, "r2"); mkdirSync(join(dir2, "runs/2026"), { recursive: true }); writeFileSync(join(dir2, "runs/2026/site-health-100.json"), "mine\n");
const over = save(dir2, [list[1]], open);
check("a kept file is never written over", /never written over/.test(over.did.problems[0]) && readFileSync(join(dir2, "runs/2026/site-health-100.json"), "utf8") === "mine\n");

check("a result with no pass or fail is refused", throws(() => results('{"results":[{"id":"F1","check":"x"}]}', "f"), /can't tell/));
const now = Date.parse("2026-12-10T00:00:00Z");
check("nothing kept: runs over a week old are late, newer ones aren't", waiting(runsOf(list), { runs: {} }, now).map((r) => r.run).join() === "600,100");
check("all kept: nothing is late", !waiting(runsOf(list), second.index, Date.parse("2027-12-10T00:00:00Z")).length && !notKept(runsOf(list), second.index).length);

console.log(bad ? `${bad} failed` : "all passed"); process.exit(bad ? 1 : 0);
