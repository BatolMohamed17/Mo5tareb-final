import { Router } from "express";
import path from "node:path";
import { config } from "../config.js";
import { json, nowIso, tx } from "../db/index.js";
import { requireAuth, requireRole, requireVerifiedStudent } from "../middleware/auth.js";
import { writeLimit } from "../middleware/limits.js";
import { one, upload } from "../middleware/upload.js";
import { addDays, notify, notifyAdmins, pickLang } from "../services/common.js";
import { createListing, getVisibleListing, normalizeFilters, searchListings, serializeListing, validateListingForm } from "../services/listings.js";
import { badRequest, conflict, forbidden, HttpError, notFound, validation } from "../utils/errors.js";
import { acceptUpload, DOC_MIMES, PHOTO_MIMES, dirs, remove } from "../utils/files.js";
import { intParam, pageParams, slugParam } from "../utils/http.js";
import { hasContactInfo, inRange, parseAmount, str } from "../utils/validators.js";
import { autoSuspendIfNeeded } from "../services/reports.js";
import { REPORT_REASONS } from "./reports.js";

// multipart fields can arrive as a repeated field, a JSON array or a comma list. All three work.
const asList = (v) => {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v !== "string" || !v) return [];
  if (v.startsWith("[")) { try { const a = JSON.parse(v); return Array.isArray(a) ? a.map(String) : []; } catch { return []; } }
  return v.split(",").map((s) => s.trim()).filter(Boolean);
};

export function listingsRouter(db) {
  const r = Router();

  const ownListing = (req) => {
    const l = db.prepare("SELECT * FROM listings WHERE id = ?").get(slugParam(req.params.id));
    if (!l) throw notFound("Listing not found.");
    if (l.landlord_id !== req.user.id) throw forbidden("This is not your listing.");
    return l;
  };

  // GET /api/listings?uni=&min=&max=&gender=&room=&amenities=wifi,ac&verified=1&sort=price|newest&page=&pageSize=&bbox=
  r.get("/", (req, res) => {
    const sort = req.query.sort === "newest" ? "newest" : "price";
    const { limit, offset, page, pageSize } = pageParams(req.query, { defaultSize: 20, maxSize: 50 });
    const out = searchListings(db, normalizeFilters(req.query), sort, { limit, offset, lang: pickLang(req), viewerId: req.user?.id ?? null });
    res.json({ ...out, page, pageSize });
  });

  // GET /api/listings/featured  -> the three newest homes for the landing page (Capital University ones first)
  r.get("/featured", (req, res) => {
    const rows = db.prepare(`SELECT l.* FROM listings l JOIN users u ON u.id = l.landlord_id
        WHERE l.status = 'active' AND (l.expires_at IS NULL OR l.expires_at > ?) AND u.status = 'active'
        ORDER BY (l.uni = 5) DESC, l.added_at DESC, l.id LIMIT 3`).all(nowIso());
    res.json({ items: rows.map((l) => serializeListing(db, l, { lang: pickLang(req), viewerId: req.user?.id ?? null })) });
  });

  // POST /api/listings   multipart/form-data  (landowners only)
  //   the Add Listing form fields (name, type, area, floor, bathrooms, description, governorate, district, street, university, walk, address,
  //   rent, deposit, internetWater, electricityGas, minStay, from, extra, residents, places, group, perRoom, amenities, rules, notes, ownerRole, agree)
  //   files: photos (3 to 10 jpg/png), doc (proof of ownership: jpg/png/pdf).   photoSpaces = JSON array, one entry per photo.
  r.post("/", requireRole("landowner"), writeLimit, ...upload([{ name: "photos", maxCount: config.limits.listing.photosMax }, { name: "doc", maxCount: 1 }]), (req, res) => {
    const b = { ...req.body, amenities: asList(req.body?.amenities), rules: asList(req.body?.rules) };
    const photoFiles = req.files?.photos ?? [];
    const agree = ["true", "1", "on"].includes(String(b.agree));
    const errors = validateListingForm(b, { photoCount: photoFiles.length, hasDoc: !!one(req, "doc"), agree });
    if (Object.keys(errors).length) throw validation(errors);

    const waiting = db.prepare("SELECT COUNT(*) c FROM listings WHERE landlord_id = ? AND status = 'pending'").get(req.user.id).c;
    if (waiting >= 10) throw new HttpError(429, "too_many_pending", "You already have 10 listings waiting for review.");

    const spaces = asList(b.photoSpaces);
    const savedPhotos = [];
    let docName;
    try {
      photoFiles.forEach((f, i) => {
        try { savedPhotos.push({ ...acceptUpload(f, PHOTO_MIMES, dirs.photos), space: spaces[i] }); }
        catch (code) { if (typeof code === "string") throw validation({ photos: code === "size" ? "fileSize" : "fileType" }); throw code; }
      });
      try { docName = acceptUpload(one(req, "doc"), DOC_MIMES, dirs.private).name; }
      catch (code) { if (typeof code === "string") throw validation({ doc: code === "size" ? "fileSize" : "fileType" }); throw code; }

      const id = tx(db, () => {
        const newId = createListing(db, req.user.id, b, savedPhotos.map((p) => ({ file: p.name, space: p.space })), docName);
        db.prepare("DELETE FROM listing_drafts WHERE user_id = ?").run(req.user.id);
        notifyAdmins(db, { key: "admin-new-listing", type: "home", params: { title: str(b.name) }, target: { view: "admin", section: "listings" } });
        return newId;
      });
      res.status(201).json({ id, status: "pending" });
    } catch (e) {
      savedPhotos.forEach((p) => remove(path.join(dirs.photos, p.name)));
      if (docName) remove(path.join(dirs.private, docName));
      throw e;
    }
  });

  // GET /api/listings/:id   (no phone number in here, ever)
  r.get("/:id", (req, res) => {
    const id = slugParam(req.params.id);
    const row = getVisibleListing(db, id);
    // The owner and admins can still open their own pending / suspended listing.
    const hidden = !row && req.user && (req.user.role === "admin" || db.prepare("SELECT 1 FROM listings WHERE id = ? AND landlord_id = ?").get(id, req.user.id))
      ? db.prepare("SELECT * FROM listings WHERE id = ?").get(id) : null;
    const l = row ?? hidden;
    if (!l) throw notFound("Listing not found.");
    res.json({ listing: { ...serializeListing(db, l, { lang: pickLang(req), viewerId: req.user?.id ?? null }), status: row ? "active" : l.status } });
  });

  // PATCH /api/listings/:id  { price?, deposit?, title?, description? }   (owner)
  // A new title or description sends an active listing back to review, so approved text cannot be swapped for something else.
  r.patch("/:id", requireRole("landowner"), writeLimit, (req, res) => {
    const l = ownListing(req);
    const b = req.body ?? {};
    const L = config.limits.listing;
    const f = {}, set = {};
    if ("price" in b) { const v = parseAmount(b.price); if (inRange(v, 1, L.rentMax)) set.price = v; else f.price = "amount"; }
    if ("deposit" in b) { const v = parseAmount(b.deposit); if (inRange(v, 0, L.rentMax)) set.deposit = v; else f.deposit = "amount"; }
    let textChanged = false;
    if ("title" in b) { const v = str(b.title); if (v.length < L.titleMin || v.length > L.titleMax) f.title = "nameShort"; else if (hasContactInfo(v)) f.title = "contact"; else { set.title = v; textChanged = true; } }
    if ("description" in b) { const v = str(b.description); if (v.length < L.descMin || v.length > L.descMax) f.description = "descShort"; else if (hasContactInfo(v)) f.description = "contact"; else { set.description = v; textChanged = true; } }
    if (Object.keys(f).length) throw validation(f);
    if (!Object.keys(set).length) throw badRequest("Nothing to change.");
    if (textChanged) { set.i18n = null; if (l.status === "active") set.status = "pending"; } // old translations no longer match
    set.updated_at = nowIso();
    db.prepare(`UPDATE listings SET ${Object.keys(set).map((k) => `${k} = @${k}`).join(", ")} WHERE id = @id`).run({ ...set, id: l.id });
    res.json({ id: l.id, status: set.status ?? l.status });
  });

  // DELETE /api/listings/:id  -> takes it offline (status "expired"); POST /:id/renew puts it back for another 2 months.
  r.delete("/:id", requireRole("landowner"), (req, res) => {
    const l = ownListing(req);
    db.prepare("UPDATE listings SET status = 'expired', updated_at = ? WHERE id = ? AND status IN ('active','pending')").run(nowIso(), l.id);
    res.status(204).end();
  });
  r.post("/:id/renew", requireRole("landowner"), (req, res) => {
    const l = ownListing(req);
    if (l.status !== "expired" && l.status !== "active") throw conflict("Only an active or expired listing can be renewed.");
    if (!l.approved_at) throw conflict("This listing was never approved.");
    const exp = addDays(nowIso(), config.listingExpiryDays);
    db.prepare("UPDATE listings SET status = 'active', expires_at = ?, updated_at = ? WHERE id = ?").run(exp, nowIso(), l.id);
    res.json({ id: l.id, status: "active", expiresAt: exp });
  });

  // POST /api/listings/:id/reveal-contact   (verified students only)
  // The landlord's phone is sent only here, only to a verified student, and every reveal is logged.
  r.post("/:id/reveal-contact", requireVerifiedStudent, writeLimit, (req, res) => {
    const l = getVisibleListing(db, slugParam(req.params.id));
    if (!l) throw notFound("Listing not found.");
    const today = db.prepare("SELECT COUNT(*) c FROM contact_reveals WHERE student_id = ? AND created_at > ?").get(req.user.id, new Date(Date.now() - 86400000).toISOString()).c;
    if (today >= 30) throw new HttpError(429, "reveal_limit", "You have reached today's limit for viewing contact numbers.");
    const phone = db.prepare("SELECT phone FROM users WHERE id = ?").get(l.landlord_id).phone;
    db.prepare("INSERT INTO contact_reveals (student_id, listing_id, created_at) VALUES (?,?,?)").run(req.user.id, l.id, nowIso());
    res.set("Cache-Control", "no-store").json({ phone });
  });

  // POST /api/listings/:id/reports  { reason, details }   -> Report window
  r.post("/:id/reports", requireAuth, writeLimit, (req, res) => {
    const l = getVisibleListing(db, slugParam(req.params.id));
    if (!l) throw notFound("Listing not found.");
    if (l.landlord_id === req.user.id) throw forbidden("You cannot report your own listing.");
    const { reason, details } = req.body ?? {};
    const f = {};
    if (!REPORT_REASONS.includes(reason)) f.reason = "required";
    const text = str(details);
    if (text.length < config.limits.text.min) f.details = "short"; else if (text.length > config.limits.text.max) f.details = "long";
    if (Object.keys(f).length) throw validation(f);
    if (db.prepare("SELECT 1 FROM reports WHERE listing_id = ? AND reporter_id = ?").get(l.id, req.user.id)) throw conflict("You already reported this listing.");
    tx(db, () => {
      db.prepare("INSERT INTO reports (listing_id, reporter_id, reason, details, created_at) VALUES (?,?,?,?,?)").run(l.id, req.user.id, reason, text, nowIso());
      notifyAdmins(db, { key: "admin-new-report", type: "report", params: { title: l.title }, target: { view: "admin", section: "reports" } });
      // 3 different reporters in 30 days: the listing is suspended automatically (SRS FR-16).
      autoSuspendIfNeeded(db, l);
    });
    res.status(201).json({ ok: true });
  });

  return r;
}
