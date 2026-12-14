import { Router } from "express";
import { config } from "../config.js";
import { nowIso, tx } from "../db/index.js";
import { issueToken, requireAuth } from "../middleware/auth.js";
import { loginLimit, registerLimit, resetLimit } from "../middleware/limits.js";
import { one, upload } from "../middleware/upload.js";
import { notifyAdmins, pickLang } from "../services/common.js";
import { sendMail } from "../services/mailer.js";
import { startPrecheck } from "../services/documents.js";
import { privateUser } from "../services/users.js";
import { conflict, forbidden, HttpError, unauthorized, validation } from "../utils/errors.js";
import { acceptUpload, DOC_MIMES, dirs, remove } from "../utils/files.js";
import { hashOpaqueToken, newOpaqueToken } from "../utils/token.js";
import { hashPassword, verifyPassword } from "../utils/password.js";
import { isEmail, isPhone, isStrongPassword, normalizePhone, str } from "../utils/validators.js";
import { truthy } from "../utils/http.js";
import path from "node:path";

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const DUMMY_HASH = await hashPassword("not-a-real-password-1"); // so unknown emails cost the same time as wrong passwords

export function authRouter(db) {
  const r = Router();

  // POST /api/auth/register   multipart/form-data
  //   role (student | landowner), name, phone, email, university (students), password, confirm, agree
  //   files: id (national id / passport), student (university card, students only)
  r.post("/register", registerLimit, ...upload([{ name: "id", maxCount: 1 }, { name: "student", maxCount: 1 }]), async (req, res) => {
    const b = req.body ?? {};
    const role = b.role === "student" ? "student" : b.role === "landowner" || b.role === "owner" ? "landowner" : null;
    const f = {};
    if (!role) f.role = "required";
    if (!str(b.name)) f.name = "required"; else if (str(b.name).length > 100) f.name = "nameLong";
    if (!isPhone(b.phone ?? "")) f.phone = "phone";
    if (!isEmail(b.email ?? "")) f.email = "email";
    const uni = Number(b.university);
    if (role === "student" && (str(b.university) === "" || !Number.isInteger(uni) || uni < 0 || uni >= config.universities)) f.university = "required";
    if (!isStrongPassword(b.password)) f.password = "passRule";
    if (!b.confirm || b.confirm !== b.password) f.confirm = "match";
    if (!one(req, "id")) f.id = "doc";
    if (role === "student" && !one(req, "student")) f.student = "doc";
    if (!truthy(b.agree)) f.agree = "agree";
    if (Object.keys(f).length) throw validation(f);

    const email = str(b.email).toLowerCase();
    const phone = normalizePhone(b.phone);
    if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) throw conflict("This email already has an account.", { email: "taken" });
    if (db.prepare("SELECT 1 FROM users WHERE phone = ?").get(phone)) throw conflict("This phone number already has an account.", { phone: "taken" });

    // Check the real file types before anything is saved.
    const saved = [];
    try {
      const docs = [];
      for (const kind of role === "student" ? ["id", "student"] : ["id"]) {
        try { docs.push({ kind, ...acceptUpload(one(req, kind), DOC_MIMES, dirs.private) }); }
        catch (code) { if (typeof code === "string") throw validation({ [kind]: code === "size" ? "fileSize" : "fileType" }); throw code; }
        saved.push(docs.at(-1).name);
      }
      const passwordHash = await hashPassword(b.password);
      const now = nowIso();
      const user = tx(db, () => {
        const id = Number(db.prepare(`INSERT INTO users (role, name, email, phone, password_hash, university, created_at) VALUES (?,?,?,?,?,?,?)`)
          .run(role, str(b.name), email, phone, passwordHash, role === "student" ? uni : null, now).lastInsertRowid);
        for (const d of docs) d.id = Number(db.prepare("INSERT INTO documents (user_id, kind, file, mime, size, created_at) VALUES (?,?,?,?,?,?)").run(id, d.kind, d.name, d.mime, d.size, now).lastInsertRowid);
        notifyAdmins(db, { key: "admin-new-verification", type: "verify", params: { name: str(b.name), role }, target: { view: "admin", section: "queue" } });
        return db.prepare("SELECT * FROM users WHERE id = ?").get(id);
      });
      res.status(201).json({ user: privateUser(db, user, pickLang(req)) });
      startPrecheck(db, docs.map((d) => d.id)); // the AI opinion is added in the background
    } catch (e) {
      saved.forEach((n) => remove(path.join(dirs.private, n)));
      throw e;
    }
  });

  // POST /api/auth/login   { email, password, remember }  ->  { token, user }
  r.post("/login", loginLimit, async (req, res) => {
    const { email, password, remember } = req.body ?? {};
    if (!isEmail(email ?? "")) throw validation({ email: "email" });
    if (!password || typeof password !== "string") throw validation({ password: "required" });
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(str(email).toLowerCase());
    // After 5 wrong passwords in a row the account is locked for 15 minutes (SRS).
    if (user?.locked_until && user.locked_until > nowIso()) throw new HttpError(429, "account_locked", "Too many wrong passwords. Try again in 15 minutes.");
    const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok) {
      if (user) {
        const fails = user.failed_logins + 1;
        if (fails >= MAX_FAILED_LOGINS) db.prepare("UPDATE users SET failed_logins = 0, locked_until = ? WHERE id = ?").run(new Date(Date.now() + LOCK_MINUTES * 60000).toISOString(), user.id);
        else db.prepare("UPDATE users SET failed_logins = ? WHERE id = ?").run(fails, user.id);
      }
      throw unauthorized("Email or password is not correct.");
    }
    if (user.status === "banned") throw forbidden("This account has been suspended.", "banned");
    if (user.failed_logins || user.locked_until) db.prepare("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?").run(user.id); // a good login clears the counter
    res.json({ token: issueToken(user, truthy(remember)), user: privateUser(db, user, pickLang(req)) });
  });

  // Logs the user out on every device (old tokens stop working at once).
  r.post("/logout-all", requireAuth, (req, res) => {
    db.prepare("UPDATE users SET token_version = token_version + 1 WHERE id = ?").run(req.user.id);
    res.status(204).end();
  });

  r.post("/change-password", requireAuth, loginLimit, async (req, res) => {
    const { current, password } = req.body ?? {};
    if (!(await verifyPassword(String(current ?? ""), req.user.password_hash))) throw validation({ current: "wrongPassword" });
    if (!isStrongPassword(password)) throw validation({ password: "passRule" });
    db.prepare("UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?").run(await hashPassword(password), req.user.id);
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
    res.json({ token: issueToken(user), user: privateUser(db, user, pickLang(req)) }); // the new token replaces the old one
  });

  // POST /api/auth/forgot-password { email }. Always answers 202 so nobody can learn which emails have accounts.
  r.post("/forgot-password", resetLimit, async (req, res) => {
    const email = str(req.body?.email).toLowerCase();
    if (!isEmail(email)) throw validation({ email: "email" });
    const user = db.prepare("SELECT id, email, status FROM users WHERE email = ?").get(email);
    if (user && user.status === "active") {
      const token = newOpaqueToken();
      db.prepare("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?,?,?)")
        .run(hashOpaqueToken(token), user.id, new Date(Date.now() + 1800_000).toISOString());
      await sendMail({
        to: user.email, subject: "Reset your Mo5tareb password",
        text: `Open this link within 30 minutes to choose a new password:\n${config.appUrl}/?reset=${token}\n\nIf you did not ask for this, ignore this email.`,
      }).catch((e) => console.error("mail failed", e.message));
    }
    res.status(202).json({ ok: true });
  });

  // POST /api/auth/reset-password { token, password }
  r.post("/reset-password", resetLimit, async (req, res) => {
    const { token, password } = req.body ?? {};
    if (!isStrongPassword(password)) throw validation({ password: "passRule" });
    const row = typeof token === "string" ? db.prepare("SELECT * FROM password_resets WHERE token_hash = ?").get(hashOpaqueToken(token)) : null;
    if (!row || row.used || row.expires_at < nowIso()) throw new HttpError(400, "invalid_token", "This reset link is invalid or has expired.");
    const hash = await hashPassword(password);
    tx(db, () => {
      db.prepare("UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?").run(hash, row.user_id);
      db.prepare("UPDATE password_resets SET used = 1 WHERE token_hash = ?").run(row.token_hash);
    });
    res.json({ ok: true });
  });

  return r;
}
