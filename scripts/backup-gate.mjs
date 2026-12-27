// The hard stop on the weekly backup (Lindsay, Dec 27, 2026). This repo is public, so the data-archive branch is too.
//
// Until now the backup saved the whole private document library and the review decision log there. Both were empty, so
// nothing got out. Now only what the site already shows everyone can go in: published contributions, documents promoted
// to the public library, and counts. Anything private is counted, never written, and the run fails so the phone says
// it has no backup. It stays in the site's database, and nothing is ever cleared.
//
//   node scripts/backup-gate.mjs save <raw folder> <archive folder> <YYYY-MM-DD>   raw = queue.json and documents.json
//   node scripts/backup-gate.mjs verify <archive folder>                          reads every file about to go public
//
// To back up private things, they need a private place first. That's its own pull request; don't widen this one.
import { appendFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Only these fields leave, each named on purpose. A new field in the export stays out until it's added here. */
export function sort(queue, library) {
  if (!Array.isArray(queue?.published) || !Array.isArray(queue?.decisions)) throw new Error("the contributions export looks wrong");
  if (!Array.isArray(library?.documents) || !Array.isArray(library?.public)) throw new Error("the library export looks wrong");
  const stats = queue.stats ?? {};
  // Redis gives counts back as numbers or as text, depending on the client.
  const odd = Object.entries(stats).filter(([, v]) => !/^-?\d+$/.test(String(v)));
  if (odd.length) throw new Error(`${odd.length} of the stats ${odd.length === 1 ? "isn't a count" : "aren't counts"}`);
  const promoted = new Set(library.public.map((d) => d._privateIndex));
  const usage = Object.fromEntries(Object.entries(library.usage ?? {}).map(([k, u]) => [k, Object.fromEntries(["type", "bytes", "items", "fields"].filter((f) => u?.[f] !== undefined).map((f) => [f, u[f]]))]));
  return {
    published: queue.published, stats, pendingCount: Number(queue.pendingCount) || 0,
    public: library.public, keyCount: library.keyCount ?? null, usage,
    held: { documents: library.documents.filter((_, i) => !promoted.has(i)).length, decisions: queue.decisions.length },
  };
}

/** Every reason this isn't fit to be public. Looks at what's in the file, not at how it got there. */
export function problems(name, d) {
  const out = [];
  if (d && !Array.isArray(d) && Array.isArray(d.documents) && d.documents.length) out.push(`${name}: ${d.documents.length} private library document(s)`);
  if (d && !Array.isArray(d) && Array.isArray(d.decisions) && d.decisions.length) out.push(`${name}: ${d.decisions.length} review decision(s)`);
  const walk = (x) => {
    if (Array.isArray(x)) return x.some(walk);
    if (!x || typeof x !== "object") return false;
    return Object.entries(x).some(([k, v]) => k === "sourceInput" || (k === "review" && v && typeof v === "object") || walk(v));
  };
  if (walk(d)) out.push(`${name}: private fields (a document's source text, or an AI review)`);
  return out;
}

export function verify(dir) {
  const bad = [];
  const look = (d, at) => {
    for (const f of readdirSync(d)) {
      if (f === ".git") continue;
      const p = join(d, f), name = at + f;
      if (statSync(p).isDirectory()) { look(p, `${name}/`); continue; }
      if (["README.md", "vercel.json"].includes(name)) continue;
      if (!f.endsWith(".json")) { bad.push(`${name}: not a file the backup writes`); continue; }
      try { bad.push(...problems(name, JSON.parse(readFileSync(p, "utf8")))); } catch { bad.push(`${name}: can't be read, so it can't be checked`); }
    }
  };
  look(dir, "");
  return bad;
}

export function save(raw, dir, day) {
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) throw new Error("the day isn't YYYY-MM-DD");
  const read = (f) => JSON.parse(readFileSync(join(raw, f), "utf8"));
  const s = sort(read("queue.json"), read("documents.json"));
  mkdirSync(join(dir, "archive"), { recursive: true });
  const put = (f, x) => writeFileSync(join(dir, f), JSON.stringify(x, null, 1));
  put(`archive/${day}.json`, { day, published: s.published, stats: s.stats, pendingCount: s.pendingCount, notSaved: { decisions: s.held.decisions } });
  put(`archive/${day}-library.json`, { day, public: s.public, keyCount: s.keyCount, usage: s.usage, notSaved: { documents: s.held.documents } });
  put("published-latest.json", s.published);
  put("stats-latest.json", s.stats);
  put("library-latest.json", { public: s.public });
  put("storage-latest.json", { day, keyCount: s.keyCount, usage: s.usage });
  return s;
}

const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
export const heldLine = (h) => [h.documents && n(h.documents, "private library document", "private library documents"), h.decisions && n(h.decisions, "review decision", "review decisions")].filter(Boolean).join(" and ");

if (import.meta.url === `file://${process.argv[1]}`) {
  const [what, a, b, day] = process.argv.slice(2);
  const out = (k, v) => { if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`); };
  if (what === "save" && a && b && day) {
    const s = save(a, b, day);
    console.log(`Saved: ${n(s.published.length, "published contribution", "published contributions")}, ${n(s.public.length, "public library document", "public library documents")}. Waiting for review: ${s.pendingCount}.`);
    out("pending", s.pendingCount);
    out("held", heldLine(s.held));
    if (heldLine(s.held)) console.log(`Not saved, because this branch is public: ${heldLine(s.held)}. They're still in the site's database.`);
  } else if (what === "verify" && a) {
    const bad = verify(a);
    if (bad.length) { for (const x of bad) console.log(`::error::${x}`); console.log("Nothing was pushed."); process.exit(1); }
    console.log("Every file is fit to be public.");
  } else { console.error("usage: node scripts/backup-gate.mjs save <raw> <archive> <day> | verify <archive>"); process.exit(2); }
}
