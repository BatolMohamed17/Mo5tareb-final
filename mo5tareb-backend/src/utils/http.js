import { badRequest } from "./errors.js";

// Wraps a handler so that parsing mistakes become clean 400 errors (Express 5 already forwards rejected promises).
export const intParam = (v, name = "id") => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw badRequest(`Invalid ${name}.`);
  return n;
};
export const slugParam = (v, name = "id") => {
  if (typeof v !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(v)) throw badRequest(`Invalid ${name}.`);
  return v;
};
export const pageParams = (q, { defaultSize = 20, maxSize = 50 } = {}) => {
  const size = Math.min(Math.max(parseInt(q.pageSize ?? q.limit, 10) || defaultSize, 1), maxSize);
  const page = Math.max(parseInt(q.page, 10) || 1, 1);
  return { limit: size, offset: (page - 1) * size, page, pageSize: size };
};
export const truthy = (v) => v === true || v === "true" || v === "1" || v === "on" || v === 1;
