import { Router } from "express";
import path from "node:path";
import { config } from "../config.js";
import { json, nowIso, tx } from "../db/index.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { one, upload } from "../middleware/upload.js";
import { notifyAdmins, pickLang } from "../services/common.js";
import { photoUrl, serializeListing, validateListingForm } from "../services/listings.js";
import { startPrecheck } from "../services/documents.js";
import { privateUser } from "../services/users.js";
import { badRequest, conflict, notFound, validation } from "../utils/errors.js";
import { acceptUpload, DOC_MIMES, PHOTO_MIMES, dirs, remove } from "../utils/files.js";
import { intParam, slugParam } from "../utils/http.js";
import { hasContactInfo, inRange, str } from "../utils/validators.js";

export function meRouter(db) {
  const r = Router();
  r.use(requireAuth);
  const fresh = (req) => db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);

  r.get("/", (req, res) => res.json({ user: privateUser(db, req.user, pickLang(req)) }));

  // PATCH /api/me  { name?, bio?, year?, options?, age?, field?, city?, budget?, group? }
  // Email and phone cannot be changed here (they are tied to the verified identity).
  r.patch("/", (req, res) => {
    const b = req.body ?? {};
    const f = {};
    const set = {};
    if ("name" in b) { const v = str(b.name); if (!v || v.length > 100) f.name = "required"; else set.name = v; }
    if ("bio" in b) {
      const v = str(b.bio);
      if (v.length > config.limits.bioMax) f.bio = "bioLong"; else if (hasContactInfo(v)) f.bio = "contact"; else set.bio = v; // the bio is public
    }
    if (req.user.role === "student") {
      if ("year" in b) { if (Number.isInteger(b.year) && inRange(b.year, 0, 6)) set.year = b.year; else f.year = "required"; }
      if ("options" in b) {
        const ok = Array.isArray(b.options) && b.options.every((o) => Number.isInteger(o) && inRange(o, 0, 7));
        if (ok) set.options = JSON.stringify([...new Set(b.options)].sort((a, c) => a - c)); else f.options = "required";
      }
      if ("age" in b) { if (Number.isInteger(b.age) && inRange(b.age, 16, 80)) set.age = b.age; else f.age = "required"; }
      if ("budget" in b) { if (Number.isInteger(b.budget) && inRange(b.budget, 0, config.limits.listing.rentMax)) set.budget = b.budget; else f.budget = "amount"; }
      if ("group" in b) { if (["women", "men"].includes(b.group)) set.grp = b.group; else f.group = "required"; }
      for (const k of ["field", "city"]) if (k in b) { const v = str(b[k]); if (v.length > 80 || hasContactInfo(v)) f[k] = "required"; else set[k] = v; }
    }
    if (Object.keys(f).length) throw validation(f);
    const keys = Object.keys(set);
    if (keys.length) {
      db.prepare(`UPDATE users SET ${keys.map((k) => `${k} = @${k}`).join(", ")} WHERE id = @id`).run({ ...set, id: req.user.id });
      // A changed original text makes the old English translation stale, so it is dropped.
      if (keys.some((k) => ["name", "bio", "field", "city"].includes(k))) db.prepare("UPDATE users SET i18n = NULL WHERE id = ?").run(req.user.id);
    }
    res.json({ user: privateUser(db, fresh(req), pickLang(req)), savedAt: nowIso() });
  });

  // POST /api/me/avatar   multipart: avatar (jpg/png, 10 MB)
  r.post("/avatar", ...upload([{ name: "avatar", maxCount: 1 }]), (req, res) => {
    const file = one(req, "avatar");
    if (!file) throw validation({ avatar: "required" });
    let saved;
    try { saved = acceptUpload(file, PHOTO_MIMES, dirs.photos); }
    catch (code) { if (typeof code === "string") throw validation({ avatar: code === "size" ? "fileSize" : "fileType" }); throw code; }
    if (req.user.avatar && !req.user.avatar.startsWith("/")) remove(path.join(dirs.photos, req.user.avatar));
    db.prepare("UPDATE users SET avatar = ? WHERE id = ?").run(saved.name, req.user.id);
    res.json({ user: privateUser(db, fresh(req), pickLang(req)) });
  });

  // POST /api/me/documents   multipart: id and/or student. Uploading again (after a rejection) starts a new review.
  r.post("/documents", ...upload([{ name: "id", maxCount: 1 }, { name: "student", maxCount: 1 }]), (req, res) => {
    const kinds = ["id", "student"].filter((k) => one(req, k));
    if (!kinds.length) throw validation({ id: "doc" });
    if (kinds.includes("student") && req.user.role !== "student") throw validation({ student: "notAllowed" });
    const saved = [];
    let uploaded = [];
    try {
      const docs = kinds.map((kind) => {
        const last = db.prepare("SELECT status FROM documents WHERE user_id = ? AND kind = ? ORDER BY id DESC LIMIT 1").get(req.user.id, kind);
        if (last?.status === "approved") throw conflict("This document is already approved.", { [kind]: "approved" });
        try { const d = { kind, ...acceptUpload(one(req, kind), DOC_MIMES, dirs.private) }; saved.push(d.name); return d; }
        catch (code) { if (typeof code === "string") throw validation({ [kind]: code === "size" ? "fileSize" : "fileType" }); throw code; }
      });
      tx(db, () => {
        for (const d of docs) d.id = Number(db.prepare("INSERT INTO documents (user_id, kind, file, mime, size, created_at) VALUES (?,?,?,?,?,?)").run(req.user.id, d.kind, d.name, d.mime, d.size, nowIso()).lastInsertRowid);
        notifyAdmins(db, { key: "admin-new-verification", type: "verify", params: { name: req.user.name, role: req.user.role }, target: { view: "admin", section: "queue" } });
      });
      uploaded = docs.map((d) => d.id);
    } catch (e) { saved.forEach((n) => remove(path.join(dirs.private, n))); throw e; }
    res.status(201).json({ user: privateUser(db, fresh(req), pickLang(req)) });
    startPrecheck(db, uploaded); // the AI opinion is added in the background
  });

  // GET /api/me/dashboard  -> the numbers on the Dashboard page
  r.get("/dashboard", (req, res) => {
    const body = {
      bioMax: config.limits.bioMax, expiryDays: config.listingExpiryDays,
      user: privateUser(db, req.user, pickLang(req)),
    };
    res.json(body);
  });

  // ---- saved homes (the heart) ----
  r.get("/saved", requireRole("student"), (req, res) => {
    const ids = db.prepare(`SELECT l.* FROM saved_listings s JOIN listings l ON l.id = s.listing_id JOIN users u ON u.id = l.landlord_id
        WHERE s.user_id = ? AND l.status = 'active' ORDER BY s.created_at DESC`).all(req.user.id);
    res.json({ items: ids.map((l) => serializeListing(db, l, { lang: pickLang(req), viewerId: req.user.id })) });
  });
  r.put("/saved/:listingId", requireRole("student"), (req, res) => {
    const id = slugParam(req.params.listingId, "listing id");
    if (!db.prepare("SELECT 1 FROM listings WHERE id = ? AND status = 'active'").get(id)) throw notFound("Listing not found.");
    db.prepare("INSERT OR IGNORE INTO saved_listings (user_id, listing_id, created_at) VALUES (?,?,?)").run(req.user.id, id, nowIso());
    res.status(204).end();
  });
  r.delete("/saved/:listingId", requireRole("student"), (req, res) => {
    db.prepare("DELETE FROM saved_listings WHERE user_id = ? AND listing_id = ?").run(req.user.id, slugParam(req.params.listingId, "listing id"));
    res.status(204).end();
  });

  // ---- landowner: my listings and the Add Listing draft ----
  r.get("/listings", requireRole("landowner"), (req, res) => {
    const rows = db.prepare("SELECT * FROM listings WHERE landlord_id = ? ORDER BY added_at DESC").all(req.user.id);
    const lang = pickLang(req);
    res.json({
      items: rows.map((l) => ({
        ...serializeListing(db, l, { lang, withLandlord: false }),
        status: l.status, statusReason: l.status_reason, expiresAt: l.expires_at,
        reports: db.prepare("SELECT COUNT(DISTINCT reporter_id) c FROM reports WHERE listing_id = ? AND status = 'open'").get(l.id).c,
      })),
    });
  });
  r.get("/listing-draft", requireRole("landowner"), (req, res) => {
    const d = db.prepare("SELECT data, saved_at FROM listing_drafts WHERE user_id = ?").get(req.user.id);
    res.json({ draft: d ? json(d.data, {}) : null, savedAt: d?.saved_at ?? null });
  });
  // PUT /api/me/listing-draft  { ...form }  (text fields only; photos and the ownership document are not kept in drafts)
  r.put("/listing-draft", requireRole("landowner"), (req, res) => {
    const form = req.body && typeof req.body === "object" ? req.body : null;
    if (!form) throw badRequest("Send the form as JSON.");
    const data = JSON.stringify(form);
    if (data.length > 20_000) throw badRequest("Draft is too large.");
    const now = nowIso();
    db.prepare("INSERT INTO listing_drafts (user_id, data, saved_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, saved_at = excluded.saved_at").run(req.user.id, data, now);
    res.json({ savedAt: now });
  });
  r.delete("/listing-draft", requireRole("landowner"), (req, res) => {
    db.prepare("DELETE FROM listing_drafts WHERE user_id = ?").run(req.user.id);
    res.status(204).end();
  });

  // ---- roommate requests ----
  r.get("/requests", requireRole("student"), (req, res) => {
    const rows = db.prepare(`SELECT q.*, a.name AS from_name, b.name AS to_name FROM roommate_requests q
        JOIN users a ON a.id = q.from_id JOIN users b ON b.id = q.to_id WHERE q.from_id = ? OR q.to_id = ? ORDER BY q.created_at DESC`).all(req.user.id, req.user.id);
    res.json({
      items: rows.map((q) => ({
        id: q.id, status: q.status, createdAt: q.created_at, direction: q.from_id === req.user.id ? "sent" : "received",
        other: q.from_id === req.user.id ? { id: q.to_id, name: q.to_name } : { id: q.from_id, name: q.from_name },
      })),
    });
  });

  // Used by the Add Listing "check my form" button: the same checks as submitting, without saving anything.
  r.post("/listing-check", requireRole("landowner"), (req, res) => {
    const f = validateListingForm(req.body ?? {}, { photoCount: Number(req.body?.photoCount) || 0, hasDoc: !!req.body?.hasDoc, agree: !!req.body?.agree });
    res.json({ valid: Object.keys(f).length === 0, fields: f });
  });

  return r;
}
