import { nowIso } from "../db/index.js";
import { notify, notifyAdmins } from "./common.js";

// SRS FR-16: when 3 different people report the same listing within 30 days, the listing is suspended at once.
// The admin still has the last word: the report stays "open" in the admin list, and the admin can suspend for good, ban, or dismiss.
export const AUTO_SUSPEND_REPORTERS = 3;
export const AUTO_SUSPEND_DAYS = 30;
export const AUTO_REASON = "Automatically suspended: reported by 3 different people within 30 days.";

// Call this right after a new report was saved. Returns true when it suspended the listing.
export function autoSuspendIfNeeded(db, listing) {
  const since = new Date(Date.now() - AUTO_SUSPEND_DAYS * 86400000).toISOString();
  // Count different people (a person can only report a listing once anyway).
  const { c } = db.prepare("SELECT COUNT(DISTINCT reporter_id) c FROM reports WHERE listing_id = ? AND created_at > ?").get(listing.id, since);
  if (c < AUTO_SUSPEND_REPORTERS) return false;

  // Only an active listing can be suspended.
  const row = db.prepare("SELECT status FROM listings WHERE id = ?").get(listing.id);
  if (row?.status !== "active") return false;

  db.prepare("UPDATE listings SET status = 'suspended', status_reason = ?, updated_at = ? WHERE id = ?").run(AUTO_REASON, nowIso(), listing.id);
  // The landowner is told why, and the admins are told to take a look.
  notify(db, listing.landlord_id, { key: "listing-auto-suspended", type: "alert", params: { title: listing.title }, target: { view: "dashboard" } });
  notifyAdmins(db, { key: "admin-listing-auto-suspended", type: "report", params: { title: listing.title }, target: { view: "admin", section: "reports" } });
  return true;
}
