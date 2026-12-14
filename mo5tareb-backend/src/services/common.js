import { json, nowIso } from "../db/index.js";

export const REQUIRED_DOCS = { student: ["id", "student"], landowner: ["id"] };

// Which language the text should come back in: ?lang=ar|en first, then the Accept-Language header, then Arabic.
export function pickLang(req) {
  const q = String(req.query?.lang || "").slice(0, 2).toLowerCase();
  if (q === "ar" || q === "en") return q;
  const h = String(req.headers?.["accept-language"] || "").slice(0, 2).toLowerCase();
  return h === "en" ? "en" : "ar";
}

// Base columns hold the original text; row.i18n can hold translations: {"en": {"title": "..."}}.
export function localized(row, fields, lang) {
  const tr = json(row.i18n, {})[lang] || {};
  const out = {};
  for (const f of fields) out[f] = tr[f] ?? row[f] ?? "";
  return out;
}

// Adds a notification for one user. The front end writes the words (t.notifications.items[key]); we only send key + params.
export function notify(db, userId, { key, type, params = {}, target }) {
  db.prepare("INSERT INTO notifications (user_id, key, type, params, target, created_at) VALUES (?,?,?,?,?,?)")
    .run(userId, key, type, JSON.stringify(params), JSON.stringify(target), nowIso());
}
export function notifyAdmins(db, payload) {
  for (const a of db.prepare("SELECT id FROM users WHERE role = 'admin' AND status = 'active'").all()) notify(db, a.id, payload);
}

export function audit(db, adminId, { action, subject, targetType, targetId, reason = null }) {
  db.prepare("INSERT INTO audit_log (admin_id, action, subject, target_type, target_id, reason, created_at) VALUES (?,?,?,?,?,?,?)")
    .run(adminId, action, subject, targetType, String(targetId), reason, nowIso());
}

// A user is "verified" when the newest document of every required kind is approved.
export function refreshVerified(db, userId) {
  const user = db.prepare("SELECT id, role FROM users WHERE id = ?").get(userId);
  if (!user) return false;
  const need = REQUIRED_DOCS[user.role] || [];
  const ok = need.length > 0 && need.every((kind) => {
    const d = db.prepare("SELECT status FROM documents WHERE user_id = ? AND kind = ? ORDER BY id DESC LIMIT 1").get(userId, kind);
    return d?.status === "approved";
  });
  db.prepare("UPDATE users SET verified = ? WHERE id = ?").run(ok ? 1 : 0, userId);
  return ok;
}

export const cairoToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" }); // "2026-10-17"
export const addDays = (date, days) => new Date(new Date(date).getTime() + days * 86400000).toISOString();
export const minutesAgo = (iso) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
