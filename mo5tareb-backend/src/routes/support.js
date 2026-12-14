import { Router } from "express";
import { config } from "../config.js";
import { nowIso } from "../db/index.js";
import { supportLimit } from "../middleware/limits.js";
import { sendMail } from "../services/mailer.js";
import { validation } from "../utils/errors.js";
import { isEmail, str } from "../utils/validators.js";

export const SUPPORT_TOPICS = ["account", "listing", "roommate", "safety", "other"];

export function supportRouter(db) {
  const r = Router();
  // POST /api/support  { topic, name, email, message }   (works without logging in)
  r.post("/", supportLimit, async (req, res) => {
    const { topic, name, email, message } = req.body ?? {};
    const f = {};
    if (!SUPPORT_TOPICS.includes(topic)) f.topic = "required";
    if (!str(name)) f.name = "required"; else if (str(name).length > 100) f.name = "nameLong";
    if (!str(email)) f.email = "required"; else if (!isEmail(email)) f.email = "email";
    const m = str(message);
    if (!m) f.message = "required"; else if (m.length < config.limits.text.min) f.message = "short"; else if (m.length > config.limits.text.max) f.message = "long";
    if (Object.keys(f).length) throw validation(f);
    db.prepare("INSERT INTO support_messages (user_id, topic, name, email, message, created_at) VALUES (?,?,?,?,?,?)")
      .run(req.user?.id ?? null, topic, str(name), str(email), m, nowIso());
    // The message is already saved; an email problem must not make the student think it failed.
    sendMail({ to: config.supportEmail, replyTo: str(email), subject: `[Support · ${topic}] ${str(name)}`, text: `${m}\n\nFrom: ${str(name)} <${str(email)}>${req.user ? ` (user #${req.user.id})` : ""}` })
      .catch((e) => console.error("support mail failed", e.message));
    res.status(201).json({ ok: true });
  });
  return r;
}
