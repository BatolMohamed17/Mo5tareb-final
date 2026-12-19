import fs from "node:fs";
import path from "node:path";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { config } from "./config.js";
import { errorHandler, notFoundHandler } from "./middleware/errors.js";
import { loadUser } from "./middleware/auth.js";
import { globalLimit } from "./middleware/limits.js";
import { dirs, ensureDirs } from "./utils/files.js";
import { adminRouter } from "./routes/admin.js";
import { authRouter } from "./routes/auth.js";
import { listingsRouter } from "./routes/listings.js";
import { meRouter } from "./routes/me.js";
import { notificationsRouter } from "./routes/notifications.js";
import { peopleRouter } from "./routes/people.js";
import { supportRouter } from "./routes/support.js";

export function createApp(db) {
  ensureDirs();
  const app = express();
  app.disable("x-powered-by");
  if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY); // set when behind nginx / a load balancer

  // The photos are shown by the front end on another origin, so they must be allowed to load cross-origin.
  const browserCsp = config.frontendDist ? {
    directives: {
      "img-src": ["'self'", "data:", "blob:", "https://tile.openstreetmap.org"],
      "font-src": ["'self'", "data:", "https://fonts.gstatic.com"],
      "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      "frame-src": ["'self'", "blob:", "https://maps.google.com", "https://www.google.com"],
      "connect-src": ["'self'"],
    },
  } : undefined;
  app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    ...(browserCsp ? { contentSecurityPolicy: browserCsp } : {}),
  }));
  // Only the Vite build is public. API routes, private documents, .env and source
  // code are never served by this static middleware.
  if (config.frontendDist) {
    if (!fs.existsSync(path.join(config.frontendDist, "index.html"))) {
      throw new Error("Frontend build not found. Run npm run build from the repository root.");
    }
    const frontend = express.static(config.frontendDist, { dotfiles: "ignore" });
    app.use((req, res, next) => {
      if (/^\/(api|uploads)(\/|$)/i.test(req.path)) return next();
      if (req.path === "/" || req.path === "/index.html") res.setHeader("Cache-Control", "no-cache");
      return frontend(req, res, next);
    });
  }
  app.use(cors({
    origin(origin, cb) { cb(null, !origin || config.corsOrigins.includes(origin)); }, // no Origin header = curl / server-to-server
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"], allowedHeaders: ["Content-Type", "Authorization", "Accept-Language"], maxAge: 600,
  }));
  app.use(globalLimit);
  app.use(express.json({ limit: "100kb" }));

  // Public listing photos only. Documents live in uploads/private and are never served from here.
  app.use("/uploads/photos", express.static(dirs.photos, { index: false, dotfiles: "ignore", maxAge: "7d", setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff") }));

  app.get("/api/health", (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));
  app.get("/api/config", (_req, res) => res.json({
    budget: config.limits.budget, expiryDays: config.listingExpiryDays,
    maxFileSize: config.limits.maxFileSize, textLimits: config.limits.text, bioMax: config.limits.bioMax, listing: config.limits.listing,
    supportEmail: config.supportEmail,
  }));

  app.use("/api", loadUser(db));
  app.use("/api/auth", authRouter(db));
  app.use("/api/me", meRouter(db));
  app.use("/api/notifications", notificationsRouter(db));
  app.use("/api/listings", listingsRouter(db));
  app.use("/api/support", supportRouter(db));
  app.use("/api/admin", adminRouter(db));
  app.use("/api", peopleRouter(db)); // students, roommate-requests, landlords, 

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
