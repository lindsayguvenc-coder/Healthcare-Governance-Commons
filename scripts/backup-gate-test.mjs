// Planted tests for scripts/backup-gate.mjs: made-up private things that must never reach the public branch. Run by checks.yml.
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { heldLine, save, sort, verify } from "./backup-gate.mjs";

let bad = 0;
const check = (what, ok) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) bad++; };
const throws = (f) => { try { f(); return false; } catch { return true; } };
const tmp = mkdtempSync(join(tmpdir(), "gate-"));
const dirs = (name) => { const raw = join(tmp, name, "raw"), out = join(tmp, name, "out"); mkdirSync(raw, { recursive: true }); mkdirSync(out, { recursive: true }); return { raw, out }; };
const allText = (d) => readdirSync(d, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => readFileSync(join(f.parentPath ?? f.path, f.name), "utf8")).join("\n");

const queue = { exportedAt: "x", published: [{ id: "p1", text: "PUBLIC-NOTE" }], decisions: [{ domain: "SECRET-DOMAIN.example", final: "reject" }], stats: { submitted: "3", reviewed: 2 }, pendingCount: 4, somethingNew: "SECRET-NEW" };
const library = {
  documents: [{ title: "SECRET-TITLE", sourceInput: "SECRET-SOURCE" }, { title: "Shared", sourceInput: "SECRET-SOURCE-2" }],
  public: [{ title: "Shared", _privateIndex: 1 }], keyCount: 5, usage: { user_documents: { type: "string", bytes: 10, sample: "SECRET-SAMPLE" } }, alsoNew: "SECRET-ALSO",
};
const put = (raw, q, l) => { writeFileSync(join(raw, "queue.json"), JSON.stringify(q)); writeFileSync(join(raw, "documents.json"), JSON.stringify(l)); };

const a = dirs("a"); put(a.raw, queue, library);
const s = save(a.raw, a.out, "2026-12-27"), text = allText(a.out);
check("nothing private is written, new fields included", !/SECRET/.test(text));
check("what's public is saved", /PUBLIC-NOTE/.test(text) && /Shared/.test(text) && /"submitted"/.test(text));
check("what's left out is counted, promoted documents aside", s.held.documents === 1 && s.held.decisions === 1 && heldLine(s.held) === "1 private library document and 1 review decision");
check("its own files pass the second look", verify(a.out).length === 0);

const b = dirs("b"); put(b.raw, { ...queue, decisions: [] }, { ...library, documents: [], public: [] });
check("with nothing private, nothing is held back", heldLine(save(b.raw, b.out, "2026-12-27").held) === "");

const old = join(tmp, "old"); mkdirSync(join(old, "archive"), { recursive: true });
const look = (f, x) => { writeFileSync(join(old, f), typeof x === "string" ? x : JSON.stringify(x)); const r = verify(old).length; writeFileSync(join(old, f), "{}"); return r; };
check("the empty files already there are fine", look("archive/2026-11-14-library.json", { documents: [], public: [] }) === 0 && look("archive/2026-11-14.json", { decisions: [], published: [] }) === 0);
check("the second look catches a private library", look("library-latest.json", library) > 0);
check("the second look catches the decision log", look("archive/x.json", queue) > 0);
check("the second look catches source text in a public document", look("library-latest.json", { public: [{ title: "t", sourceInput: "s" }] }) > 0);
check("the second look catches an AI review on a published item", look("published-latest.json", [{ id: 1, review: { fit: {} } }]) > 0);
check("the second look refuses a file it can't read", look("archive/y.json", "{ cut") > 0);
writeFileSync(join(old, "dump.txt"), "x");
check("the second look refuses a file the backup doesn't write", verify(old).length === 1);

check("an export that looks wrong is refused", throws(() => sort({}, library)) && throws(() => sort(queue, {})) && throws(() => sort({ ...queue, stats: { note: "words" } }, library)));
console.log(bad ? `${bad} failed` : "all passed"); process.exit(bad ? 1 : 0);
