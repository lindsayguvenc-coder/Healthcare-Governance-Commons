// Sends one alarm to Lindsay's phone (F-21). Run by the workflows only. Everything comes in as environment:
//   NTFY_TOPIC  the GitHub secret (the same topic the runner's alarms use, so one subscription on the phone)
//   PUSH_TITLE, PUSH_BODY, PUSH_LINK, PUSH_PRIORITY (high | default | low), PUSH_TAG (optional ntfy tag)
// Exit 0 when ntfy took it; exit 1 when it didn't after the retries, or the topic isn't set, so the run goes red
// and the failure shows on GitHub. Never prints the topic.
import { appendFileSync } from "node:fs";
import { send } from "./push-lib.mjs";

const e = process.env;
const r = await send(
  { topic: e.NTFY_TOPIC, title: e.PUSH_TITLE, body: e.PUSH_BODY, link: e.PUSH_LINK, priority: e.PUSH_PRIORITY || "high", tag: e.PUSH_TAG || undefined },
  { fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(15_000) }) },
);
const line = r.ok
  ? `Pushed to the phone: "${e.PUSH_TITLE}"${r.tries > 1 ? ` (took ${r.tries} tries)` : ""}.`
  : `NOT pushed to the phone: ${r.error}${r.tries ? ` (${r.tries} tries)` : ""}`;
console.log(r.ok ? line : `::error::${line}`);
if (e.GITHUB_STEP_SUMMARY) appendFileSync(e.GITHUB_STEP_SUMMARY, `\n**Phone push:** ${line}\n`);
process.exit(r.ok ? 0 : 1);
