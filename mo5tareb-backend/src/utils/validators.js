// Server-side copies of the checks in the front end's utils/validators.js (same rules, same behaviour).
export const toLatin = (s) => String(s ?? "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));

export const isEmail = (v) => typeof v === "string" && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
// Egyptian mobile: 010 / 011 / 012 / 015 + 8 digits (optionally with +20)
export const isPhone = (v) => /^(?:\+?20|0)1[0125]\d{8}$/.test(toLatin(v).replace(/[\s-]/g, ""));
export const isStrongPassword = (v) => typeof v === "string" && v.length >= 8 && v.length <= 200 && /\p{L}/u.test(v) && /\d/.test(v);

// Stores every phone the same way: +20XXXXXXXXXX
export const normalizePhone = (v) => {
  const d = toLatin(v).replace(/[\s-]/g, "").replace(/^\+?20/, "").replace(/^0/, "");
  return `+20${d}`;
};

// True when a text contains an email or a long run of digits (a phone number).
export const hasContactInfo = (v) => {
  const text = toLatin(v);
  const digitsJoined = text.replace(/(?<=\d)[\s.-]+(?=\d)/g, "");
  return /[^\s@]+@[^\s@]+\.[^\s@]+/.test(text) || /\d{8,}/.test(digitsJoined);
};

// Whole-number amount such as "3500", "3,500" or "٣٥٠٠" (or a real number). NaN when it is not a number.
export const parseAmount = (v) => {
  if (typeof v === "number") return Number.isInteger(v) && v >= 0 ? v : NaN;
  const clean = toLatin(v).replace(/[\s,٬،]/g, "");
  return /^\d+$/.test(clean) ? Number(clean) : NaN;
};

export const str = (v) => (typeof v === "string" ? v.trim() : "");
export const inRange = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
