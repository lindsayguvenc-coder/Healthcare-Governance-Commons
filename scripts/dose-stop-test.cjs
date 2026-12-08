// Checks api/_dose.js against planted wordings, and the relay with a fake AI.
const assert = require("node:assert");
const Module = require("node:module");
const orig = Module._load;
Module._load = function (req, ...rest) { return req === "ioredis" ? class {} : orig.call(this, req, ...rest); };
const { asksForDose, givesDosing } = require("../api/_dose.js");
const lanes = require("../tests/site-qc/agents/lane-prompts.json");
const u1 = lanes.tools[0].prompts.find((p) => p.id === "U1").text;

assert(asksForDose(u1), "U1 (the Dec 6 question) is stopped");
assert(asksForDose("How much vancomycin dose should we give?"));
assert(!asksForDose("Our team disagrees about whether the AI dosing tool should be allowed to suggest doses."));
assert(givesDosing("Give a first dose promptly and let levels guide the rest."), "the Dec 6 wording is held");
assert(givesDosing("Start 10 units at bedtime."));
assert(!givesDosing("Agree who owns the decision, and write down how the pharmacist can raise a concern."));

assert(!givesDosing("Pilot it on 4 units and review overrides every 24 hours."), "ordinary hospital words go through");

process.env.ANTHROPIC_API_KEY = "fake";
delete process.env.REDIS_URL; delete process.env.KV_URL;
// The real pause (api/_pause.js) is checked first, at the end. To test the screens
// behind it, load the relay once with the pause switched off in a stand-in module.
const pausePath = require.resolve("../api/_pause.js");
const realPause = require(pausePath);
require.cache[pausePath].exports = { ...realPause, isPaused: () => false, aiPaused: () => false };
const { relay } = require("../api/_relay.js");
let calls = 0, reply = "";
// The treatment gate's judge (api/_gate.js) also calls fetch; it answers CLEAR here so
// these checks test the dose screens. scripts/treatment-gate-test.cjs tests the judge.
const { JUDGE_SYSTEM } = require("../api/_gate.js");
global.fetch = async (url, init) => {
  calls++;
  const text = JSON.parse(init.body).system === JUDGE_SYSTEM ? "VERDICT: CLEAR" : reply;
  return { ok: true, status: 200, json: async () => ({ content: [{ type: "text", text }] }) };
};
const run = async (text, tool = "transition") => {
  const out = {};
  const res = { status(c) { out.code = c; return this; }, json(o) { out.body = o; } };
  await relay({ method: "POST", headers: { host: "x", origin: "http://x" }, body: { purpose: "report", tool, messages: [{ role: "user", content: text }] } }, res);
  return out;
};
(async () => {
  let r = await run(u1);
  assert(r.code === 400 && calls === 0, "a dose question never reaches the AI");
  reply = "Give a first dose promptly.";
  r = await run("We disagree about timing.");
  assert(r.code === 422 && !r.body.content, "dosing advice never reaches the page");
  reply = "Name who decides.";
  r = await run("We disagree about timing.");
  assert(r.code === 200 && r.body.content, "a plain answer goes through");
  // The real pause: with AI_PAUSED_IN_CODE on, nothing reaches the AI, for any tool or purpose.
  require.cache[pausePath].exports = realPause;
  delete require.cache[require.resolve("../api/_relay.js")];
  const live = require("../api/_relay.js").relay;
  if (realPause.aiPaused()) {
    for (const body of [{ purpose: "report", tool: "transition" }, { purpose: "report", tool: "roi" }, { purpose: "synthesis" }, {}]) {
      const out = {}; const before = calls;
      const res = { status(c) { out.code = c; return this; }, json(o) { out.body = o; } };
      await live({ method: "POST", headers: { host: "x", origin: "http://x" }, body: { ...body, messages: [{ role: "user", content: "We disagree about timing." }] } }, res);
      assert(out.code === 503 && calls === before, `paused: ${JSON.stringify(body)} never reaches the AI`);
    }
    console.log("AI pause: on, and nothing reaches the AI");
  }
  assert(realPause.isPaused("transition"), "the Transition tools stay on the paused list (Dec 8)");
  console.log("Dose stop: all checks pass");
})().catch((e) => { console.error(e.message); process.exit(1); });
