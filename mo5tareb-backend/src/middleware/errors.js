import multer from "multer";
import { config } from "../config.js";
import { HttpError } from "../utils/errors.js";

export const notFoundHandler = (_req, _res, next) => next(new HttpError(404, "not_found", "Route not found."));

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  let status = 500, code = "server_error", message = "Something went wrong.", fields;
  if (err instanceof HttpError) ({ status, code, message, fields } = err);
  else if (err instanceof multer.MulterError) {
    status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    code = err.code === "LIMIT_FILE_SIZE" ? "file_too_large" : "bad_upload";
    message = err.code === "LIMIT_FILE_SIZE" ? "A file is larger than 10 MB." : "The upload could not be read.";
    if (err.field) fields = { [err.field]: err.code === "LIMIT_FILE_SIZE" ? "size" : "type" };
  } else if (err?.type === "entity.parse.failed") ({ status, code, message } = { status: 400, code: "bad_json", message: "The request body is not valid JSON." });
  else if (err?.type === "entity.too.large") ({ status, code, message } = { status: 413, code: "too_large", message: "The request is too large." });
  else console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);

  if (res.headersSent) return;
  res.status(status).json({ error: { code, message: status === 500 && config.isProd ? "Something went wrong." : message, ...(fields ? { fields } : {}) } });
}
