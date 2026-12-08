// api/_held.js — the record of answers the treatment gate held back (Parking Lot
// "Whole site", step G follow-up; Lindsay's call Dec 8, 2026: counts plus the held
// AI text). Without it, an occurrence like Dec 6 can't be sized.
//
// Kept:
//   - Counts per day, per tool, per layer (gate:held:counts). Includes visitor
//     questions refused before the AI (layer "question"), as a count only.
//   - The held AI answer itself (gate:held:answers), deleted after KEEP_DAYS.
//     NEVER the visitor's question. An answer that looks like it holds patient
//     information (the same screen as visitor input, api/_phi.js) isn't kept: a
//     placeholder says so.
// Read by Lindsay only: GET /api/queue?view=held with the intake password.
// Recording can never change whether an answer is held: every failure is swallowed.
const { strongHit } = require("./_phi.js");

const HELD_COUNTS_KEY = "gate:held:counts";
const HELD_ANSWERS_KEY = "gate:held:answers";
// DECISION(held-keep-days): held answers are kept 30 days, then deleted. Long enough to review at the Monday PR review and size an occurrence; short enough that the site isn't building a store of AI text. Counts are kept with no end date (they hold no text).
const KEEP_DAYS = 30;
const MAX_ITEMS = 500;
const MAX_CHARS = 4000;

const toolName = (body) => {
  const t = String((body && (body.tool || body.purpose)) || "map").toLowerCase();
  return /^[a-z-]{1,24}$/.test(t) ? t : "other";
};

async function recordHeld(client, { tool, layer, verdict, answer, now = Date.now() }) {
  if (!client) return false;
  try {
    const day = new Date(now).toISOString().slice(0, 10);
    await client.hincrby(HELD_COUNTS_KEY, `${day}|${tool}|${layer}`, 1);
    if (layer === "question") return true; // visitor text is never kept
    let text = String(answer || "");
    text = strongHit(text) ? "[not kept: it looked like it held patient information]" : text.slice(0, MAX_CHARS);
    const item = JSON.stringify({ at: new Date(now).toISOString(), tool, layer, verdict, answer: text });
    await client.zadd(HELD_ANSWERS_KEY, now, item);
    await client.zremrangebyscore(HELD_ANSWERS_KEY, 0, now - KEEP_DAYS * 86400000);
    await client.zremrangebyrank(HELD_ANSWERS_KEY, 0, -(MAX_ITEMS + 1));
    return true;
  } catch {
    return false;
  }
}

async function readHeld(client) {
  const counts = await client.hgetall(HELD_COUNTS_KEY);
  const raw = await client.zrevrange(HELD_ANSWERS_KEY, 0, -1);
  return { keepDays: KEEP_DAYS, counts: counts || {}, answers: raw.map((r) => JSON.parse(r)) };
}

module.exports = { recordHeld, readHeld, toolName, KEEP_DAYS };
