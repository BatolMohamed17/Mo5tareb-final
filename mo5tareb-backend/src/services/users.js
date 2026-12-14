import { json } from "../db/index.js";
import { localized } from "./common.js";
import { photoUrl } from "./listings.js";

export function docsStatus(db, userId) {
  const out = {};
  for (const kind of ["id", "student"]) {
    const d = db.prepare("SELECT id, status, reason, created_at FROM documents WHERE user_id = ? AND kind = ? ORDER BY id DESC LIMIT 1").get(userId, kind);
    out[kind] = d ? { id: d.id, status: d.status, date: d.created_at, reason: d.status === "rejected" ? d.reason : null } : null;
  }
  return out;
}

// The logged-in user's own profile (includes email and phone: only ever sent to that user).
export function privateUser(db, u, lang = "ar") {
  const tr = localized(u, ["name", "bio", "field", "city"], lang);
  return {
    id: u.id, role: u.role, name: tr.name, email: u.email, phone: u.phone, verified: !!u.verified,
    university: u.university, avatar: u.avatar ? photoUrl(u.avatar) : "", bio: tr.bio,
    year: u.year, age: u.age, field: tr.field, city: tr.city, group: u.grp, budget: u.budget, options: json(u.options, []),
    docs: docsStatus(db, u.id), createdAt: u.created_at,
  };
}

// What other people may see of a student (Roommates page, public profile). Never email, phone, address or documents.
export function publicStudent(u, lang = "ar") {
  const tr = localized(u, ["name", "bio", "field", "city"], lang);
  return {
    id: u.id, name: tr.name, age: u.age, university: u.university, year: u.year, group: u.grp, budget: u.budget,
    options: json(u.options, []), img: u.avatar ? photoUrl(u.avatar) : "",
    since: u.created_at, field: tr.field, city: tr.city, bio: tr.bio, verified: !!u.verified,
  };
}
