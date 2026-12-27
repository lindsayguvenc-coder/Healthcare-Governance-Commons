// Per-tool report pause. Underscore prefix: Vercel does not expose this as a route.
// CommonJS on purpose: api/package.json declares "type": "commonjs".
//
// A report tool is paused if it is listed here OR named in the REPORTS_PAUSED env var.
// Each tool comes off this list in the pull request that finishes its content review
// (decided Oct 29, 2026), so merging that PR is what turns its reports back on.
// REPORTS_PAUSED in Vercel stays as the emergency switch: "1" or "all" pauses every
// report tool; a comma list ("roi,transition") pauses just those; "0" or unset adds none.
const TOOLS = ["vpg", "roi", "transition"];
// Dec 8, 2026: the Transition tools are paused until no patient treatment advice can
// get out of them, under any circumstances (issue #95 follow-up; Parking Lot "Transition
// tools" row, A to G). Coming off this list needs Lindsay's yes, through a PR.
const PAUSED_IN_CODE = ["transition"];

// Dec 8, 2026: EVERY AI answer on the site is paused (node synthesis, the Collaborator,
// ROI, Governance Assessment, Transition), until one fail-closed gate on the AI route
// keeps any patient treatment advice from getting out, and its planted controls pass.
// Lindsay's standard: nothing on the site recommends a patient treatment, under any
// circumstances. Coming back on needs her yes, through a PR that sets this to false.
const AI_PAUSED_IN_CODE = true;
const AI_PAUSED_MESSAGE = "The Commons' AI tools are paused while a safety check is added. They'll be back once it passes.";

function aiPaused() {
  return AI_PAUSED_IN_CODE;
}

function pausedTools() {
  const env = String(process.env.REPORTS_PAUSED || "").trim().toLowerCase();
  const fromEnv = env === "1" || env === "all" ? TOOLS
    : env === "" || env === "0" ? []
    : env.split(",").map((s) => s.trim()).filter((s) => TOOLS.includes(s));
  return TOOLS.filter((t) => PAUSED_IN_CODE.includes(t) || fromEnv.includes(t));
}

// Unknown or missing tool names count as paused, so a page that forgets to say which
// tool it is fails closed.
function isPaused(tool) {
  return !TOOLS.includes(tool) || pausedTools().includes(tool);
}

// DECISION(pause-no-ai): Pausing the AI pauses only the tools that use it. The Validation Protocol Generator is
//   rule-based, so its reports stay on; the Dec 8, 2026 AI pause had turned its PDF off by mistake. Any tool not named
//   here counts as using AI, so a new one is paused with the rest. scripts/pause-test.cjs fails if a tool named here
//   starts calling an AI.
const NO_AI = ["vpg"];

// What the pages show as paused: a tool's own pause, plus every tool that needs the AI while the AI is paused.
function shownPaused() {
  const own = pausedTools();
  return TOOLS.filter((t) => own.includes(t) || (aiPaused() && !NO_AI.includes(t)));
}

module.exports = { TOOLS, NO_AI, pausedTools, shownPaused, isPaused, aiPaused, AI_PAUSED_MESSAGE };
