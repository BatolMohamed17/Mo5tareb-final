import { Router } from "express";
import { json } from "../db/index.js";
import { requireAuth } from "../middleware/auth.js";
import { minutesAgo } from "../services/common.js";

// The front end writes the words (t.notifications.items[key]); the server sends key, type, params and where a click goes.
export function notificationsRouter(db) {
  const r = Router();
  r.use(requireAuth);

  // GET /api/notifications
  r.get("/", (req, res) => {
    const rows = db.prepare("SELECT * FROM notifications WHERE user_id = ? AND cleared = 0 ORDER BY created_at DESC, id DESC LIMIT 100").all(req.user.id);
    const items = rows.map((n) => ({
      id: n.id, key: n.key, type: n.type, params: json(n.params, {}), target: json(n.target, {}),
      read: !!n.read, createdAt: n.created_at, minutesAgo: minutesAgo(n.created_at),
    }));
    res.json({ items, unread: items.filter((i) => !i.read).length });
  });

  // PATCH /api/notifications/read  { ids: [1,2] }  or  { all: true }
  r.patch("/read", (req, res) => {
    if (req.body?.all === true) db.prepare("UPDATE notifications SET read = 1 WHERE user_id = ?").run(req.user.id);
    else if (Array.isArray(req.body?.ids)) {
      const upd = db.prepare("UPDATE notifications SET read = 1 WHERE user_id = ? AND id = ?");
      for (const id of req.body.ids.slice(0, 200)) if (Number.isInteger(id)) upd.run(req.user.id, id);
    }
    res.status(204).end();
  });

  // DELETE /api/notifications  -> "Clear all"
  r.delete("/", (req, res) => {
    db.prepare("UPDATE notifications SET cleared = 1 WHERE user_id = ?").run(req.user.id);
    res.status(204).end();
  });
  return r;
}
