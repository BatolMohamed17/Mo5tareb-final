import { Router } from "express";
import path from "node:path";
import { config } from "../config.js";
import { json, nowIso, tx } from "../db/index.js";
import { requireRole } from "../middleware/auth.js";
import { audit, notify, pickLang, refreshVerified } from "../services/common.js";
import { approveListing, serializeListing } from "../services/listings.js";
import { AUTO_REASON } from "../services/reports.js";
import { conflict, notFound, validation } from "../utils/errors.js";
import { dirs } from "../utils/files.js";
import { intParam, pageParams, slugParam } from "../utils/http.js";


const KIND_LABEL = { id: "national", student: "student" }; // the Verification queue filter calls the id document "national"

// Everything here is for administrators only. Every decision is written to the audit log with who, what and why.
export function adminRouter(db) {
  const r = Router();
  r.use(requireRole("admin"));

  // Reject / suspend / ban need a written reason of at least 10 characters (same rule as the Reason dialog).
  const reasonOf = (req) => {
    const reason = String(req.body?.reason ?? "").trim();
    if (reason.length < 10) throw validation({ reason: "reasonShort" });
    if (reason.length > 500) throw validation({ reason: "reasonLong" });
    return reason;
  };

  // GET /api/admin/stats  -> the four number cards
  r.get("/stats", (_req, res) => {
    const c = (sql, ...a) => db.prepare(sql).get(...a).c;
    const hours = db.prepare("SELECT AVG((julianday(reviewed_at) - julianday(created_at)) * 24) h FROM documents WHERE reviewed_at IS NOT NULL AND reviewed_at > ?")
      .get(new Date(Date.now() - 30 * 86400000).toISOString()).h;
    res.json({
      pendingVerifications: c("SELECT COUNT(*) c FROM documents WHERE status = 'pending'"),
      reportedListings: c("SELECT COUNT(DISTINCT listing_id) c FROM reports WHERE status = 'open'"),
      verifiedUsers: c("SELECT COUNT(*) c FROM users WHERE verified = 1 AND role != 'admin'"),
      avgReviewHours: hours == null ? null : Math.round(hours),
      pendingListings: c("SELECT COUNT(*) c FROM listings WHERE status = 'pending'"),
    });
  });

  // ---------- verification queue ----------
  // GET /api/admin/verifications?status=pending&kind=all|student|national&page=
  r.get("/verifications", (req, res) => {
    const status = ["pending", "approved", "rejected"].includes(req.query.status) ? req.query.status : "pending";
    const kind = req.query.kind === "student" ? "student" : req.query.kind === "national" ? "id" : null;
    const { limit, offset, page, pageSize } = pageParams(req.query, { defaultSize: 20, maxSize: 100 });
    const where = "d.status = @status" + (kind ? " AND d.kind = @kind" : "");
    const p = { status, ...(kind ? { kind } : {}) };
    const total = db.prepare(`SELECT COUNT(*) c FROM documents d WHERE ${where}`).get(p).c;
    const rows = db.prepare(`SELECT d.*, u.name, u.role, u.university, u.field, u.year FROM documents d JOIN users u ON u.id = d.user_id
        WHERE ${where} ORDER BY (d.ai_state = 'suspicious') DESC, d.created_at DESC LIMIT @limit OFFSET @offset`).all({ ...p, limit, offset });
    res.json({
      total, page, pageSize,
      items: rows.map((d) => ({
        id: d.id, status: d.status, reason: d.reason, createdAt: d.created_at, mime: d.mime, docKind: KIND_LABEL[d.kind],
        user: { id: d.user_id, name: d.name, role: d.role, university: d.university },
        identityApproved: !!db.prepare("SELECT 1 FROM documents WHERE user_id = ? AND kind = 'id' AND status = 'approved'").get(d.user_id),
        // The AI's opinion (a hint only): state = passed | uncertain | suspicious | unchecked, reasons = codes. null = the AI was off.
        ai: d.ai_state ? { state: d.ai_state, reasons: json(d.ai_reasons, []) } : null,
        file: `/api/admin/documents/${d.id}/file`,
      })),
    });
  });

  // GET /api/admin/documents/:id/file  -> the uploaded document (admins only, never cached)
  r.get("/documents/:id/file", (req, res) => {
    const d = db.prepare("SELECT file, mime FROM documents WHERE id = ?").get(intParam(req.params.id));
    if (!d) throw notFound("Document not found.");
    res.set({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Type": d.mime, "Content-Disposition": "inline" });
    res.sendFile(path.join(dirs.private, d.file), (err) => { if (err && !res.headersSent) res.status(404).json({ error: { code: "not_found", message: "File missing." } }); });
  });

  const reviewDoc = (req, decision) => {
    const d = db.prepare("SELECT d.*, u.name FROM documents d JOIN users u ON u.id = d.user_id WHERE d.id = ?").get(intParam(req.params.id));
    if (!d) throw notFound("Document not found.");
    if (d.status !== "pending") throw conflict("A decision was already taken on this document.");
    const reason = decision === "rejected" ? reasonOf(req) : null;
    tx(db, () => {
      db.prepare("UPDATE documents SET status = ?, reason = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?").run(decision, reason, req.user.id, nowIso(), d.id);
      const nowVerified = refreshVerified(db, d.user_id);
      notify(db, d.user_id, {
        key: decision === "approved" ? "docs-approved" : "docs-rejected", type: "verify",
        params: { kind: KIND_LABEL[d.kind], reason, verified: nowVerified }, target: { view: "dashboard" },
      });
      audit(db, req.user.id, { action: decision === "approved" ? "approve" : "reject", subject: `${d.name} · ${KIND_LABEL[d.kind]}`, targetType: "document", targetId: d.id, reason });
    });
    return { id: d.id, status: decision };
  };
  r.post("/documents/:id/approve", (req, res) => res.json(reviewDoc(req, "approved")));
  r.post("/documents/:id/reject", (req, res) => res.json(reviewDoc(req, "rejected")));

  // ---------- reported listings ----------
  // GET /api/admin/reports  -> open reports grouped by listing (suspended listings first, then most reporters)
  r.get("/reports", (_req, res) => {
    const groups = db.prepare(`SELECT l.id, l.title, l.status, l.landlord_id, u.name AS owner, COUNT(DISTINCT r.reporter_id) AS count, MAX(r.created_at) AS latest
        FROM reports r JOIN listings l ON l.id = r.listing_id JOIN users u ON u.id = l.landlord_id WHERE r.status = 'open'
        GROUP BY l.id ORDER BY (l.status = 'suspended') DESC, count DESC, latest DESC`).all(); // already-suspended listings (e.g. automatic ones) come first
    res.json({
      items: groups.map((g) => ({
        listingId: g.id, title: g.title, listingStatus: g.status, owner: { id: g.landlord_id, name: g.owner }, count: g.count, latest: g.latest,
        otherReportedListings: db.prepare("SELECT COUNT(DISTINCT listing_id) c FROM reports r JOIN listings l ON l.id = r.listing_id WHERE l.landlord_id = ? AND r.status = 'open' AND l.id != ?").get(g.landlord_id, g.id).c,
        reasons: db.prepare("SELECT reason, COUNT(*) n FROM reports WHERE listing_id = ? AND status = 'open' GROUP BY reason ORDER BY n DESC").all(g.id),
        evidence: db.prepare("SELECT reason, details AS text, created_at AS date FROM reports WHERE listing_id = ? AND status = 'open' ORDER BY created_at DESC").all(g.id),
      })),
    });
  });

  const moderate = (req, action) => {
    const id = slugParam(req.params.listingId, "listing id");
    const l = db.prepare("SELECT l.*, u.name AS owner FROM listings l JOIN users u ON u.id = l.landlord_id WHERE l.id = ?").get(id);
    if (!l) throw notFound("Listing not found.");
    if (!db.prepare("SELECT 1 FROM reports WHERE listing_id = ? AND status = 'open'").get(id)) throw conflict("There are no open reports for this listing.");
    const reason = action === "dismiss" ? null : reasonOf(req);
    tx(db, () => {
      if (action === "suspend") {
        db.prepare("UPDATE listings SET status = 'suspended', status_reason = ?, updated_at = ? WHERE id = ?").run(reason, nowIso(), id);
        db.prepare("UPDATE reports SET status = 'suspended' WHERE listing_id = ? AND status = 'open'").run(id);
        notify(db, l.landlord_id, { key: "listing-suspended", type: "alert", params: { title: l.title, reason }, target: { view: "dashboard" } });
      } else if (action === "ban") {
        // Banning hides the account and ALL its listings, and logs the user out right away.
        db.prepare("UPDATE users SET status = 'banned', ban_reason = ?, token_version = token_version + 1 WHERE id = ? AND role != 'admin'").run(reason, l.landlord_id);
        db.prepare("UPDATE reports SET status = 'banned' WHERE listing_id IN (SELECT id FROM listings WHERE landlord_id = ?) AND status = 'open'").run(l.landlord_id);
      } else {
        db.prepare("UPDATE reports SET status = 'dismissed' WHERE listing_id = ? AND status = 'open'").run(id);
        // If the system suspended it by itself and the admin finds the reports unfair, the listing goes back online.
        if (l.status === "suspended" && l.status_reason === AUTO_REASON) {
          db.prepare("UPDATE listings SET status = 'active', status_reason = NULL, updated_at = ? WHERE id = ?").run(nowIso(), id);
          notify(db, l.landlord_id, { key: "listing-restored", type: "home", params: { title: l.title }, target: { view: "dashboard" } });
        }
      }
      audit(db, req.user.id, { action, subject: `${l.title} · ${l.owner}`, targetType: "listing", targetId: id, reason });
    });
    return { listingId: id, status: action === "suspend" ? "suspended" : action === "ban" ? "banned" : "dismissed" };
  };
  r.post("/reports/:listingId/suspend", (req, res) => res.json(moderate(req, "suspend")));
  r.post("/reports/:listingId/ban", (req, res) => res.json(moderate(req, "ban")));
  r.post("/reports/:listingId/dismiss", (req, res) => res.json(moderate(req, "dismiss")));

  // ---------- new listings waiting for approval ----------
  r.get("/listings", (req, res) => {
    const status = ["pending", "active", "rejected", "suspended", "expired"].includes(req.query.status) ? req.query.status : "pending";
    const { limit, offset, page, pageSize } = pageParams(req.query, { defaultSize: 20, maxSize: 100 });
    const total = db.prepare("SELECT COUNT(*) c FROM listings WHERE status = ?").get(status).c;
    const rows = db.prepare("SELECT l.*, u.name AS owner, u.verified AS owner_verified FROM listings l JOIN users u ON u.id = l.landlord_id WHERE l.status = ? ORDER BY l.added_at ASC LIMIT ? OFFSET ?").all(status, limit, offset);
    res.json({
      total, page, pageSize,
      items: rows.map((l) => ({
        ...serializeListing(db, l, { lang: pickLang(req), withLandlord: false }), status: l.status, privateAddress: l.address, ownerName: l.owner, ownerVerified: !!l.owner_verified,
        ownerRole: l.owner_role, hasOwnershipDoc: !!l.ownership_doc, ownershipDoc: l.ownership_doc ? `/api/admin/listings/${l.id}/ownership-doc` : null,
      })),
    });
  });
  r.get("/listings/:id/ownership-doc", (req, res) => {
    const l = db.prepare("SELECT ownership_doc FROM listings WHERE id = ?").get(slugParam(req.params.id));
    if (!l?.ownership_doc) throw notFound("Document not found.");
    res.set({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" });
    res.sendFile(path.join(dirs.private, l.ownership_doc), (err) => { if (err && !res.headersSent) res.status(404).json({ error: { code: "not_found", message: "File missing." } }); });
  });
  const reviewListing = (req, decision) => {
    const id = slugParam(req.params.id);
    const l = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
    if (!l) throw notFound("Listing not found.");
    if (l.status !== "pending") throw conflict("This listing is not waiting for review.");
    const reason = decision === "reject" ? reasonOf(req) : null;
    tx(db, () => {
      if (decision === "approve") approveListing(db, id);
      else db.prepare("UPDATE listings SET status = 'rejected', status_reason = ?, updated_at = ? WHERE id = ?").run(reason, nowIso(), id);
      notify(db, l.landlord_id, { key: decision === "approve" ? "listing-approved" : "listing-rejected", type: "home", params: { title: l.title, reason }, target: { view: "dashboard" } });
      audit(db, req.user.id, { action: `${decision}_listing`, subject: l.title, targetType: "listing", targetId: id, reason });
    });
    return { id, status: decision === "approve" ? "active" : "rejected" };
  };
  r.post("/listings/:id/approve", (req, res) => res.json(reviewListing(req, "approve")));
  r.post("/listings/:id/reject", (req, res) => res.json(reviewListing(req, "reject")));

  // ---------- audit log ----------
  r.get("/audit", (req, res) => {
    const { limit, offset } = pageParams(req.query, { defaultSize: 50, maxSize: 200 });
    const rows = db.prepare("SELECT a.*, u.name AS admin FROM audit_log a JOIN users u ON u.id = a.admin_id ORDER BY a.id DESC LIMIT ? OFFSET ?").all(limit, offset);
    res.json({ items: rows.map((a) => ({ id: a.id, time: a.created_at, action: a.action, subject: a.subject, reason: a.reason, by: a.admin, targetType: a.target_type, targetId: a.target_id })) });
  });

  return r;
}
