// The AI document pre-check: it only gives an opinion, never approves, and can reject at most 2 times.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "mo5-ai-"));
const { openDb, nowIso } = await import("../src/db/index.js");
const { config } = await import("../src/config.js");
const { dirs, ensureDirs } = await import("../src/utils/files.js");
const { cleanAnswer, checkDocument } = await import("../src/services/aiPrecheck.js");
const { precheckDocument } = await import("../src/services/documents.js");
ensureDirs();

function setup() {
  const db = openDb(":memory:");
  const add = (role, n) => Number(db.prepare("INSERT INTO users (role, name, email, phone, password_hash, created_at) VALUES (?,?,?,?,?,?)").run(role, n, `${n}@x.test`, `+2010000000${n.length}${role.length}`, "x", nowIso()).lastInsertRowid);
  const student = add("student", "Sara"), admin = add("admin", "Adm");
  const upload = (kind = "id") => Number(db.prepare("INSERT INTO documents (user_id, kind, file, mime, size, created_at) VALUES (?,?,?,?,?,?)").run(student, kind, "f.png", "image/png", 10, nowIso()).lastInsertRowid);
  const doc = (id) => db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
  return { db, student, admin, upload, doc };
}
const says = (state, reasons = []) => async () => ({ state, reasons });

test("only safe answers are accepted from the AI", () => {
  assert.deepEqual(cleanAnswer('{"result":"needs_reupload","reasons":["blurry","made_up"]}'), { state: "needs_reupload", reasons: ["blurry"] });
  assert.deepEqual(cleanAnswer('```json\n{"result":"passed","reasons":["blurry"]}\n```'), { state: "passed", reasons: [] });
  assert.equal(cleanAnswer('{"result":"approved"}').state, "unchecked"); // the AI can never approve
  assert.equal(cleanAnswer("not json").state, "unchecked");
});

test("a good or unsure answer only saves a hint for the admin", async () => {
  const { db, upload, doc } = setup();
  const a = upload(), b = upload("student");
  assert.equal(await precheckDocument(db, a, says("passed")), "passed");
  assert.equal(await precheckDocument(db, b, says("uncertain")), "uncertain");
  assert.equal(doc(a).status, "pending");
  assert.equal(doc(b).status, "pending");
  assert.equal(doc(b).ai_state, "uncertain");
});

test("the AI rejects 2 times, then the next bad upload goes to the admin as suspicious", async () => {
  const { db, student, admin, upload, doc } = setup();
  const bad = says("needs_reupload", ["blurry"]);
  const d1 = upload(), d2 = upload(), d3 = upload();
  assert.equal(await precheckDocument(db, d1, bad), "needs_reupload");
  assert.equal(await precheckDocument(db, d2, bad), "needs_reupload");
  assert.equal(doc(d1).status, "rejected");
  assert.equal(doc(d2).status, "rejected");
  assert.match(doc(d2).reason, /blurry/);
  const left = JSON.parse(db.prepare("SELECT params FROM notifications WHERE user_id = ? ORDER BY id DESC").get(student).params).left;
  assert.equal(left, 0); // no automatic rejections left after the second one
  assert.equal(await precheckDocument(db, d3, bad), "suspicious");
  assert.equal(doc(d3).status, "pending"); // waits for the admin, not rejected and not approved
  assert.equal(doc(d3).ai_state, "suspicious");
  assert.ok(db.prepare("SELECT 1 FROM notifications WHERE user_id = ? AND key = 'admin-suspicious-document'").get(admin));
});

test("the other document type has its own 2 tries, and an admin decision is never overwritten", async () => {
  const { db, upload, doc } = setup();
  const bad = says("needs_reupload", ["wrong_type"]);
  await precheckDocument(db, upload("id"), bad);
  await precheckDocument(db, upload("id"), bad);
  const s = upload("student");
  assert.equal(await precheckDocument(db, s, bad), "needs_reupload");
  const late = upload("student");
  db.prepare("UPDATE documents SET status = 'approved' WHERE id = ?").run(late); // an admin was faster
  assert.equal(await precheckDocument(db, late, bad), null);
  assert.equal(doc(late).status, "approved");
});

test("Gemini answers are read safely and every failure becomes unchecked", async () => {
  fs.writeFileSync(path.join(dirs.private, "f.png"), Buffer.alloc(20, 1));
  const real = globalThis.fetch;
  Object.assign(config.ai, { provider: "gemini", geminiKey: "test-key" });
  try {
    let sent;
    globalThis.fetch = async (url, init) => { sent = { url, init }; return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"result":"needs_reupload","reasons":["glare"]}' }] } }] }) }; };
    const out = await checkDocument({ kind: "id", file: "f.png", mime: "image/png" });
    assert.deepEqual(out, { state: "needs_reupload", reasons: ["glare"] });
    assert.equal(sent.init.headers["x-goog-api-key"], "test-key");
    assert.ok(!sent.url.includes("test-key")); // the key never goes into the address
    globalThis.fetch = async () => ({ ok: false, status: 429 }); // over the limit
    assert.equal((await checkDocument({ kind: "id", file: "f.png", mime: "image/png" })).state, "unchecked");
    globalThis.fetch = async () => { throw new Error("offline"); };
    assert.equal((await checkDocument({ kind: "id", file: "f.png", mime: "image/png" })).state, "unchecked");
  } finally {
    globalThis.fetch = real;
    Object.assign(config.ai, { provider: "off", geminiKey: "" });
  }
});

test("an old database without the AI columns is upgraded and keeps its data", () => {
  const file = path.join(process.env.UPLOAD_DIR, "old.db");
  const old = new DatabaseSync(file);
  old.exec("CREATE TABLE documents (id INTEGER PRIMARY KEY, user_id INTEGER, kind TEXT, file TEXT, mime TEXT, size INTEGER, status TEXT DEFAULT 'pending', reason TEXT, reviewed_by INTEGER, created_at TEXT, reviewed_at TEXT); INSERT INTO documents (user_id, kind, file, mime, size, created_at) VALUES (1,'id','a.png','image/png',1,'2026-01-01');");
  old.close();
  const db = openDb(file);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM documents").get().c, 1);
  assert.ok(db.prepare("PRAGMA table_info(documents)").all().some((c) => c.name === "ai_state"));
  db.close();
});
