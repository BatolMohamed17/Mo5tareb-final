import { Router } from "express";
import { nowIso, tx } from "../db/index.js";
import { requireVerifiedStudent } from "../middleware/auth.js";
import { writeLimit } from "../middleware/limits.js";
import { notify, notifyAdmins, pickLang } from "../services/common.js";
import { landlordCard, serializeListing } from "../services/listings.js";
import { publicStudent } from "../services/users.js";
import { conflict, forbidden, notFound, validation } from "../utils/errors.js";
import { intParam, pageParams } from "../utils/http.js";

export function peopleRouter(db) {
  const r = Router();

  // ---------- Roommates page (verified students only: other students' details stay private) ----------
  // GET /api/students?uni=&budget=&group=women|men&options=0,3&page=&pageSize=
  r.get("/students", requireVerifiedStudent, (req, res) => {
    const where = ["role = 'student'", "status = 'active'", "verified = 1", "id != @me"];
    const p = { me: req.user.id };
    const uni = req.query.uni === undefined || req.query.uni === "" ? NaN : Number(req.query.uni);
    if (Number.isInteger(uni)) { where.push("university = @uni"); p.uni = uni; }
    const budget = Number(req.query.budget);
    if (req.query.budget && Number.isFinite(budget)) { where.push("budget <= @budget"); p.budget = budget; } // "up to"
    if (["women", "men"].includes(req.query.group)) { where.push("grp = @grp"); p.grp = req.query.group; }
    String(req.query.options || "").split(",").filter((x) => x.trim() !== "").map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 7)
      .forEach((o, i) => { where.push(`EXISTS (SELECT 1 FROM json_each(users.options) WHERE value = @o${i})`); p[`o${i}`] = o; }); // must match ALL
    const { limit, offset, page, pageSize } = pageParams(req.query, { defaultSize: 12, maxSize: 50 });
    const total = db.prepare(`SELECT COUNT(*) c FROM users WHERE ${where.join(" AND ")}`).get(p).c;
    const rows = db.prepare(`SELECT * FROM users WHERE ${where.join(" AND ")} ORDER BY id LIMIT @limit OFFSET @offset`).all({ ...p, limit, offset });
    res.json({ total, page, pageSize, items: rows.map((u) => publicStudent(u, pickLang(req))) });
  });

  r.get("/students/:id", requireVerifiedStudent, (req, res) => {
    const u = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'student' AND status = 'active' AND verified = 1").get(intParam(req.params.id));
    if (!u) throw notFound("Student not found.");
    const student = publicStudent(u, pickLang(req));
    // Is there a request between you two? "direction" is "sent" (you asked them) or "received" (they asked you).
    const q = db.prepare("SELECT * FROM roommate_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)").get(req.user.id, u.id, u.id, req.user.id);
    const request = q ? { id: q.id, status: q.status, direction: q.from_id === req.user.id ? "sent" : "received" } : null;
    // The phone number is shared ONLY after the request was accepted, and only between these two students.
    if (request?.status === "accepted") student.phone = u.phone;
    res.json({ student, request });
  });

  // POST /api/students/:id/requests  -> "Connect" button
  r.post("/students/:id/requests", requireVerifiedStudent, writeLimit, (req, res) => {
    const to = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'student' AND status = 'active' AND verified = 1").get(intParam(req.params.id));
    if (!to) throw notFound("Student not found.");
    if (to.id === req.user.id) throw forbidden("You cannot connect with yourself.");
    if (db.prepare("SELECT 1 FROM roommate_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)").get(req.user.id, to.id, to.id, req.user.id)) throw conflict("A request already exists between you.");
    tx(db, () => {
      db.prepare("INSERT INTO roommate_requests (from_id, to_id, created_at) VALUES (?,?,?)").run(req.user.id, to.id, nowIso());
      notify(db, to.id, { key: "roommate-request", type: "request", params: { name: req.user.name }, target: { view: "publicProfile", data: { personId: req.user.id } } });
    });
    res.status(201).json({ ok: true });
  });

  // PATCH /api/roommate-requests/:id  { status: "accepted" | "declined" }   (only the person who received it)
  r.patch("/roommate-requests/:id", requireVerifiedStudent, (req, res) => {
    const q = db.prepare("SELECT * FROM roommate_requests WHERE id = ?").get(intParam(req.params.id));
    if (!q || q.to_id !== req.user.id) throw notFound("Request not found.");
    if (q.status !== "pending") throw conflict("This request was already answered.");
    const status = req.body?.status;
    if (!["accepted", "declined"].includes(status)) throw validation({ status: "required" });
    db.prepare("UPDATE roommate_requests SET status = ? WHERE id = ?").run(status, q.id);
    notify(db, q.from_id, { key: `roommate-${status}`, type: "request", params: { name: req.user.name }, target: { view: "publicProfile", data: { personId: req.user.id } } });
    res.json({ id: q.id, status });
  });

  // ---------- landlord public profile ----------
  r.get("/landlords/:id", (req, res) => {
    const u = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'landowner' AND status = 'active'").get(intParam(req.params.id));
    if (!u) throw notFound("Landlord not found.");
    const lang = pickLang(req);
    const rows = db.prepare("SELECT * FROM listings WHERE landlord_id = ? AND status = 'active' AND (expires_at IS NULL OR expires_at > ?) ORDER BY added_at DESC").all(u.id, nowIso());
    res.json({ landlord: landlordCard(db, u.id, lang), listings: rows.map((l) => serializeListing(db, l, { lang, viewerId: req.user?.id ?? null, withLandlord: false })) });
  });

  return r;
}
