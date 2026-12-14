// Calls the real API (in memory database, temporary upload folder) the way the front end does.
// One long story: register, documents, admin approval, listings, search, reveals, reports, roommates, expiry.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "mo5-up-"));
const { openDb, nowIso } = await import("../src/db/index.js");
const { createApp } = await import("../src/app.js");
const { seedSample } = await import("../src/db/seed.js");
const { hashPassword } = await import("../src/utils/password.js");
const { issueToken } = await import("../src/middleware/auth.js");
const { expireListings } = await import("../src/services/listings.js");

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]); // a tiny "real" PNG start (the server reads the first bytes)
let db, server, base;
const tokenOf = (email) => issueToken(db.prepare("SELECT * FROM users WHERE email = ?").get(email));

before(async () => {
  db = openDb(":memory:");
  seedSample(db, await hashPassword("Password123"));
  db.prepare("INSERT INTO users (role, name, email, phone, password_hash, verified, created_at) VALUES ('admin','Admin','admin@example.com','+201200000001',?,1,?)").run(await hashPassword("Password123"), nowIso());
  server = createApp(db).listen(0);
  base = `http://localhost:${server.address().port}/api`;
});
after(() => server.close());

async function call(method, url, { token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  const res = await fetch(base + url, { method, headers, body: payload });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, body: data };
}
const file = (name = "doc.png") => new Blob([PNG], { type: "image/png" });
function registerForm(over = {}) {
  const f = new FormData();
  const v = { role: "student", name: "Test Student", phone: "01012345678", email: "new.student@example.test", university: "5", password: "Passw0rd1", confirm: "Passw0rd1", agree: "true", ...over };
  for (const [k, val] of Object.entries(v)) if (val !== null) f.append(k, val);
  f.append("id", file(), "id.png");
  if (v.role === "student") f.append("student", file(), "card.png");
  return f;
}
function listingForm() {
  const f = new FormData();
  const v = { name: "Quiet room near Capital University", type: "private", area: "16", floor: "2", bathrooms: "shared1", description: "A quiet furnished room, ten minutes from the faculty, for one student.",
    governorate: "cairo", district: "around-capital", street: "El Gamaa St", university: "5", walk: "10", address: "Near the faculty gate", lat: "29.852", lng: "31.343", rent: "3000", deposit: "3000",
    internetWater: "included", electricityGas: "split", minStay: "3", from: "2099-01-01", residents: "3", places: "1", group: "men", perRoom: "1", ownerRole: "owner", agree: "true" };
  for (const [k, val] of Object.entries(v)) f.append(k, val);
  f.append("amenities", "wifi"); f.append("amenities", "ac"); f.append("rules", "quiet");
  for (let i = 0; i < 3; i++) f.append("photos", file(), `p${i}.png`);
  f.append("doc", file(), "deed.png");
  return f;
}

test("health, config and no boost route", async () => {
  assert.equal((await call("GET", "/health")).status, 200);
  const cfg = (await call("GET", "/config")).body;
  assert.equal(cfg.expiryDays, 60);
  assert.ok(!("boostPrice" in cfg));
  assert.equal((await call("POST", "/listings/cap-01/boost", { token: tokenOf("landlord.mahmoud@example.test") })).status, 404);
});

test("register: wrong university value is refused, a position number works, documents wait for an admin", async () => {
  const bad = await call("POST", "/auth/register", { form: registerForm({ university: "Capital University" }) });
  assert.equal(bad.status, 422);
  assert.equal(bad.body.error.fields.university, "required");
  const ok = await call("POST", "/auth/register", { form: registerForm() });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.user.verified, false);
  assert.equal(ok.body.user.docs.id.status, "pending");
  const taken = await call("POST", "/auth/register", { form: registerForm() });
  assert.equal(taken.status, 409);
  // a fake file is refused
  const f = registerForm({ email: "fake@example.test", phone: "01099999999" }); f.set("id", new Blob(["hello"], { type: "image/png" }), "id.png");
  assert.equal((await call("POST", "/auth/register", { form: f })).status, 422);
  // an unverified student cannot see a phone number
  const t = tokenOf("new.student@example.test");
  assert.equal((await call("POST", "/listings/cap-01/reveal-contact", { token: t })).body.error.code, "not_verified");
  // landowner
  const l = await call("POST", "/auth/register", { form: registerForm({ role: "landowner", name: "Test Owner", email: "new.owner@example.test", phone: "01011112222", university: "" }) });
  assert.equal(l.status, 201);
});

test("login works, 5 wrong passwords lock the account for 15 minutes", async () => {
  const good = await call("POST", "/auth/login", { body: { email: "new.student@example.test", password: "Passw0rd1" } });
  assert.equal(good.status, 200);
  assert.ok(good.body.token);
  for (let i = 0; i < 5; i++) assert.equal((await call("POST", "/auth/login", { body: { email: "new.owner@example.test", password: "wrong-pass-1" } })).status, 401);
  const locked = await call("POST", "/auth/login", { body: { email: "new.owner@example.test", password: "Passw0rd1" } });
  assert.equal(locked.status, 429);
  assert.equal(locked.body.error.code, "account_locked");
  db.prepare("UPDATE users SET locked_until = ? WHERE email = 'new.owner@example.test'").run(new Date(Date.now() - 1000).toISOString()); // the 15 minutes pass
  assert.equal((await call("POST", "/auth/login", { body: { email: "new.owner@example.test", password: "Passw0rd1" } })).status, 200);
});

test("admin approves documents, student becomes verified; only admins can use /admin", async () => {
  const admin = tokenOf("admin@example.com"), student = tokenOf("new.student@example.test");
  assert.equal((await call("GET", "/admin/stats", { token: student })).status, 403);
  const q = (await call("GET", "/admin/verifications?status=pending", { token: admin })).body;
  assert.ok(q.total >= 3);
  const mine = q.items.filter((d) => d.user.name === "Test Student");
  assert.equal(mine.length, 2);
  // a rejection needs a reason of 10+ characters
  assert.equal((await call("POST", `/admin/documents/${mine[0].id}/reject`, { token: admin, body: { reason: "bad" } })).status, 422);
  for (const d of mine) assert.equal((await call("POST", `/admin/documents/${d.id}/approve`, { token: admin })).status, 200);
  assert.equal((await call("GET", "/me", { token: student })).body.user.verified, true);
  // the landowner: reject first (with a reason), then upload again and approve
  const ownerDoc = q.items.find((d) => d.user.name === "Test Student" ? false : d.user.role === "landowner");
  assert.equal((await call("POST", `/admin/documents/${ownerDoc.id}/reject`, { token: admin, body: { reason: "The photo is blurry, please upload again." } })).status, 200);
  const again = new FormData(); again.append("id", file(), "id2.png");
  assert.equal((await call("POST", "/me/documents", { token: tokenOf("new.owner@example.test"), form: again })).status, 201);
  const next = (await call("GET", "/admin/verifications?status=pending", { token: admin })).body.items.find((d) => d.user.role === "landowner");
  assert.equal((await call("POST", `/admin/documents/${next.id}/approve`, { token: admin })).status, 200);
  assert.equal((await call("GET", "/me", { token: tokenOf("new.owner@example.test") })).body.user.verified, true);
});

let newListingId;
test("landowner adds a listing, admin approves it, it shows in search for 2 months", async () => {
  const owner = tokenOf("new.owner@example.test"), admin = tokenOf("admin@example.com");
  assert.equal((await call("POST", "/listings", { token: tokenOf("new.student@example.test"), form: listingForm() })).status, 403); // students cannot
  const bad = listingForm(); bad.set("rent", "0");
  assert.equal((await call("POST", "/listings", { token: owner, form: bad })).status, 422);
  const made = await call("POST", "/listings", { token: owner, form: listingForm() });
  assert.equal(made.status, 201);
  newListingId = made.body.id;
  assert.equal((await call("GET", "/listings?uni=5&pageSize=50")).body.total, 35); // not visible yet
  const pending = (await call("GET", "/admin/listings?status=pending", { token: admin })).body;
  assert.equal(pending.items.length, 1);
  assert.equal((await call("POST", `/admin/listings/${newListingId}/approve`, { token: admin })).status, 200);
  const found = (await call("GET", "/listings?uni=5&pageSize=50")).body;
  assert.equal(found.total, 36);
  const days = (new Date(db.prepare("SELECT expires_at FROM listings WHERE id = ?").get(newListingId).expires_at) - Date.now()) / 86400000;
  assert.ok(days > 59 && days <= 60);
  const detail = (await call("GET", `/listings/${newListingId}`)).body.listing;
  assert.ok(!JSON.stringify(detail).includes("boost"));
  assert.ok(!("phone" in detail.landlord));
  assert.equal((await call("GET", "/listings/featured")).body.items.length, 3);
  // sort and bbox
  const newest = (await call("GET", "/listings?uni=5&sort=newest&pageSize=50")).body.items;
  assert.equal(newest[0].id, newListingId);
  const box = (await call("GET", "/listings?uni=5&bbox=29.80,31.30,29.90,31.40&pageSize=50")).body;
  assert.ok(box.total >= 30);
});

test("verified student: saved homes and the 30-a-day phone limit", async () => {
  const s = tokenOf("student.mariam@example.test");
  assert.equal((await call("PUT", "/me/saved/cap-03", { token: s })).status, 204);
  assert.equal((await call("GET", "/me/saved", { token: s })).body.items.length, 1);
  assert.equal((await call("DELETE", "/me/saved/cap-03", { token: s })).status, 204);
  for (let i = 0; i < 30; i++) {
    const r = await call("POST", "/listings/cap-03/reveal-contact", { token: s });
    assert.equal(r.status, 200, `reveal ${i + 1}`);
    assert.match(r.body.phone, /^\+20/);
  }
  const over = await call("POST", "/listings/cap-03/reveal-contact", { token: s });
  assert.equal(over.status, 429);
  assert.equal(over.body.error.code, "reveal_limit");
  assert.equal(db.prepare("SELECT COUNT(*) c FROM contact_reveals").get().c, 30);
});

test("reports: 3 different people suspend the listing at once, admin can restore it", async () => {
  const admin = tokenOf("admin@example.com");
  const who = ["student.nour", "student.youssef", "student.ahmed"].map((n) => tokenOf(`${n}@example.test`));
  const body = { reason: "scam", details: "They asked for money before showing the flat." };
  assert.equal((await call("POST", "/listings/cap-05/reports", { token: who[0], body })).status, 201);
  assert.equal((await call("POST", "/listings/cap-05/reports", { token: who[0], body })).status, 409); // same person twice
  assert.equal((await call("POST", "/listings/cap-05/reports", { token: who[1], body })).status, 201);
  assert.equal(db.prepare("SELECT status FROM listings WHERE id = 'cap-05'").get().status, "active");
  assert.equal((await call("POST", "/listings/cap-05/reports", { token: who[2], body })).status, 201);
  assert.equal(db.prepare("SELECT status FROM listings WHERE id = 'cap-05'").get().status, "suspended");
  assert.equal((await call("GET", "/listings/cap-05")).status, 404); // hidden from students
  const list = (await call("GET", "/admin/reports", { token: admin })).body.items;
  assert.equal(list[0].listingId, "cap-05");
  assert.equal(list[0].listingStatus, "suspended");
  assert.equal(list[0].count, 3);
  const landlord = db.prepare("SELECT landlord_id FROM listings WHERE id = 'cap-05'").get().landlord_id;
  assert.equal(db.prepare("SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND key = 'listing-auto-suspended'").get(landlord).c, 1);
  assert.ok(db.prepare("SELECT COUNT(*) c FROM notifications WHERE key = 'admin-listing-auto-suspended'").get().c >= 1);
  // the admin finds the reports unfair
  assert.equal((await call("POST", "/admin/reports/cap-05/dismiss", { token: admin })).status, 200);
  assert.equal(db.prepare("SELECT status FROM listings WHERE id = 'cap-05'").get().status, "active");
  // another listing: the admin suspends with a reason, then bans
  assert.equal((await call("POST", "/listings/cap-06/reports", { token: who[0], body })).status, 201);
  assert.equal((await call("POST", "/admin/reports/cap-06/suspend", { token: admin, body: { reason: "short" } })).status, 422);
  assert.equal((await call("POST", "/admin/reports/cap-06/suspend", { token: admin, body: { reason: "Misleading photos, confirmed." } })).status, 200);
  assert.equal(db.prepare("SELECT status FROM listings WHERE id = 'cap-06'").get().status, "suspended");
});

test("the audit log keeps the admin's decisions", async () => {
  const audit = (await call("GET", "/admin/audit", { token: tokenOf("admin@example.com") })).body.items;
  assert.ok(audit.some((a) => a.action === "approve_listing"));
});

test("roommates, notifications and support", async () => {
  const a = tokenOf("student.mariam@example.test"), b = tokenOf("student.nour@example.test");
  const list = (await call("GET", "/students?uni=5", { token: a })).body;
  assert.equal(list.total, 10); // every verified student at Capital University except me (a missing options filter must not hide anyone)
  const nourId = db.prepare("SELECT id FROM users WHERE email = 'student.nour@example.test'").get().id;
  assert.equal((await call("POST", `/students/${nourId}/requests`, { token: a })).status, 201);
  const req = (await call("GET", "/me/requests", { token: b })).body.items[0];
  assert.equal(req.direction, "received");
  // Before the answer: Nour sees the request on Mariam's profile, and nobody sees a phone number.
  const mariamId = req.other.id;
  const before = (await call("GET", `/students/${mariamId}`, { token: b })).body;
  assert.equal(before.request.direction, "received");
  assert.equal(before.request.status, "pending");
  assert.equal(before.student.phone, undefined);
  assert.equal((await call("PATCH", `/roommate-requests/${req.id}`, { token: b, body: { status: "accepted" } })).status, 200);
  // After accepting: both sides see the other's phone.
  const afterB = (await call("GET", `/students/${mariamId}`, { token: b })).body;
  const afterA = (await call("GET", `/students/${nourId}`, { token: a })).body;
  assert.equal(afterB.request.status, "accepted");
  assert.ok(afterB.student.phone && afterA.student.phone);
  const notes = (await call("GET", "/notifications", { token: a })).body;
  assert.ok(notes.items.some((n) => n.key === "roommate-accepted"));
  assert.equal((await call("PATCH", "/notifications/read", { token: a, body: { all: true } })).status, 204);
  assert.equal((await call("POST", "/support", { body: { topic: "other", name: "Sara", email: "sara@example.test", message: "I cannot upload my student card, please help." } })).status, 201);
  assert.equal((await call("POST", "/support", { body: { topic: "payment", name: "Sara", email: "sara@example.test", message: "I cannot upload my student card, please help." } })).status, 422); // the payment topic is gone
  assert.equal(db.prepare("SELECT COUNT(*) c FROM support_messages").get().c, 1);
});

test("expiry: old listings go offline, the owner can renew for 2 months", async () => {
  const owner = tokenOf("new.owner@example.test");
  db.prepare("UPDATE listings SET expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), newListingId);
  assert.equal(expireListings(db), 1);
  assert.equal((await call("GET", `/listings/${newListingId}`)).status, 404);
  const renewed = await call("POST", `/listings/${newListingId}/renew`, { token: owner });
  assert.equal(renewed.status, 200);
  const days = (new Date(renewed.body.expiresAt) - Date.now()) / 86400000;
  assert.ok(days > 59 && days <= 60);
  assert.equal((await call("GET", `/listings/${newListingId}`)).status, 200);
  const mine = (await call("GET", "/me/listings", { token: owner })).body.items[0];
  assert.ok(!("boostedUntil" in mine));
});
