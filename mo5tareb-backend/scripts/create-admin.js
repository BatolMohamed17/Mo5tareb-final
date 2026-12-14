// Makes the admin account. If that admin already exists, it sets the new password and removes the 15-minute lock.
import { openDb, nowIso } from "../src/db/index.js";
import { hashPassword } from "../src/utils/password.js";
import { isEmail, isStrongPassword, normalizePhone } from "../src/utils/validators.js";
import { config } from "../src/config.js";

const email = (process.argv[2] || config.admin.email).trim().toLowerCase();
const password = process.argv[3] || config.admin.password;
const name = process.argv[4] || "Administrator";
if (!isEmail(email) || !isStrongPassword(password)) {
  console.error("Usage: npm run create-admin -- admin@example.com 'StrongPass123' 'Admin Name'\n(or set ADMIN_EMAIL / ADMIN_PASSWORD in .env). The password needs 8+ characters with a letter and a number.");
  process.exit(1);
}
const db = openDb();
const existing = db.prepare("SELECT id, role FROM users WHERE email = ?").get(email);
if (existing && existing.role !== "admin") {
  console.error("That email belongs to a normal account. Use a different email for the admin.");
  process.exit(1);
}
const hash = await hashPassword(password);
if (existing) {
  // token_version + 1 logs out any old session of this admin
  db.prepare("UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = NULL, token_version = token_version + 1 WHERE id = ?")
    .run(hash, existing.id);
  console.log(`Admin password changed: ${email}`);
} else {
  db.prepare("INSERT INTO users (role, name, email, phone, password_hash, verified, created_at) VALUES ('admin', ?, ?, ?, ?, 1, ?)")
    .run(name, email, normalizePhone(`01000${String(Date.now()).slice(-6)}`), hash, nowIso());
  console.log(`Admin created: ${email}`);
}
