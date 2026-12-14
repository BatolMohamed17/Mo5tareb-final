// Signed access tokens: standard JWT layout, HS256 (HMAC-SHA256) only. No other algorithm is ever accepted.
import { createHmac, timingSafeEqual, randomBytes, createHash } from "node:crypto";
import { config } from "../config.js";

const b64 = (buf) => Buffer.from(buf).toString("base64url");
const HEADER = b64(JSON.stringify({ alg: "HS256", typ: "JWT" }));
const sign = (data) => createHmac("sha256", config.jwtSecret).update(data).digest();

export function signToken(payload, ttlSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const body = b64(JSON.stringify({ ...payload, iat: now, exp: now + ttlSeconds }));
  return `${HEADER}.${body}.${b64(sign(`${HEADER}.${body}`))}`;
}

// Returns the payload, or null when the token is malformed, tampered with or expired.
export function verifyToken(token) {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== HEADER) return null;
  const given = Buffer.from(parts[2], "base64url");
  const expected = sign(`${parts[0]}.${parts[1]}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (typeof payload.exp !== "number" || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

// One-time tokens (password reset). Only the hash is stored in the database.
export const newOpaqueToken = () => randomBytes(32).toString("base64url");
export const hashOpaqueToken = (t) => createHash("sha256").update(t).digest("hex");
