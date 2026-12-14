import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { config } from "../config.js";

// The real type of a file is read from its first bytes. The type the browser claims is never trusted.
export function sniffType(filePath) {
  const fd = fs.openSync(filePath, "r");
  const head = Buffer.alloc(8);
  fs.readSync(fd, head, 0, 8, 0);
  fs.closeSync(fd);
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { mime: "image/jpeg", ext: ".jpg" };
  if (head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: ".png" };
  if (head.subarray(0, 4).toString("latin1") === "%PDF") return { mime: "application/pdf", ext: ".pdf" };
  return null;
}

export const DOC_MIMES = ["image/jpeg", "image/png", "application/pdf"];
export const PHOTO_MIMES = ["image/jpeg", "image/png"];

export const dirs = {
  tmp: path.join(config.uploadDir, "tmp"),
  photos: path.join(config.uploadDir, "photos"), // public (served at /uploads/photos)
  private: path.join(config.uploadDir, "private"), // documents, only through authorised endpoints
};
export const ensureDirs = () => Object.values(dirs).forEach((d) => fs.mkdirSync(d, { recursive: true }));

export const remove = (p) => { try { if (p) fs.unlinkSync(p); } catch { /* already gone */ } };

// Checks one uploaded temp file, then moves it to its final folder under a random name.
// Returns { name, mime, size } or throws a code string: "type" | "size".
export function acceptUpload(file, allowedMimes, destDir) {
  const type = sniffType(file.path);
  if (!type || !allowedMimes.includes(type.mime)) { remove(file.path); throw "type"; }
  if (file.size > config.limits.maxFileSize) { remove(file.path); throw "size"; }
  const name = `${randomBytes(16).toString("hex")}${type.ext}`;
  fs.mkdirSync(destDir, { recursive: true });
  fs.renameSync(file.path, path.join(destDir, name));
  return { name, mime: type.mime, size: file.size };
}
