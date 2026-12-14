import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { translations } from "../i18n/translations";
import { api, getToken, setToken } from "../api";

const AppContext = createContext(null);

// Everything the whole site shares: language, current page, who is logged in.
export function AppProvider({ children }) {
  const [lang, setLang] = useState("ar"); // "ar" (RTL) or "en" (LTR)
  const [view, setView] = useState(() => (new URLSearchParams(window.location.search).has("reset") ? "forgot" : "landing")); // which page is showing
  const [user, setUser] = useState(null); // the logged-in user from the API (null = visitor)
  const [authReady, setAuthReady] = useState(!getToken()); // false while a saved login is being checked
  const [viewData, setViewData] = useState(null); // extra info passed to a page, e.g. go("publicProfile", { personId: "mariam" })
  const [dialog, setDialog] = useState(null); // pop-up window that is open: { type: "report", data }
  const [savedIds, setSavedIds] = useState([]); // ids of the homes the student saved with the heart (kept by the server)

  const loggedIn = !!user;
  const role = user?.role ?? "student"; // "student" | "landowner" | "admin"
  const verified = !!user?.verified;
  const profile = { name: user?.name ?? "", avatar: user?.avatar ?? "" };

  // On start: if a login token is saved, ask the server who it is.
  useEffect(() => {
    if (!getToken()) return;
    api("/me").then((r) => setUser(r.user)).catch(() => setToken(null)).finally(() => setAuthReady(true));
  }, []);

  // A student's saved homes come from the server.
  useEffect(() => {
    if (user?.role !== "student") { setSavedIds([]); return; }
    api("/me/saved").then((r) => setSavedIds(r.items.map((x) => x.id))).catch(() => {});
  }, [user?.id, user?.role]);

  // The server said the login is no longer valid (expired, banned, logged out on another device).
  useEffect(() => {
    const ended = () => { setToken(null); setUser(null); setView("login"); };
    window.addEventListener("mo5tareb:session-ended", ended);
    return () => window.removeEventListener("mo5tareb:session-ended", ended);
  }, []);

  // Keep the <html> tag in sync so RTL/LTR flips the whole layout.
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);

  const t = translations[lang];
  const locale = lang === "ar" ? "ar-EG" : "en-GB";

  // Number helpers: Arabic-Indic digits in Arabic, normal digits in English.
  const n = (v) => v.toLocaleString(lang === "ar" ? "ar-EG" : "en-US");
  const money = (v) => (lang === "ar" ? `${n(v)} ج.م` : `EGP ${n(v)}`);
  const moneyRange = (a, b) => (lang === "ar" ? `${n(a)}–${n(b)} ج.م` : `EGP ${n(a)}–${n(b)}`); // "EGP 2,000–5,000"
  const year = (v) => v.toLocaleString(lang === "ar" ? "ar-EG" : "en-US", { useGrouping: false }); // 2024 -> "2024" / "٢٠٢٤" (no thousands separator)

  // Date helpers
  const fmtDate = (d) => d.toLocaleDateString(locale, { day: "2-digit", month: "short", year: "numeric" });
  const fmtDateTime = (d) => d.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });

  const displayName = profile.name || t.dashboard.sampleName;
  const refreshUser = useCallback(() => api("/me").then((r) => { setUser(r.user); return r.user; }), []);

  const go = (next, data = null) => {
    setDialog(null); // moving to another page closes any open pop-up
    setViewData(data);
    setView(next);
    window.scrollTo({ top: 0 });
  };
  // Go to a page, then scroll to the part of it that has this id (for example go to Support, then its FAQ).
  const goSection = (next, id) => {
    go(next);
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };
  const toggleLang = () => setLang((l) => (l === "ar" ? "en" : "ar"));
  // login(result) takes the { token, user } the server sends after a successful login.
  const login = ({ token, user: u }) => {
    setToken(token);
    setUser(u);
  };
  const logout = () => {
    setToken(null);
    setUser(null);
    setSavedIds([]);
    go("landing");
  };
  // Any page can open a pop-up with openDialog("report", { ...info }).
  const openDialog = (type, data = {}) => setDialog({ type, data });
  const closeDialog = () => setDialog(null);
  const updateProfile = (patch) => setUser((u) => (u ? { ...u, ...patch } : u));
  // The heart button. Visitors are sent to the login page; landowners cannot save homes.
  const toggleSaved = (id) => {
    if (!loggedIn) return go("login");
    if (role !== "student") return;
    const on = savedIds.includes(id);
    setSavedIds((list) => (on ? list.filter((x) => x !== id) : [...list, id])); // show it at once, then tell the server
    api(`/me/saved/${encodeURIComponent(id)}`, { method: on ? "DELETE" : "PUT" }).catch(() =>
      setSavedIds((list) => (on ? [...list, id] : list.filter((x) => x !== id)))); // it failed: put the heart back
  };

  const value = { lang, t, n, money, moneyRange, year, fmtDate, fmtDateTime, view, viewData, go, goSection, toggleLang, loggedIn, login, logout, user, authReady, refreshUser, role, profile, displayName, updateProfile, dialog, openDialog, closeDialog, savedIds, toggleSaved, verified };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export const useApp = () => useContext(AppContext);
