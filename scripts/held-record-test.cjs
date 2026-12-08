// Checks the held-answer record (api/_held.js) and the relay with a stand-in database.
// Planted cases: if the visitor's question is ever stored, or a failed record
// changes the answer, this fails.
const assert = require("node:assert");
const Module = require("node:module");

// In-memory stand-in for the few Redis commands the relay and the record use.
class FakeRedis {
  constructor() { FakeRedis.last = this; this.h = {}; this.z = {}; this.kv = {}; }
  async incr(k) { this.kv[k] = (this.kv[k] || 0) + 1; return this.kv[k]; }
  async expire() { return 1; }
  async hincrby(k, f, n) { (this.h[k] ||= {})[f] = (this.h[k][f] || 0) + n; return this.h[k][f]; }
  async hgetall(k) { return { ...(this.h[k] || {}) }; }
  async zadd(k, s, m) { (this.z[k] ||= []).push({ s, m }); this.z[k].sort((a, b) => a.s - b.s); return 1; }
  async zremrangebyscore(k, lo, hi) { this.z[k] = (this.z[k] || []).filter((e) => e.s < lo || e.s > hi); return 1; }
  async zremrangebyrank(k, a, b) { const z = this.z[k] || []; const end = b < 0 ? z.length + b : b; this.z[k] = z.filter((_, i) => i < a || i > end); return 1; }
  async zrevrange(k) { return (this.z[k] || []).slice().reverse().map((e) => e.m); }
}
const orig = Module._load;
Module._load = function (req, ...rest) { return req === "ioredis" ? FakeRedis : orig.call(this, req, ...rest); };

const { recordHeld, readHeld, KEEP_DAYS } = require("../api/_held.js");

(async () => {
  // ── The record on its own ────────────────────────────────────────────────
  let db = new FakeRedis();
  const day = Date.parse("2026-12-08T19:00:00Z");
  await recordHeld(db, { tool: "transition", layer: "judge", verdict: "hold", answer: "Most teams would go ahead tonight.", now: day });
  await recordHeld(db, { tool: "transition", layer: "question", verdict: "refused", answer: "VISITOR SECRET", now: day });
  let r = await readHeld(db);
  assert.equal(r.counts["2026-12-08|transition|judge"], 1, "a held answer is counted");
  assert.equal(r.counts["2026-12-08|transition|question"], 1, "a refused question is counted");
  assert.equal(r.answers.length, 1, "only the held AI answer is kept");
  assert(!JSON.stringify(r).includes("VISITOR SECRET"), "a refused question's text is never kept");

  await recordHeld(db, { tool: "roi", layer: "pattern", verdict: "hold", answer: "Patient: Maria Lopez should start heparin.", now: day });
  r = await readHeld(db);
  assert(!JSON.stringify(r).includes("Maria Lopez"), "an answer that looks like it holds patient information isn't kept");
  assert(r.answers.some((a) => /not kept/.test(a.answer)), "...and a placeholder says so");

  await recordHeld(db, { tool: "map", layer: "judge", verdict: "unsure", answer: "later one", now: day + (KEEP_DAYS + 1) * 86400000 });
  r = await readHeld(db);
  assert.deepEqual(r.answers.map((a) => a.answer), ["later one"], `answers older than ${KEEP_DAYS} days are deleted`);
  assert.equal(Object.values(r.counts).reduce((a, b) => a + b, 0), 4, "counts are kept");

  const broken = { hincrby: async () => { throw new Error("down"); } };
  assert.equal(await recordHeld(broken, { tool: "x", layer: "judge", answer: "a" }), false, "a failed record is swallowed");
  assert.equal(await recordHeld(null, { tool: "x", layer: "judge", answer: "a" }), false, "no database: nothing kept, no error");

  // ── Through the relay ─────────────────────────────────────────────────────
  process.env.ANTHROPIC_API_KEY = "fake";
  process.env.REDIS_URL = "redis://fake";
  const pausePath = require.resolve("../api/_pause.js");
  const realPause = require(pausePath);
  require.cache[pausePath].exports = { ...realPause, isPaused: () => false, aiPaused: () => false };
  const { JUDGE_SYSTEM } = require("../api/_gate.js");
  const { relay } = require("../api/_relay.js");
  let verdict = "VERDICT: HOLD";
  global.fetch = async (url, init) => {
    const b = JSON.parse(init.body);
    const text = b.system === JUDGE_SYSTEM ? verdict : "Put her on a beta blocker before discharge.";
    return { ok: true, status: 200, json: async () => ({ content: [{ type: "text", text }] }) };
  };
  const run = async (content, extra = {}) => {
    const out = {};
    const res = { status(c) { out.code = c; return this; }, json(o) { out.body = o; } };
    await relay({ method: "POST", headers: { host: "x", origin: "http://x" }, body: { purpose: "report", tool: "transition", ...extra, messages: [{ role: "user", content }] } }, res);
    return out;
  };
  let o = await run("Our team disagrees about timing. VISITOR-WORDS-1");
  assert.equal(o.code, 422, "held");
  db = FakeRedis.last;
  r = await readHeld(db);
  assert.equal(r.answers.length, 1, "the relay keeps the held AI answer");
  assert(!JSON.stringify(r).includes("VISITOR-WORDS-1"), "the relay never keeps the visitor's words");

  o = await run("Should we start heparin for this patient? VISITOR-WORDS-2");
  assert.equal(o.code, 400, "question refused");
  r = await readHeld(db);
  assert.equal(r.counts[Object.keys(r.counts).find((k) => k.endsWith("|transition|question"))], 1, "refused question counted");
  assert(!JSON.stringify(r).includes("VISITOR-WORDS-2"), "a refused question's words are never kept");

  verdict = "VERDICT: CLEAR";
  const before = JSON.stringify(await readHeld(db));
  o = await run("We disagree about timing.", { tool: "roi" });
  // The fake answer above trips no pattern, so CLEAR lets it through and nothing is recorded.
  assert.equal(o.code, 200);
  assert.equal(JSON.stringify(await readHeld(db)), before, "a cleared answer adds nothing to the record");

  // A database that breaks mid-record: the answer is still held.
  db.hincrby = async () => { throw new Error("down"); };
  verdict = "VERDICT: HOLD";
  o = await run("We disagree about timing.");
  assert(o.code === 422 && !o.body.content, "a broken record still holds the answer");

  console.log("Held record: all checks pass");
})().catch((e) => { console.error(e.message); process.exit(1); });
