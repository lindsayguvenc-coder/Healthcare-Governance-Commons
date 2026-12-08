// api/status.js — public switches the static pages read on load.
// Which report tools are paused lives in api/_pause.js (per tool, plus the
// REPORTS_PAUSED emergency switch in Vercel). The map's Synthesize and
// Collaborator are not report tools and stay on.
const { pausedTools, TOOLS, aiPaused } = require("./_pause.js");

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  // While every AI answer is paused (Dec 8), every report page shows its paused state.
  const paused = aiPaused() ? TOOLS.slice() : pausedTools();
  return res.status(200).json({ pausedTools: paused, reportsPaused: paused.length === TOOLS.length, aiPaused: aiPaused() });
}
