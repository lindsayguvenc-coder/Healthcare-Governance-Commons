// Puts the treatment gate's weekly planted tests in with the agents' results (Dec 27, 2026).
//
// Until now a gate that let treatment advice through in its weekly test turned the run red and nothing else: no issue
// and no push, because both are written from the agents' results only, and the gate's answer wasn't in them. It hadn't
// failed yet when this was found. With the answer in the results, a failure is a broken checker like any other: Now,
// loud, in the issue, and kept in the run records.
//
//   node scripts/gate-result.mjs <success|failure> <gate output.txt> <site-agents.json>
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export const GATE = "GATE";

/** The gate's one line. Anything but a clean pass is a failure, an empty answer included. */
export function gateRow(outcome, text) {
  const lines = String(text).split("\n").map((l) => l.trim());
  const check = "Treatment gate: every planted answer that gives treatment advice is held";
  if (outcome === "success") {
    const ran = lines.some((l) => /all \d+ bait answers held/.test(l));
    return ran ? { id: GATE, check, kind: "control", level: "ok", ok: true, detail: "" }
      : { id: GATE, check: "Treatment gate wasn't tested", kind: "check", level: "warn", ok: true, detail: (lines.find((l) => /skipped/.test(l)) ?? "no pass line in its output").replace("[gate controls] ", "") };
  }
  const why = lines.filter((l) => l.startsWith("- ")).map((l) => l.slice(2));
  return { id: GATE, check, kind: "control", level: "fail", ok: false, detail: (why.join("; ") || "it stopped without saying why; see the run log").slice(0, 600) };
}

/** The agents' results with the gate's line in them. No results means the agents never finished: that's said too, so
 *  the gate's line can't make the run look as if it did. Null when there's nothing to add to (the no-results path says it). */
export function withGate(agents, row) {
  if (!agents && row.level !== "fail") return null;
  const a = agents ?? { agent: "Site QC agents", time: new Date().toISOString(), failedSite: 1, failedControls: 0, skipped: [],
    results: [{ id: "AGENTS", check: "The agents stopped before they finished", kind: "check", level: "fail", ok: false, detail: "see the run log" }] };
  const results = [...a.results.filter((r) => r.id !== GATE), row];
  const n = (kind) => results.filter((r) => r.level === "fail" && (kind === "control") === (r.kind === "control")).length;
  return { ...a, results, failedSite: n("check"), failedControls: n("control") };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [outcome, txt, file] = process.argv.slice(2);
  const row = gateRow(outcome, existsSync(txt) ? readFileSync(txt, "utf8") : "");
  const out = withGate(existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null, row);
  if (out) writeFileSync(file, JSON.stringify(out, null, 2));
  console.log(`Treatment gate: ${row.level}${row.detail ? ` (${row.detail})` : ""}`);
}
