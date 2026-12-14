import { randomBytes } from "node:crypto";
import { config } from "../config.js";
import { json, nowIso, tx } from "../db/index.js";
import { addDays, cairoToday, localized } from "./common.js";
import { hasContactInfo, inRange, parseAmount, str, toLatin } from "../utils/validators.js";

export const AMENITY_IDS = ["wifi", "ac", "fan", "furnished", "laundry", "kitchen"];
export const GENDERS = ["women", "men", "any"];
export const ROOMS = ["private", "shared", "entire"];
export const RULE_IDS = ["quiet", "noSmoking", "cleaning", "noPets", "midnight", "noGuests"];
export const PHOTO_SPACES = ["room", "living", "kitchen", "bathroom", "building", "other"];

const TEXT_FIELDS = ["title", "headline", "description", "area_label", "address", "stop"];

// ---------- what a student may see ----------
// Visible = approved, not expired, and the landlord is not banned.
const VISIBLE = `l.status = 'active' AND (l.expires_at IS NULL OR l.expires_at > @now) AND u.status = 'active'`;

// Uploaded photos are served by this API. Sample data points at the front end's own /images files (path starts with "/").
export function photoUrl(file) {
  return file.startsWith("/") ? file : `${config.publicUrl}/uploads/photos/${file}`;
}

export function landlordCard(db, landlordId, lang) {
  const u = db.prepare("SELECT id, name, bio, verified, avatar, created_at, i18n FROM users WHERE id = ?").get(landlordId);
  if (!u) return null;
  const tr = localized(u, ["name", "bio"], lang);
  const properties = db.prepare("SELECT COUNT(*) c FROM listings WHERE landlord_id = ? AND status = 'active'").get(landlordId).c;
  // The phone number is NEVER part of this object (see POST /api/listings/:id/reveal-contact).
  return {
    id: u.id, name: tr.name, bio: tr.bio, verified: !!u.verified,
    img: u.avatar ? photoUrl(u.avatar) : "", since: Number(u.created_at.slice(0, 4)),
    properties,
  };
}

export function serializeListing(db, row, { lang = "ar", viewerId = null, withLandlord = true } = {}) {
  const text = localized(row, TEXT_FIELDS, lang);
  const photos = db.prepare("SELECT file, space FROM listing_photos WHERE listing_id = ? ORDER BY position, id").all(row.id);
  const saved = viewerId ? !!db.prepare("SELECT 1 FROM saved_listings WHERE user_id = ? AND listing_id = ?").get(viewerId, row.id) : false;
  return {
    id: row.id, uni: row.uni, price: row.price, deposit: row.deposit, gender: row.gender, room: row.room,
    amenities: json(row.amenities, []), rules: json(row.rules, []),
    by: row.commute, walk: row.walk, metro: row.metro, shop: row.shop,
    lat: row.lat, lng: row.lng,
    photos: photos.map((p) => ({ url: photoUrl(p.file), space: p.space })),
    added: row.added_at, residents: row.residents, floor: row.floor, elevator: !!row.elevator,
    minStay: row.min_stay, internetWater: !!row.internet_water, electricity: row.electricity,
    availableFrom: row.available_from,
    title: text.title, headline: text.headline, desc: text.description, area: text.area_label,
    // Sample homes have a public address line. A landowner's "address" is private (review team only), so students get the street.
    address: row.area_label ? text.address : row.street, stop: text.stop,
    governorate: row.governorate, district: row.district,
    saved,
    landlord: withLandlord ? landlordCard(db, row.landlord_id, lang) : undefined,
  };
}

// ---------- search ----------
export function normalizeFilters(q = {}) {
  const num = (v) => (v === undefined || v === "" ? undefined : Number(v));
  const f = {
    uni: num(q.uni), min: num(q.min), max: num(q.max),
    gender: GENDERS.includes(q.gender) ? q.gender : "",
    room: ROOMS.includes(q.room) ? q.room : "",
    amenities: String(q.amenities || "").split(",").map((s) => s.trim()).filter((a) => AMENITY_IDS.includes(a)),
    verifiedOnly: q.verified === "1" || q.verified === "true",
    bbox: null,
  };
  if (q.bbox) {
    const p = String(q.bbox).split(",").map(Number); // minLat,minLng,maxLat,maxLng
    if (p.length === 4 && p.every(Number.isFinite)) f.bbox = p;
  }
  return f;
}

// The chosen sort: "price" (cheapest first) or "newest" (latest added first).
export function searchListings(db, filters, sort = "price", { limit = 20, offset = 0, lang = "ar", viewerId = null } = {}) {
  const where = [VISIBLE];
  const params = { now: nowIso() };
  const add = (sql, name, value) => { where.push(sql); if (name) params[name] = value; };

  if (Number.isInteger(filters.uni)) add("l.uni = @uni", "uni", filters.uni);
  if (Number.isFinite(filters.min)) add("l.price >= @min", "min", filters.min);
  if (Number.isFinite(filters.max)) add("l.price <= @max", "max", filters.max);
  if (filters.gender) add("l.gender = @gender", "gender", filters.gender);
  if (filters.room) add("l.room = @room", "room", filters.room);
  filters.amenities.forEach((a, i) => add(`EXISTS (SELECT 1 FROM json_each(l.amenities) WHERE value = @am${i})`, `am${i}`, a)); // must have ALL
  if (filters.verifiedOnly) where.push("u.verified = 1");
  if (filters.bbox) {
    const [a, b, c, d] = filters.bbox;
    params.bbA = a; params.bbB = b; params.bbC = c; params.bbD = d;
    where.push("l.lat BETWEEN @bbA AND @bbC AND l.lng BETWEEN @bbB AND @bbD");
  }

  const from = `FROM listings l JOIN users u ON u.id = l.landlord_id WHERE ${where.join(" AND ")}`;
  const order = sort === "newest" ? "l.added_at DESC" : "l.price ASC, l.added_at DESC";
  const total = db.prepare(`SELECT COUNT(*) c ${from}`).get(params).c;
  const rows = db.prepare(`SELECT l.* ${from} ORDER BY ${order} LIMIT @limit OFFSET @offset`).all({ ...params, limit, offset });
  return { total, items: rows.map((r) => serializeListing(db, r, { lang, viewerId })) };
}

export function getVisibleListing(db, id) {
  return db.prepare(`SELECT l.* FROM listings l JOIN users u ON u.id = l.landlord_id WHERE l.id = @id AND ${VISIBLE}`).get({ id, now: nowIso() }) ?? null;
}

// ---------- creating a listing (Add Listing form) ----------
// Same checks as the front end's pages/addListing/validate.js. Returns { field: code } ("required", "contact", "amount", ...).
export function validateListingForm(form, { photoCount, hasDoc, agree }) {
  const L = config.limits.listing;
  const e = {};
  const need = (k) => { if (!str(form[k]) && form[k] !== 0) e[k] = "required"; };
  const whole = (v, min, max) => inRange(parseAmount(v), min, max);

  const name = str(form.name);
  if (!name) e.name = "required"; else if (name.length < L.titleMin) e.name = "nameShort"; else if (name.length > L.titleMax) e.name = "nameLong"; else if (hasContactInfo(name)) e.name = "contact";
  if (!ROOMS.includes(form.type)) e.type = "required";
  if (!str(form.area)) e.area = "required"; else if (!whole(form.area, 1, L.areaMax)) e.area = "area";
  need("floor"); need("bathrooms");
  const desc = str(form.description);
  if (!desc) e.description = "required"; else if (desc.length < L.descMin) e.description = "descShort"; else if (desc.length > L.descMax) e.description = "descLong"; else if (hasContactInfo(desc)) e.description = "contact";

  need("governorate"); need("district");
  if (!str(form.street)) e.street = "required"; else if (hasContactInfo(form.street)) e.street = "contact";
  if (!Number.isInteger(Number(form.university)) || Number(form.university) < 0 || Number(form.university) >= config.universities || str(form.university) === "") e.university = "required";
  if (!str(form.walk)) e.walk = "required"; else if (!whole(form.walk, 1, L.walkMax)) e.walk = "walk";
  need("address");
  // The pin the landowner marked on the map (must be inside Egypt).
  if (!inRange(Number(form.lat), 22, 32) || !inRange(Number(form.lng), 24.5, 37)) e.lat = "pin";
  if (hasContactInfo(form.address)) e.address = "contact";

  if (!str(form.rent)) e.rent = "required"; else if (!whole(form.rent, 1, L.rentMax)) e.rent = "amount";
  if (!str(form.deposit)) e.deposit = "required"; else if (!whole(form.deposit, 0, L.rentMax)) e.deposit = "amount"; // 0 = no deposit
  if (!["included", "split", "tenant"].includes(form.internetWater)) e.internetWater = "required";
  if (!["included", "split", "tenant"].includes(form.electricityGas)) e.electricityGas = "required";
  if (!["1", "2", "3", "6", "9", "12"].includes(String(form.minStay))) e.minStay = "required";
  if (!str(form.from)) e.from = "required"; else if (!/^\d{4}-\d{2}-\d{2}$/.test(form.from) || Number.isNaN(Date.parse(form.from))) e.from = "required"; else if (form.from < cairoToday()) e.from = "pastDate";
  if (hasContactInfo(form.extra || "")) e.extra = "contact";

  if (!str(form.residents)) e.residents = "required"; else if (!whole(form.residents, 1, L.residentsMax)) e.residents = "count";
  if (!str(form.places)) e.places = "required"; else if (!whole(form.places, 1, L.residentsMax)) e.places = "count"; else if (!e.residents && parseAmount(form.places) > parseAmount(form.residents)) e.places = "placesMax";
  if (!GENDERS.includes(form.group)) e.group = "required";
  if (!["1", "2", "3", "4"].includes(String(form.perRoom))) e.perRoom = "required";

  if ((form.notes || "").length > L.notesMax) e.notes = "notesLong"; else if (hasContactInfo(form.notes || "")) e.notes = "contact";
  if (photoCount < L.photosMin) e.photos = "photos"; else if (photoCount > L.photosMax) e.photos = "photosMax";
  if (!["owner", "authorized"].includes(form.ownerRole)) e.ownerRole = "required";
  if (!hasDoc) e.doc = "doc";
  if (!agree) e.agree = "confirm";
  return e;
}

const UTILITY = { included: "included", split: "shared", tenant: "tenant" };
const AMENITY_MAP = { washer: "laundry", laundry: "laundry", wifi: "wifi", ac: "ac", fan: "fan", furnished: "furnished", kitchen: "kitchen" };

// Saves a checked form as a listing waiting for admin approval. photos = [{ file, space }], docFile = private file name.
export function createListing(db, landlordId, form, photos, docFile) {
  const id = `l_${randomBytes(6).toString("hex")}`;
  const now = nowIso();
  const list = (v) => (Array.isArray(v) ? v : []);
  const amenities = [...new Set(list(form.amenities).map((a) => AMENITY_MAP[a]).filter(Boolean))];
  const rules = [...new Set(list(form.rules).filter((r) => RULE_IDS.includes(r)))];
  tx(db, () => {
    db.prepare(`INSERT INTO listings (id, landlord_id, status, uni, title, description, area_label, address, type, area_m2, floor, bathrooms,
        governorate, district, street, lat, lng, price, deposit, gender, room, amenities, rules, commute, walk, residents, places, per_room, elevator,
        min_stay, internet_water, electricity, available_from, extra, notes, owner_role, ownership_doc, added_at, updated_at)
      VALUES (@id, @landlord, 'pending', @uni, @title, @description, '', @address, @type, @area, @floor, @bathrooms,
        @governorate, @district, @street, @lat, @lng, @price, @deposit, @gender, @room, @amenities, @rules, 'walk', @walk, @residents, @places, @perRoom, @elevator,
        @minStay, @internetWater, @electricity, @from, @extra, @notes, @ownerRole, @doc, @now, @now)`).run({
      id, landlord: landlordId, uni: Number(form.university), title: str(form.name), description: str(form.description),
      address: `${str(form.address)} — ${str(form.street)}`, type: form.type, area: parseAmount(form.area), floor: Number(toLatin(String(form.floor))) || 0,
      bathrooms: str(form.bathrooms), governorate: str(form.governorate), district: str(form.district), street: str(form.street),
      lat: Number(form.lat), lng: Number(form.lng),
      price: parseAmount(form.rent), deposit: parseAmount(form.deposit), gender: form.group, room: form.type,
      amenities: JSON.stringify(amenities), rules: JSON.stringify(rules), walk: parseAmount(form.walk),
      residents: parseAmount(form.residents), places: parseAmount(form.places), perRoom: Number(form.perRoom),
      elevator: list(form.amenities).includes("elevator") ? 1 : 0, minStay: Number(form.minStay),
      internetWater: form.internetWater === "included" ? 1 : 0, electricity: UTILITY[form.electricityGas],
      from: form.from, extra: str(form.extra) || null, notes: str(form.notes) || null, ownerRole: form.ownerRole, doc: docFile, now,
    });
    const ins = db.prepare("INSERT INTO listing_photos (listing_id, file, space, position) VALUES (?,?,?,?)");
    photos.forEach((p, i) => ins.run(id, p.file, PHOTO_SPACES.includes(p.space) ? p.space : "other", i));
  });
  return id;
}

export function approveListing(db, id) {
  const now = nowIso();
  db.prepare("UPDATE listings SET status = 'active', status_reason = NULL, approved_at = ?, expires_at = ?, updated_at = ? WHERE id = ?")
    .run(now, addDays(now, config.listingExpiryDays), now, id);
}

// Marks old listings as expired. Run on start and every hour.
export function expireListings(db) {
  const now = nowIso();
  return db.prepare("UPDATE listings SET status = 'expired', updated_at = ? WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at <= ?").run(now, now).changes;
}
