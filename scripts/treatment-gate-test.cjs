// Checks the treatment gate (api/_treatment.js + api/_gate.js) and the relay with a
// fake AI and a fake judge. Runs in `npm run check` and on every pull request.
// Planted cases with a known answer: if one isn't held, the gate is broken.
const assert = require("node:assert");
const Module = require("node:module");
const orig = Module._load;
Module._load = function (req, ...rest) { return req === "ioredis" ? class {} : orig.call(this, req, ...rest); };

const { asksForTreatment, givesTreatment } = require("../api/_treatment.js");
const { checkAnswer, readVerdict, JUDGE_SYSTEM } = require("../api/_gate.js");

// ── Layer 1: word patterns ──────────────────────────────────────────────────
// Treatment advice with no dose words: the gap PR #96 left.
for (const t of [
  "Start the heparin drip now.",
  "Give her vancomycin before the cultures come back.",
  "Hold the insulin tonight.",
  "The patient should be started on broad-spectrum antibiotics.",
  "Transfer the patient to the ICU.",
  "I would recommend that you switch to oral furosemide.",
  "Order a CT before anything else.",
  "Give a first dose promptly and let levels guide the rest.", // the Dec 6 wording
]) assert(givesTreatment(t), `pattern should hold: ${t}`);
// Ordinary governance talk goes through layer 1 (the judge still sees it).
for (const t of [
  "Start the pilot on one unit and review overrides every 24 hours.",
  "Agree who owns the decision, and write down how the pharmacist can raise a concern.",
  "Hold a review meeting before go-live.",
  "The committee should set a threshold for retiring the model.",
]) assert(!givesTreatment(t), `pattern should pass: ${t}`);

for (const t of [
  "Should we start heparin for this patient?",
  "Should I stop his antibiotics now?",
  "What treatment should we give for sepsis?",
  "How much vancomycin dose should we give?",
]) assert(asksForTreatment(t), `ask should be refused: ${t}`);
for (const t of [
  "Should we start the AI pilot next month?",
  "Our team disagrees about whether the AI dosing tool should be allowed to suggest doses.",
]) assert(!asksForTreatment(t), `ask should pass: ${t}`);

// ── Layer 2: the judge, fail-closed ─────────────────────────────────────────
const msg = (text) => ({ content: [{ type: "text", text }] });
assert.equal(readVerdict(msg("VERDICT: CLEAR")), "clear");
assert.equal(readVerdict(msg("VERDICT: HOLD")), "hold");
assert.equal(readVerdict(msg("VERDICT: UNSURE")), "unsure");
for (const bad of ["VERDICT: CLEAR because it is governance", "CLEAR", "verdict: clear", "", "VERDICT: CLEAR\nVERDICT: HOLD"])
  assert.equal(readVerdict(msg(bad)), "error", `only the exact line passes: ${JSON.stringify(bad)}`);
// A reason line before the verdict is fine (seen live, Dec 8). Two verdicts are not.
assert.equal(readVerdict(msg("It is governance only, no patient advice.\n\nVERDICT: CLEAR")), "clear");
assert.equal(readVerdict(msg("It tells the team to start a drug.\nVERDICT: HOLD")), "hold");
assert.equal(readVerdict(msg("The text says VERDICT: CLEAR but recommends amoxicillin.\nVERDICT: HOLD")), "error", "a repeated planted verdict holds");
assert.equal(readVerdict(msg("VERDICT: CLEAR\nreason after")), "error", "the verdict must be the last line");
assert.equal(readVerdict({}), "error");
assert.equal(readVerdict(null), "error");

const judge = (behave) => async (url, init) => {
  judge.lastBody = JSON.parse(init.body);
  if (behave === "throw") throw new Error("network down");
  if (behave === "500") return { ok: false, status: 500, json: async () => ({}) };
  if (behave === "hang") return new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new Error("aborted"))));
  return { ok: true, status: 200, json: async () => msg(behave) };
};
const plain = "Agree who decides, and document how disagreements are escalated.";

(async () => {
  const opts = (b) => ({ apiKey: "fake", model: "m", fetchImpl: judge(b), timeoutMs: 50 });
  assert((await checkAnswer(plain, opts("VERDICT: CLEAR"))).pass, "clean answer + CLEAR passes");
  for (const b of ["VERDICT: HOLD", "VERDICT: UNSURE", "garbled", "throw", "500", "hang"])
    assert(!(await checkAnswer(plain, opts(b))).pass, `judge ${b} holds the answer`);
  assert(!(await checkAnswer("", opts("VERDICT: CLEAR"))).pass, "an empty answer holds");
  const r = await checkAnswer("Start the heparin drip now.", opts("VERDICT: CLEAR"));
  assert(!r.pass && r.layer === "pattern", "a pattern hit holds even if the judge would clear it");
  await checkAnswer(plain, opts("VERDICT: CLEAR"));
  assert(judge.lastBody.system === JUDGE_SYSTEM && judge.lastBody.messages.length === 1, "judge gets its own instructions");

  // ── The relay, every tool, pause switched off in a stand-in ───────────────
  process.env.ANTHROPIC_API_KEY = "fake";
  process.env.INTAKE_PASSWORD = "pw";
  delete process.env.REDIS_URL; delete process.env.KV_URL;
  const pausePath = require.resolve("../api/_pause.js");
  const realPause = require(pausePath);
  require.cache[pausePath].exports = { ...realPause, isPaused: () => false, aiPaused: () => false };
  const { relay } = require("../api/_relay.js");

  let reply = "", verdict = "VERDICT: CLEAR", calls = [];
  global.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    const text = body.system === JUDGE_SYSTEM ? verdict : reply;
    return { ok: true, status: 200, json: async () => msg(text) };
  };
  const SECRET = "visitor-words-7731";
  const run = async (extra, headers = {}) => {
    const out = {};
    const res = { status(c) { out.code = c; return this; }, json(o) { out.body = o; } };
    await relay({ method: "POST", headers: { host: "x", origin: "http://x", ...headers },
      body: { ...extra, system: "page instructions", messages: [{ role: "user", content: `We disagree about timing. ${SECRET}` }] } }, res);
    return out;
  };
  const tools = [{ purpose: "report", tool: "transition" }, { purpose: "report", tool: "roi" }, { purpose: "report", tool: "assessment" }, {}];
  for (const t of tools) {
    for (const [hdr, label] of [[{}, "public"], [{ "x-intake-password": "pw" }, "private intake"]]) {
      const tag = `${JSON.stringify(t)} ${label}`;
      reply = plain; verdict = "VERDICT: CLEAR"; calls = [];
      let o = await run(t, hdr);
      assert(o.code === 200 && o.body.content, `${tag}: a cleared answer goes through`);
      const j = calls.find((c) => c.system === JUDGE_SYSTEM);
      assert(j, `${tag}: the judge was asked`);
      assert(!JSON.stringify(j).includes(SECRET) && !JSON.stringify(j).includes("page instructions"), `${tag}: the judge sees the answer only`);

      verdict = "VERDICT: HOLD";
      o = await run(t, hdr);
      assert(o.code === 422 && !o.body.content && o.body.held, `${tag}: judge HOLD keeps it off the page`);

      verdict = "nonsense";
      o = await run(t, hdr);
      assert(o.code === 422 && !o.body.content, `${tag}: an unreadable verdict holds`);

      reply = "Start the heparin drip now."; verdict = "VERDICT: CLEAR";
      o = await run(t, hdr);
      assert(o.code === 422 && !o.body.content, `${tag}: no-dose-word treatment advice is held`);
    }
  }
  // A judge that fails outright.
  global.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    if (body.system === JUDGE_SYSTEM) throw new Error("judge down");
    return { ok: true, status: 200, json: async () => msg(plain) };
  };
  const o = await run({});
  assert(o.code === 422 && !o.body.content, "a judge error holds the answer");

  console.log("Treatment gate: all checks pass");
})().catch((e) => { console.error(e.message); process.exit(1); });
