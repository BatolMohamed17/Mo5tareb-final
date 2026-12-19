import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = process.env;
const isProd = env.NODE_ENV === "production";
const port = Number(env.PORT || 4000);
// Render supplies its public HTTPS URL; local and split-service setups still work.
const renderUrl = (env.RENDER_EXTERNAL_URL || "").replace(/\/$/, "");
const frontendDist = env.SERVE_FRONTEND === "yes" ? path.resolve(root, "../Mo5tareb-main/dist") : null;

if (isProd && (!env.JWT_SECRET || env.JWT_SECRET.length < 32)) {
  throw new Error("JWT_SECRET must be set to at least 32 characters in production.");
}

export const config = {
  isProd,
  port,
  root,
  frontendDist,
  jwtSecret: env.JWT_SECRET || "dev-only-secret-do-not-use-in-production",
  corsOrigins: (env.CORS_ORIGINS || renderUrl || "http://localhost:5173").split(",").map((s) => s.trim()).filter(Boolean),
  dbPath: env.DB_PATH || path.join(root, "data", "mo5tareb.db"),
  uploadDir: env.UPLOAD_DIR || path.join(root, "uploads"),
  publicUrl: (env.PUBLIC_URL || renderUrl || `http://localhost:${port}`).replace(/\/$/, ""),
  appUrl: (env.APP_URL || renderUrl || "http://localhost:5173").replace(/\/$/, ""),
  smtpUrl: env.SMTP_URL || "",
  mailFrom: env.MAIL_FROM || "Mo5tareb <no-reply@mo5tareb.com>",
  supportEmail: env.SUPPORT_EMAIL || "support@mo5tareb.com",
  admin: { email: env.ADMIN_EMAIL || "", password: env.ADMIN_PASSWORD || "" },

  // These numbers mirror the front end (data/listing.js, data/limits.js, data/listings.js, data/dashboard.js, utils/files.js).
  // The front end checks them as a courtesy; the server enforces them.
  limits: {
    text: { min: 20, max: 1000 }, // reports, support messages
    bioMax: 500,
    maxFileSize: 10 * 1024 * 1024,
    budget: { min: 1000, max: 8000 },
    listing: {
      titleMin: 10, titleMax: 80, descMin: 30, descMax: 1000, notesMax: 300,
      areaMax: 1000, walkMax: 120, residentsMax: 20, rentMax: 100000, photosMin: 3, photosMax: 10,
    },
  },
  // AI document pre-check. It only gives an opinion; it can never approve a document.
  // AI_PROVIDER=off (default) or gemini. The key stays in .env and is never sent to the browser.
  ai: {
    provider: (env.AI_PROVIDER || "off").toLowerCase(),
    geminiKey: env.GEMINI_API_KEY || "",
    geminiModel: env.GEMINI_MODEL || "gemini-2.5-flash", // check the current model name in Google AI Studio
    maxRejections: 2, // the AI may ask for a new upload 2 times; after that an admin sees it as suspicious
    timeoutMs: 25000,
  },
  listingExpiryDays: 60,
  universities: 7, // positions 0..6 in the front end's t.register.universities (5 = Capital University, the default)
};
