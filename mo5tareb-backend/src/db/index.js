import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "../config.js";

// SQLite through Node's built-in driver (no native build step). Needs Node 22.13 or newer.
export function openDb(file = config.dbPath) {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA);
  addMissingColumns(db);
  removeOldReviews(db);
  return db;
}

// Databases made before the AI check do not have its 3 columns yet. Add them without touching any data,
// so nobody has to delete data/mo5tareb.db.
function addMissingColumns(db) {
  const have = db.prepare("PRAGMA table_info(documents)").all().map((c) => c.name);
  for (const [name, type] of [["ai_state", "TEXT"], ["ai_reasons", "TEXT"], ["ai_checked_at", "TEXT"]]) {
    if (!have.includes(name)) db.exec(`ALTER TABLE documents ADD COLUMN ${name} ${type}`);
  }
}

// Stays, reviews and star ratings were removed from the site. A database made before that still has them,
// so clean them out. Accounts, homes and documents are not touched.
function removeOldReviews(db) {
  db.exec("DROP TABLE IF EXISTS reviews; DROP TABLE IF EXISTS stays;"); // reviews first: it points at stays
  for (const table of ["users", "listings"]) {
    const have = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    for (const name of ["rating", "reviews"]) if (have.includes(name)) db.exec(`ALTER TABLE ${table} DROP COLUMN ${name}`);
  }
  db.exec("DELETE FROM notifications WHERE key IN ('review-received', 'stay-added')");
}

// Runs fn inside a transaction (rolls back when it throws). Calls can be nested: an inner call becomes a SAVEPOINT.
const depth = new WeakMap();
export function tx(db, fn) {
  const level = depth.get(db) ?? 0;
  const open = level === 0 ? "BEGIN" : `SAVEPOINT sp${level}`;
  const commit = level === 0 ? "COMMIT" : `RELEASE sp${level}`;
  const undo = level === 0 ? "ROLLBACK" : `ROLLBACK TO sp${level}; RELEASE sp${level}`;
  db.exec(open);
  depth.set(db, level + 1);
  try {
    const out = fn();
    db.exec(commit);
    return out;
  } catch (e) {
    db.exec(undo);
    throw e;
  } finally {
    depth.set(db, level);
  }
}

export const json = (v, fallback) => {
  try { return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
};
export const nowIso = () => new Date().toISOString();

// Every status / role below is checked by the database as well as by the code.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  role          TEXT NOT NULL CHECK (role IN ('student','landowner','admin')),
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 0,          -- raise it to log a user out everywhere
  failed_logins INTEGER NOT NULL DEFAULT 0,          -- wrong passwords in a row (5 locks the account for 15 minutes)
  locked_until  TEXT,                                -- the account cannot log in before this time
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','banned')),
  ban_reason    TEXT,
  verified      INTEGER NOT NULL DEFAULT 0,          -- students: id + student card approved. landowners: id approved.
  university    INTEGER,                              -- position in t.register.universities (students)
  avatar        TEXT,
  bio           TEXT NOT NULL DEFAULT '',
  year          INTEGER,                              -- position in t.dashboard.bio.years
  age           INTEGER,
  field         TEXT,
  city          TEXT,
  grp           TEXT CHECK (grp IN ('women','men') OR grp IS NULL),
  budget        INTEGER,
  options       TEXT NOT NULL DEFAULT '[]',          -- lifestyle chips: positions in t.dashboard.bio.options
  i18n          TEXT,                                 -- {"en":{"name","bio","field","city"}}  optional translations
  seed_key      TEXT UNIQUE,                          -- id of a sample record ("salma") so seeding can be repeated
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('id','student')),
  file        TEXT NOT NULL,                          -- file name inside uploads/private
  mime        TEXT NOT NULL,
  size        INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reason      TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL,
  reviewed_at TEXT,
  ai_state      TEXT,                                 -- AI opinion: passed | uncertain | needs_reupload | suspicious | unchecked (empty = AI was off)
  ai_reasons    TEXT,                                 -- JSON list of reason codes, e.g. ["blurry","cropped"]
  ai_checked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_documents_user ON documents(user_id, kind);
CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status, created_at);

CREATE TABLE IF NOT EXISTS listings (
  id            TEXT PRIMARY KEY,
  landlord_id   INTEGER NOT NULL REFERENCES users(id),
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('draft','pending','active','rejected','suspended','expired')),
  status_reason TEXT,
  uni           INTEGER NOT NULL,
  title         TEXT NOT NULL,
  headline      TEXT NOT NULL DEFAULT '',
  description   TEXT NOT NULL,
  area_label    TEXT NOT NULL DEFAULT '',
  address       TEXT NOT NULL DEFAULT '',
  stop          TEXT NOT NULL DEFAULT '',
  i18n          TEXT,                                 -- {"en":{"title","headline","description","area_label","address","stop"}}
  type          TEXT,
  area_m2       INTEGER,
  floor         INTEGER NOT NULL DEFAULT 0,
  bathrooms     TEXT,
  governorate   TEXT,
  district      TEXT,
  street        TEXT,
  price         INTEGER NOT NULL,
  deposit       INTEGER NOT NULL DEFAULT 0,
  gender        TEXT NOT NULL CHECK (gender IN ('women','men','any')),
  room          TEXT NOT NULL CHECK (room IN ('private','shared','entire')),
  amenities     TEXT NOT NULL DEFAULT '[]',
  rules         TEXT NOT NULL DEFAULT '[]',
  commute       TEXT NOT NULL DEFAULT 'walk' CHECK (commute IN ('walk','metro','bus')),
  walk          INTEGER NOT NULL DEFAULT 0,
  metro         INTEGER NOT NULL DEFAULT 0,
  shop          INTEGER NOT NULL DEFAULT 0,
  lat           REAL,
  lng           REAL,
  residents     INTEGER NOT NULL DEFAULT 1,
  places        INTEGER,
  per_room      INTEGER,
  elevator      INTEGER NOT NULL DEFAULT 0,
  min_stay      INTEGER NOT NULL DEFAULT 3,
  internet_water INTEGER NOT NULL DEFAULT 1,
  electricity   TEXT NOT NULL DEFAULT 'shared' CHECK (electricity IN ('shared','included','tenant')),
  available_from TEXT,
  extra         TEXT,
  notes         TEXT,
  owner_role    TEXT,
  ownership_doc TEXT,                                 -- file inside uploads/private (admins only)
  added_at      TEXT NOT NULL,
  approved_at   TEXT,
  expires_at    TEXT,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_listings_search ON listings(status, uni, price);
CREATE INDEX IF NOT EXISTS idx_listings_landlord ON listings(landlord_id);

CREATE TABLE IF NOT EXISTS listing_drafts (
  user_id  INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data     TEXT NOT NULL,        -- the Add Listing form as JSON (text fields only, no files)
  saved_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS listing_photos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  file       TEXT NOT NULL,                           -- file name inside uploads/photos
  space      TEXT,                                    -- room | living | kitchen | bathroom | building | other
  position   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_photos_listing ON listing_photos(listing_id, position);

CREATE TABLE IF NOT EXISTS saved_listings (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, listing_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id  TEXT NOT NULL REFERENCES listings(id),
  reporter_id INTEGER NOT NULL REFERENCES users(id),
  reason      TEXT NOT NULL CHECK (reason IN ('misleading','price','unavailable','scam','unsafe','other')),
  details     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','suspended','banned','dismissed')),
  created_at  TEXT NOT NULL,
  UNIQUE (listing_id, reporter_id)
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, listing_id);

CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key        TEXT NOT NULL,        -- picks the text in the front end: t.notifications.items[key]
  type       TEXT NOT NULL,        -- icon: verify | request | home | alert | report
  params     TEXT NOT NULL DEFAULT '{}',
  target     TEXT NOT NULL,        -- { view, data?, section? } where a click goes
  read       INTEGER NOT NULL DEFAULT 0,
  cleared    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, cleared, created_at);

CREATE TABLE IF NOT EXISTS roommate_requests (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined')),
  created_at TEXT NOT NULL,
  UNIQUE (from_id, to_id)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id    INTEGER NOT NULL REFERENCES users(id),
  action      TEXT NOT NULL,       -- approve | reject | suspend | ban | dismiss | ...
  subject     TEXT NOT NULL,       -- readable description, e.g. "Salma Hassan · national id"
  target_type TEXT NOT NULL,
  target_id   TEXT NOT NULL,
  reason      TEXT,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS support_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  topic      TEXT NOT NULL,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  message    TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS contact_reveals (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id  INTEGER NOT NULL REFERENCES users(id),
  listing_id  TEXT NOT NULL REFERENCES listings(id),
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reveals_student ON contact_reveals(student_id, created_at);

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0
);
`;
