// The notifications of the logged-in user, ready for the bell to show. They come from the server:
//   GET /api/notifications · PATCH /api/notifications/read · DELETE /api/notifications
// The server sends a key + params; the words are in t.notifications.items[key] (both languages).
import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { useApp } from "../context/AppContext";
import { fill } from "../utils/format";

export function useNotifications() {
  const { t, go, goSection, loggedIn } = useApp();
  const [raw, setRaw] = useState([]);

  const load = useCallback(() => api("/notifications").then((r) => setRaw(r.items)).catch(() => {}), []);
  useEffect(() => {
    if (!loggedIn) return undefined;
    load();
    const timer = setInterval(load, 60_000); // look for new ones every minute
    return () => clearInterval(timer);
  }, [loggedIn, load]);

  const items = raw.map((x) => {
    const words = t.notifications.items[x.key];
    const params = { ...x.params, kind: t.notifications.kinds[x.params.kind] ?? x.params.kind ?? "", reason: x.params.reason ?? "" };
    return { ...x, title: words ? fill(words.title, params) : x.key, text: words ? fill(words.text, params) : "" };
  });
  const unread = items.filter((x) => !x.read).length;

  const markRead = (ids) => {
    if (ids.length === 0) return;
    setRaw((list) => list.map((x) => (ids.includes(x.id) ? { ...x, read: true } : x)));
    api("/notifications/read", { method: "PATCH", body: { ids } }).catch(() => {});
  };
  const markAllRead = () => {
    setRaw((list) => list.map((x) => ({ ...x, read: true })));
    api("/notifications/read", { method: "PATCH", body: { all: true } }).catch(() => {});
  };
  const clearAll = () => {
    setRaw([]);
    api("/notifications", { method: "DELETE" }).catch(() => {});
  };

  // Click on one notification: mark it read, then go where it points.
  const open = (item) => {
    markRead([item.id]);
    const { view, data, section } = item.target ?? {};
    if (!view) return;
    if (section) goSection(view, section);
    else go(view, data ?? null);
  };

  return { items, unread, markAllRead, clearAll, open };
}
