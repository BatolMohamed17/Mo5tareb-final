import fs from "node:fs";
import multer from "multer";
import { config } from "../config.js";
import { dirs, ensureDirs, remove } from "../utils/files.js";

ensureDirs();

// Files land in uploads/tmp under a random name; the route then checks their real type and moves the good ones.
const multipart = multer({
  dest: dirs.tmp,
  limits: { fileSize: config.limits.maxFileSize, files: 12, fields: 80, fieldSize: 64 * 1024 },
});

// Usage: upload([{ name: "id", maxCount: 1 }, ...])
export const upload = (fields) => [
  multipart.fields(fields),
  // Whatever is still in tmp after the response (errors, rejected files) is deleted.
  (req, res, next) => {
    res.on("close", () => {
      for (const list of Object.values(req.files || {})) for (const f of list) if (fs.existsSync(f.path)) remove(f.path);
    });
    next();
  },
];
export const one = (req, name) => req.files?.[name]?.[0] ?? null;
