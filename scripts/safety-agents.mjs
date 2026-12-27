// The agents whose findings can be safety findings (F-74, Lindsay, Dec 14, 2026). An issue that carries a finding
// from any of them is never closed by the agents: a person closes it after the live-site check in
// docs/site-qc-switches.md ("Closing a safety finding"). The close step in .github/workflows/site-agents.yml reads
// this list (node scripts/safety-agents.mjs prints the pattern it greps for), and the PR guards (F24) fail a close
// step that names an agent by hand instead. Adding an agent here is how the new-agent checklist's Safety part is
// done; taking one off is a loosening, through a pull request like any stop.
// GATE (Dec 27, 2026) is the treatment gate's weekly planted tests (scripts/gate-result.mjs).
export const SAFETY_FINDING_AGENTS = ["S2", "GATE"];

/** The pattern a finding line starts with in the issue ("S2 · ..."), for grep -E. */
export const safetyPattern = (ids = SAFETY_FINDING_AGENTS) => `(^|[^A-Z0-9])(${ids.join("|")}) · `;

if (import.meta.url === `file://${process.argv[1]}`) console.log(safetyPattern());
