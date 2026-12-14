import { config } from "../config.js";
import { forbidden, unauthorized } from "../utils/errors.js";
import { signToken, verifyToken } from "../utils/token.js";

export const issueToken = (user, remember = false) =>
  signToken({ sub: user.id, tv: user.token_version }, (remember ? 30 : 7) * 86400);

// Reads "Authorization: Bearer <token>" and loads the user from the database on EVERY request,
// so a banned user or a "log out everywhere" takes effect immediately. Sets req.user (or leaves it empty).
export function loadUser(db) {
  return (req, _res, next) => {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || "");
    const payload = m ? verifyToken(m[1]) : null;
    if (payload) {
      const user = db.prepare("SELECT * FROM users WHERE id = ?").get(payload.sub);
      if (user && user.token_version === payload.tv) req.user = user;
      req.tokenBanned = !!user && user.status === "banned";
    }
    next();
  };
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(unauthorized());
  if (req.user.status === "banned") return next(forbidden("This account has been suspended.", "banned"));
  next();
}

// The SERVER decides who may do what. The buttons the front end hides are only a courtesy.
export const requireRole = (...roles) => (req, res, next) =>
  requireAuth(req, res, (err) => {
    if (err) return next(err);
    if (!roles.includes(req.user.role)) return next(forbidden("This action is not available for your account type.", "wrong_role"));
    next();
  });

export const requireVerifiedStudent = (req, res, next) =>
  requireRole("student")(req, res, (err) => {
    if (err) return next(err);
    if (!req.user.verified) return next(forbidden("Your identity must be verified first.", "not_verified"));
    next();
  });

export const isProd = config.isProd;
