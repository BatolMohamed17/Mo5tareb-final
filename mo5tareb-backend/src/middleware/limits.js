import { rateLimit } from "express-rate-limit";

const make = (windowMinutes, limit, code = "rate_limited") =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000, limit, standardHeaders: "draft-7", legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: { code, message: "Too many requests. Please try again later." } }),
  });

export const globalLimit = make(15, 600);
export const loginLimit = make(15, 10);
export const registerLimit = make(60, 10);
export const resetLimit = make(60, 5);
export const supportLimit = make(60, 5);
export const writeLimit = make(15, 60);
