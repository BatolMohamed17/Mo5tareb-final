// One error type for the whole API. The JSON sent to the client always looks like:
//   { "error": { "code": "validation", "message": "...", "fields": { "rent": "amount" } } }
// "fields" holds a short code per form field (required, email, phone, passRule, match, doc, contact, ...)
// so the front end can show its own translated message.
export class HttpError extends Error {
  constructor(status, code, message, fields) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}
export const badRequest = (message = "Bad request", fields) => new HttpError(400, "bad_request", message, fields);
export const validation = (fields) => new HttpError(422, "validation", "Some fields are not valid.", fields);
export const unauthorized = (message = "Please log in.") => new HttpError(401, "unauthorized", message);
export const forbidden = (message = "You are not allowed to do this.", code = "forbidden") => new HttpError(403, code, message);
export const notFound = (message = "Not found.") => new HttpError(404, "not_found", message);
export const conflict = (message, fields) => new HttpError(409, "conflict", message, fields);
