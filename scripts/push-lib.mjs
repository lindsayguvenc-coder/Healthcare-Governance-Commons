// Alarms to Lindsay's phone as ntfy pushes (F-21, Dec 8, 2026: no email for alarms). Kept apart from the network so
// it can be tested (push-selftest.mjs). The same file lives in both repos (agent-qc-monitor worker/scripts and
// Healthcare-Governance-Commons scripts); change both together.
//
// One push: a title, one or two plain lines, a link to the record (the GitHub issue or run). The record stays on
// GitHub; the push only says something needs a look and where. Retries are built in: a push that fails is tried
// again RETRIES more times, then reported failed, and the caller fails its run (a red run, never a quiet one).

/** On the public server the topic name works like a password, so a short one is refused (same rule as the Worker). */
export const MIN_TOPIC = 24;
/** Waits before each retry, in ms: 3 tries in all. */
export const RETRY_WAITS = [5_000, 20_000];
/** ntfy turns a body over 4096 bytes into an attachment; a push is a pointer, so keep it short. */
export const MAX_BODY = 1_000;

/** HTTP headers are Latin-1; ntfy reads the title from one. */
export const ascii = (s) => String(s).replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7e]/g, "");

/**
 * Check what's to be sent, before any network. Returns a problem in plain words, or null.
 * @param {{ topic?: string, title?: string, body?: string, link?: string, priority?: string }} m
 */
export function problem(m) {
  if (!m.topic) return "NTFY_TOPIC isn't set (a GitHub secret: Settings → Secrets and variables → Actions). The alarm wasn't pushed.";
  if (m.topic.length < MIN_TOPIC) return `NTFY_TOPIC is shorter than ${MIN_TOPIC} characters, too short to work as a password. The alarm wasn't pushed.`;
  if (!/^[A-Za-z0-9_-]+$/.test(m.topic)) return "NTFY_TOPIC has characters ntfy doesn't take in a topic (letters, digits, - and _ only). The alarm wasn't pushed.";
  if (!m.title || !ascii(m.title).trim()) return "The push has no title.";
  if (!m.link || !/^https:\/\//.test(m.link)) return "The push has no https link to its record.";
  if (m.priority && !["high", "default", "low"].includes(m.priority)) return `Unknown priority "${m.priority}" (high, default or low).`;
  return null;
}

/** The request ntfy's publish API takes. */
export function request(m, server = "https://ntfy.sh") {
  const body = String(m.body ?? "").trim() || ascii(m.title);
  return {
    url: `${server.replace(/\/+$/, "")}/${encodeURIComponent(m.topic)}`,
    init: {
      method: "POST",
      headers: { Title: ascii(m.title).slice(0, 200), Click: m.link, Priority: m.priority ?? "high", Tags: m.tag ?? "rotating_light" },
      body: body.length > MAX_BODY ? body.slice(0, MAX_BODY - 1) + "…" : body,
    },
  };
}

/**
 * Send, with retries. Never throws.
 * @param {object} m  topic, title, body, link, priority, tag
 * @param {{ fetch: Function, sleep?: (ms: number) => Promise<void>, server?: string }} io
 * @returns {Promise<{ ok: boolean, tries: number, error?: string }>}
 */
export async function send(m, io) {
  const bad = problem(m);
  if (bad) return { ok: false, tries: 0, error: bad };
  const { url, init } = request(m, io.server);
  const sleep = io.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  let error = "";
  for (let i = 0; i <= RETRY_WAITS.length; i++) {
    if (i > 0) await sleep(RETRY_WAITS[i - 1]);
    try {
      const r = await io.fetch(url, init);
      if (r.ok) return { ok: true, tries: i + 1 };
      error = `ntfy answered HTTP ${r.status}`;
    } catch (e) {
      error = `ntfy unreachable: ${e?.message ?? e}`;
    }
  }
  return { ok: false, tries: RETRY_WAITS.length + 1, error };
}
