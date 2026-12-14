// The only place that talks to the Node.js backend (mo5tareb-backend).
// Dev: vite.config.js forwards /api and /uploads to http://localhost:4000. Production: set VITE_API_URL to the API address.
const BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
const TOKEN_KEY = "mo5tareb_token";

export const getToken = () => {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
};
export const setToken = (token) => {
  try { token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY); } catch { /* private mode: the login just will not survive a refresh */ }
};

// Every failed call throws one of these. `fields` = { fieldName: "code" } (required, email, phone, contact, ...), see translateFields().
export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.fields = fields ?? {};
  }
}

// api("/listings", { query: { uni: 0 } })   api("/auth/login", { method: "POST", body: {...} })   api("/auth/register", { method: "POST", form: FormData })
export async function api(path, { method = "GET", query, body, form, lang } = {}) {
  const url = new URL(`${BASE}/api${path}`, window.location.origin);
  for (const [k, v] of Object.entries({ ...query, ...(lang ? { lang } : {}) })) {
    if (v === undefined || v === null || v === "" || v === false) continue;
    url.searchParams.set(k, Array.isArray(v) ? v.join(",") : v === true ? "1" : String(v));
  }
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form; // the browser sets the multipart header itself
  else if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }

  let res;
  try {
    res = await fetch(url, { method, headers, body: payload });
  } catch {
    throw new ApiError(0, "network", "The server could not be reached.");
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = data?.error ?? {};
    // The saved login stopped working (expired, banned, logged out elsewhere): the app returns to the visitor state.
    if (res.status === 401 && token) window.dispatchEvent(new Event("mo5tareb:session-ended"));
    throw new ApiError(res.status, e.code ?? "error", e.message, e.fields);
  }
  return data;
}

// Turns the server's field codes into the translated messages the forms already show (t.errors.*).
// extra = messages that belong to one page (e.g. t.addListing.errors).
export function translateFields(fields, t, extra = {}) {
  const shared = t.errors ?? {};
  const out = {};
  for (const [field, code] of Object.entries(fields ?? {})) {
    out[field] = extra[code] ?? shared[code] ?? (code === "taken" ? shared.taken : undefined) ?? shared.required ?? code;
  }
  return out;
}

// One readable sentence for any failed call (network down, banned, wrong role ...), already translated.
export function errorMessage(e, t) {
  if (!(e instanceof ApiError)) return t.errors.generic;
  if (e.code === "network") return t.errors.network;
  if (e.code === "banned") return t.errors.banned;
  if (e.code === "not_verified") return t.errors.notVerified;
  if (e.code === "account_locked") return t.errors.accountLocked; // 429: 5 wrong passwords = 15 minutes
  if (e.status === 429) return t.errors.tooMany;
  if (e.status === 404) return t.errors.notFound;
  return t.errors.generic;
}

// Downloads a private file (an uploaded document) with the login token and returns { url, mime } for <img>, <iframe> or a new tab.
// Plain <img src> cannot send the token, so the file is fetched here and shown from a temporary browser address.
export async function apiFile(path) {
  const token = getToken();
  let res;
  try {
    res = await fetch(`${BASE}/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch {
    throw new ApiError(0, "network", "The server could not be reached.");
  }
  if (!res.ok) throw new ApiError(res.status, "error", "Could not load the file.");
  const blob = await res.blob();
  return { url: URL.createObjectURL(blob), mime: blob.type };
}
