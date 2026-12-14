import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb, tx } from "../src/db/index.js";
import { seedSample } from "../src/db/seed.js";
import { hashPassword, verifyPassword } from "../src/utils/password.js";
import { signToken, verifyToken } from "../src/utils/token.js";
import { hasContactInfo, isEmail, isPhone, isStrongPassword, normalizePhone, parseAmount } from "../src/utils/validators.js";
import { normalizeFilters, searchListings, validateListingForm, createListing, serializeListing } from "../src/services/listings.js";
import { AUTO_REASON, autoSuspendIfNeeded } from "../src/services/reports.js";

test("validators match the front end", () => {
  assert.ok(isPhone("01012345678") && isPhone("+201512345678") && isPhone("٠١٠١٢٣٤٥٦٧٨"));
  assert.ok(!isPhone("0131234567") && !isPhone("12345"));
  assert.equal(normalizePhone("010 1234 5678"), "+201012345678");
  assert.equal(normalizePhone("+20 101 234 5678"), "+201012345678");
  assert.ok(isEmail("a@b.co") && !isEmail("a@b") && !isEmail("a b@c.de"));
  assert.ok(isStrongPassword("abcdefg1") && !isStrongPassword("abcdefgh") && !isStrongPassword("a1"));
  assert.ok(hasContactInfo("call 010 1234 5678") && hasContactInfo("me@mail.com") && hasContactInfo("٠١٠١٢٣٤٥٦٧٨"));
  assert.ok(!hasContactInfo("3 rooms, 2nd floor, 12 minutes away"));
  assert.equal(parseAmount("3,500"), 3500);
  assert.equal(parseAmount("٣٥٠٠"), 3500);
  assert.ok(Number.isNaN(parseAmount("12.5")) && Number.isNaN(parseAmount("abc")));
});

test("passwords are hashed with scrypt and verified", async () => {
  const h = await hashPassword("Passw0rdX");
  assert.match(h, /^scrypt\$/);
  assert.ok(await verifyPassword("Passw0rdX", h));
  assert.ok(!(await verifyPassword("passw0rdx", h)));
  assert.ok(!(await verifyPassword("x", "garbage")));
});

test("tokens: valid, expired, tampered, wrong algorithm", () => {
  const t = signToken({ sub: 7 }, 60);
  assert.equal(verifyToken(t).sub, 7);
  assert.equal(verifyToken(signToken({ sub: 7 }, -10)), null);
  const [h, b, s] = t.split(".");
  const forged = Buffer.from(JSON.stringify({ sub: 1, exp: 9999999999 })).toString("base64url");
  assert.equal(verifyToken(`${h}.${forged}.${s}`), null);
  const none = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  assert.equal(verifyToken(`${none}.${b}.`), null);
  assert.equal(verifyToken("nonsense"), null);
});

test("nested transactions roll back only the inner part", () => {
  const db = openDb(":memory:");
  db.exec("CREATE TABLE t (n INTEGER)");
  tx(db, () => {
    db.exec("INSERT INTO t VALUES (1)");
    try { tx(db, () => { db.exec("INSERT INTO t VALUES (2)"); throw new Error("inner fails"); }); } catch { /* expected */ }
    db.exec("INSERT INTO t VALUES (3)");
  });
  assert.deepEqual(db.prepare("SELECT n FROM t ORDER BY n").all().map((r) => r.n), [1, 3]);
});

test("sample data loads once and search behaves like the front end", async () => {
  const db = openDb(":memory:");
  assert.deepEqual(seedSample(db, "x"), { landlords: 9, students: 10, listings: 85 });
  assert.deepEqual(seedSample(db, "x"), { landlords: 0, students: 0, listings: 0 });
  // pictures: every sample home has 3 or more, and the sample students have their profile pictures
  const fewPhotos = db.prepare("SELECT COUNT(*) c FROM (SELECT listing_id FROM listing_photos GROUP BY listing_id HAVING COUNT(*) < 3)").get().c;
  assert.equal(fewPhotos, 0);
  assert.equal(db.prepare("SELECT avatar FROM users WHERE seed_key = 'student:roma'").get().avatar, "/images/people/roma.jpg");
  assert.equal(db.prepare("SELECT avatar FROM users WHERE seed_key = 'student:batol'").get().avatar, "/images/people/batol.jpg");

  // 35 homes around Capital University (position 5): 11 near it, 11 Helwan, 8 Ain Helwan, 5 Hadayek Helwan
  const all = searchListings(db, normalizeFilters({ uni: "5" }), "price", { limit: 50 });
  assert.equal(all.total, 35);
  const count = (d) => db.prepare("SELECT COUNT(*) c FROM listings WHERE district = ?").get(d).c;
  assert.deepEqual([count("around-capital"), count("helwan"), count("ain-helwan"), count("hadayek-helwan")], [11, 11, 8, 5]);
  assert.ok(all.items.every((i) => i.lat > 29.8 && i.lat < 29.9 && i.lng > 31.2 && i.lng < 31.4)); // every home has a map position
  assert.deepEqual(all.items.map((i) => i.price), all.items.map((i) => i.price).sort((a, b) => a - b)); // cheapest first

  const newest = searchListings(db, normalizeFilters({ uni: "5" }), "newest", { limit: 50 });
  const dates = newest.items.map((i) => i.added);
  assert.deepEqual(dates, [...dates].sort().reverse());

  const women = searchListings(db, normalizeFilters({ uni: "5", gender: "women", amenities: "wifi,laundry" }));
  assert.ok(women.items.length > 0 && women.items.every((i) => i.gender === "women" && i.amenities.includes("laundry")));

  const verified = searchListings(db, normalizeFilters({ uni: "5", verified: "1" }), "price", { limit: 50 });
  assert.ok(verified.items.every((i) => i.landlord.verified));
  assert.ok(verified.total < 35); // Tarek is not verified

  // the other universities have their own sample homes
  for (const uni of [0, 1, 2, 3, 4]) assert.equal(searchListings(db, normalizeFilters({ uni: String(uni) })).total, 10);

  const range = searchListings(db, normalizeFilters({ min: "3000", max: "4000" }), "price", { limit: 50 });
  assert.ok(range.items.length > 0 && range.items.every((i) => i.price >= 3000 && i.price <= 4000));

  const page = searchListings(db, normalizeFilters({ uni: "5" }), "price", { limit: 4, offset: 4 });
  assert.equal(page.items.length, 4);
  assert.equal(page.total, 35);

  // "Search this area": a box around the campus keeps only the homes inside it
  const box = searchListings(db, normalizeFilters({ uni: "5", bbox: "29.845,31.335,29.857,31.349" }), "price", { limit: 50 });
  assert.ok(box.total > 0 && box.total < 35);

  // The phone number must never be in a listing response.
  assert.ok(!JSON.stringify(all).includes("+2010055501"));
  // No boost anywhere.
  assert.ok(!JSON.stringify(all).includes("boost"));
});

test("3 different reporters in 30 days suspend a listing automatically", () => {
  const db = openDb(":memory:");
  seedSample(db, "x");
  const l = db.prepare("SELECT id, title, landlord_id FROM listings WHERE id = 'cap-01'").get();
  const reporters = db.prepare("SELECT id FROM users WHERE role = 'student' LIMIT 4").all().map((r) => r.id);
  const report = (uid, when = new Date().toISOString()) => db.prepare("INSERT INTO reports (listing_id, reporter_id, reason, details, created_at) VALUES (?,?,?,?,?)").run(l.id, uid, "scam", "x".repeat(25), when);

  report(reporters[0]); report(reporters[1]);
  assert.equal(autoSuspendIfNeeded(db, l), false); // only 2 people
  assert.equal(db.prepare("SELECT status FROM listings WHERE id = ?").get(l.id).status, "active");

  report(reporters[2]);
  assert.equal(autoSuspendIfNeeded(db, l), true); // the third one
  const row = db.prepare("SELECT status, status_reason FROM listings WHERE id = ?").get(l.id);
  assert.equal(row.status, "suspended");
  assert.equal(row.status_reason, AUTO_REASON);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND key = 'listing-auto-suspended'").get(l.landlord_id).c, 1);

  // Old reports (older than 30 days) do not count.
  const l2 = db.prepare("SELECT id, title, landlord_id FROM listings WHERE id = 'cap-02'").get();
  const old = new Date(Date.now() - 40 * 86400000).toISOString();
  for (const uid of reporters.slice(0, 3)) db.prepare("INSERT INTO reports (listing_id, reporter_id, reason, details, created_at) VALUES (?,?,?,?,?)").run(l2.id, uid, "scam", "x".repeat(25), old);
  assert.equal(autoSuspendIfNeeded(db, l2), false);
});

test("a database that still has stays, reviews and ratings is cleaned up without losing accounts", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mo5-")), "old.db");
  const old = openDb(file);
  seedSample(old, "x");
  const before = old.prepare("SELECT COUNT(*) c FROM users").get().c;
  old.exec(`CREATE TABLE stays (id INTEGER PRIMARY KEY);
    CREATE TABLE reviews (id INTEGER PRIMARY KEY, stay_id INTEGER REFERENCES stays(id));
    INSERT INTO stays (id) VALUES (1); INSERT INTO reviews (id, stay_id) VALUES (1, 1);
    ALTER TABLE users ADD COLUMN rating REAL NOT NULL DEFAULT 0; ALTER TABLE users ADD COLUMN reviews INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE listings ADD COLUMN rating REAL NOT NULL DEFAULT 0; ALTER TABLE listings ADD COLUMN reviews INTEGER NOT NULL DEFAULT 0;`);
  old.close();
  const db = openDb(file);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);
  assert.ok(!tables.includes("stays") && !tables.includes("reviews"));
  for (const t of ["users", "listings"]) assert.ok(!db.prepare(`PRAGMA table_info(${t})`).all().some((c) => c.name === "rating" || c.name === "reviews"));
  assert.equal(db.prepare("SELECT COUNT(*) c FROM users").get().c, before);
  db.close();
});

const goodForm = {
  name: "Bright private room in Dokki", type: "private", area: "16", floor: "3", bathrooms: "shared1",
  description: "A quiet furnished room close to the metro, for one student.", governorate: "giza", district: "dokki", street: "Tahrir St",
  university: "0", walk: "10", address: "Near Dokki metro", lat: "30.0345", lng: "31.2075", rent: "3200", deposit: "0", internetWater: "included", electricityGas: "split",
  minStay: "3", from: "2099-01-01", residents: "3", places: "1", group: "women", perRoom: "1", ownerRole: "owner",
};
test("Add Listing validation (same rules as the form)", () => {
  assert.deepEqual(validateListingForm(goodForm, { photoCount: 3, hasDoc: true, agree: true }), {});
  const bad = validateListingForm({ ...goodForm, name: "Hi", rent: "0", deposit: "abc", places: "9", residents: "3", university: "", street: "mail me a@b.co" }, { photoCount: 1, hasDoc: false, agree: false });
  assert.equal(bad.name, "nameShort");
  assert.equal(validateListingForm({ ...goodForm, lat: "" }, { photoCount: 3, hasDoc: true, agree: true }).lat, "pin");
  assert.equal(bad.rent, "amount");
  assert.equal(bad.deposit, "amount");
  assert.equal(bad.places, "placesMax");
  assert.equal(bad.university, "required");
  assert.equal(bad.street, "contact");
  assert.equal(bad.photos, "photos");
  assert.equal(bad.doc, "doc");
  assert.equal(bad.agree, "confirm");
  assert.deepEqual(validateListingForm({ ...goodForm, deposit: "0" }, { photoCount: 10, hasDoc: true, agree: true }), {}); // 0 = no deposit; 10 photos is the maximum
  assert.equal(validateListingForm(goodForm, { photoCount: 11, hasDoc: true, agree: true }).photos, "photosMax");
});

test("a landowner's private address is never public, and the map pin is saved", () => {
  const db = openDb(":memory:");
  seedSample(db, "x");
  const landlord = db.prepare("SELECT id FROM users WHERE role = 'landowner'").get();
  const id = createListing(db, landlord.id, goodForm, [], "deed.png");
  const l = serializeListing(db, db.prepare("SELECT * FROM listings WHERE id = ?").get(id));
  assert.equal(l.address, "Tahrir St");
  assert.deepEqual([l.lat, l.lng], [30.0345, 31.2075]);
  assert.ok(!JSON.stringify(l).includes("Near Dokki metro"));
});
