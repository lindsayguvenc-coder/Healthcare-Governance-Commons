// Planted cases for push-lib.mjs (F-21): each has a known answer, so a broken push path shows up here first.
import { send, problem, request, RETRY_WAITS } from "./push-lib.mjs";

const topic = "planted-test-topic-0123456789";
const base = { topic, title: "Commons site: 2 failing — today", body: "Two checks failed.", link: "https://github.com/x/y/issues/1", priority: "high" };
const noSleep = async () => {};
let failed = 0;
const check = (name, ok) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) failed++; };
const answers = (...codes) => { let i = 0; const calls = []; return { calls, fetch: async (url, init) => { calls.push({ url, init }); const c = codes[Math.min(i++, codes.length - 1)]; if (c === "throw") throw new Error("planted network error"); return { ok: c === 200, status: c }; } }; };

{ const a = answers(200); const r = await send(base, { fetch: a.fetch, sleep: noSleep });
  check("a good push goes out on the first try", r.ok && r.tries === 1 && a.calls.length === 1);
  check("it goes to ntfy.sh/<topic>", a.calls[0].url === `https://ntfy.sh/${topic}`);
  check("the title is plain ASCII (dash swapped)", a.calls[0].init.headers.Title === "Commons site: 2 failing - today");
  check("the click link is the record", a.calls[0].init.headers.Click === base.link); }
{ const a = answers(502, "throw", 200); const r = await send(base, { fetch: a.fetch, sleep: noSleep });
  check("a push that fails twice then works counts as sent, after 3 tries", r.ok && r.tries === 3); }
{ const a = answers(500); const r = await send(base, { fetch: a.fetch, sleep: noSleep });
  check(`a push that keeps failing is reported failed after ${RETRY_WAITS.length + 1} tries`, !r.ok && r.tries === RETRY_WAITS.length + 1 && /HTTP 500/.test(r.error)); }
{ const a = answers(200); const r = await send({ ...base, topic: "" }, { fetch: a.fetch, sleep: noSleep });
  check("no topic: refused before any network, and says so", !r.ok && a.calls.length === 0 && /NTFY_TOPIC isn't set/.test(r.error)); }
check("a short topic is refused", /shorter than/.test(problem({ ...base, topic: "short" }) ?? ""));
check("a topic with a slash is refused", /characters/.test(problem({ ...base, topic: "a/b-0123456789012345678901" }) ?? ""));
check("a push with no link is refused", /link/.test(problem({ ...base, link: "" }) ?? ""));
check("a long body is cut, not sent as an attachment", request({ ...base, body: "x".repeat(5000) }).init.body.length <= 1000);

console.log(failed ? `\npush self-test: ${failed} planted case(s) NOT caught` : "\npush self-test: every planted case caught");
process.exit(failed ? 1 : 0);
