// Loads sample landlords, students and 35 sample homes around Capital University (Helwan), so the site works the moment the API starts.
// All of it is invented sample data; the coordinates are approximate.
// Safe to run again: records are matched by their sample id (users.seed_key / listings.id) and skipped when they exist.
import { readFileSync } from "node:fs";
import { nowIso, tx } from "./index.js";
import { addDays } from "../services/common.js";
import { config } from "../config.js";
import { normalizePhone } from "../utils/validators.js";

const data = JSON.parse(readFileSync(new URL("./seed-data.json", import.meta.url), "utf8"));
// Pictures live in the front end: public/images/rooms and public/images/people.
const pic = (name) => `/images/rooms/${name}.jpg`;
const person = (name) => `/images/people/${name}.jpg`;

// Who gets which picture (by the sample id). Everyone gets one: women get a woman's picture, men get a man's.
// There are fewer pictures than people, so they repeat, but people next to each other in the lists get different faces.
const LANDLORD_AVATARS = {
  salma: person("woman-30s"), mahmoud: person("man-30s"), dina: person("old-woman"), tarek: person("old-man"), hany: person("man-30s"),
  amira: person("old-woman"), sherif: person("old-man"), khaled: person("man-30s"), noha: person("woman-30s"),
};
const STUDENT_AVATARS = {
  mariam: person("girl-1"), nour: person("girl-2"), youssef: person("boy-1"), ahmed: person("boy-2"),
  salma: person("girl-3"), omar: person("boy-3"), layla: person("girl-2"), karim: person("boy-1"),
  roma: person("roma"), batol: person("batol"),   // the two team members have their own pictures
};
const ADMIN_AVATAR = person("admin");

// A simple, repeatable gallery for sample home number i (0, 1, 2 ...): bedroom, living room, kitchen,
// plus the dining room for whole apartments and a second bedroom picture for shared rooms.
// The 12 bedroom pictures (6 beige "b", 6 colourful "c") are used in turn with a step of 5, so two homes next to each
// other never look alike. The living room, kitchen and dining room come from the same colour set as the bedroom.
function gallery(i, room) {
  const j = (i * 5) % 12;                          // which of the 12 bedroom pictures
  const k = j % 2 === 0 ? "b" : "c";               // b = beige, c = colourful
  const turn = Math.floor(i / 12);                 // changes the other rooms each time the bedrooms start over
  const bedroom = pic(`bedroom-${k}-${Math.floor(j / 2) + 1}`);
  const living = pic(`living-${k}-${((i + turn) % 3) + 1}`);
  const kitchen = pic(`kitchen-${k}-${((2 * i + turn + 1) % 3) + 1}`);
  const dining = pic(`dining-${k}-${((i + turn) % (k === "b" ? 2 : 3)) + 1}`);
  if (room === "shared") return [[pic(`twin-${k}`), "room"], [bedroom, "room"], [living, "living"], [kitchen, "kitchen"]];
  if (room === "entire") return [[bedroom, "room"], [living, "living"], [kitchen, "kitchen"], [dining, "other"]];
  return [[bedroom, "room"], [living, "living"], [kitchen, "kitchen"]];
}

// Position of a sample home in the list (0, 1, 2 ...), used to pick its pictures.
const listingNo = (id) => data.listings.findIndex((x) => x.id === id);

// Replace the sample pictures of one home (pictures a landlord uploaded have no leading "/" and are kept).
function setPhotos(db, listingId, no, room) {
  db.prepare("DELETE FROM listing_photos WHERE listing_id = ? AND file LIKE '/%'").run(listingId);
  gallery(no, room).forEach(([file, space], position) =>
    db.prepare("INSERT INTO listing_photos (listing_id, file, space, position) VALUES (?,?,?,?)").run(listingId, file, space, position));
}

export function seedSample(db, passwordHash) {
  const now = nowIso();
  const counts = { landlords: 0, students: 0, listings: 0 };

  tx(db, () => {
    const landlordIds = [];
    for (const l of data.landlords) {
      const key = `landlord:${l.id}`;
      let row = db.prepare("SELECT id FROM users WHERE seed_key = ?").get(key);
      if (!row) {
        const r = db.prepare(`INSERT INTO users (role, name, email, phone, password_hash, verified, bio, avatar, i18n, seed_key, created_at)
          VALUES ('landowner', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
          l.ar.name, `landlord.${l.id}@example.test`, normalizePhone(l.phone), passwordHash, l.verified ? 1 : 0, l.ar.bio, LANDLORD_AVATARS[l.id] ?? null,
          JSON.stringify({ en: { name: l.en.name, bio: l.en.bio } }), key, `${l.since}-01-01T00:00:00.000Z`);
        row = { id: Number(r.lastInsertRowid) };
        counts.landlords++;
      }
      // Sample accounts that already exist get their picture too (a photo the user uploaded themselves is never replaced).
      db.prepare("UPDATE users SET avatar = ? WHERE id = ? AND (avatar IS NULL OR avatar LIKE '/%')").run(LANDLORD_AVATARS[l.id] ?? null, row.id);
      landlordIds.push(row.id);
    }

    data.people.forEach((p, i) => {
      const key = `student:${p.id}`;
      const avatar = STUDENT_AVATARS[p.id] ?? null;
      if (db.prepare("SELECT 1 FROM users WHERE seed_key = ?").get(key)) {
        db.prepare("UPDATE users SET avatar = ? WHERE seed_key = ? AND (avatar IS NULL OR avatar LIKE '/%')").run(avatar, key);
        return;
      }
      db.prepare(`INSERT INTO users (role, name, email, phone, password_hash, verified, university, avatar, bio, year, age, field, city, grp, budget, options, i18n, seed_key, created_at)
        VALUES ('student', ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
        p.ar.name, `student.${p.id}@example.test`, `+2010000000${String(i).padStart(2, "0")}`, passwordHash, p.university, avatar,
        p.ar.bio, p.year, p.age, p.ar.field, p.ar.city, p.group, p.budget, JSON.stringify(p.options),
        JSON.stringify({ en: { name: p.en.name, bio: p.en.bio, field: p.en.field, city: p.en.city } }), key, p.since);
      counts.students++;
    });

    for (const l of data.listings) {
      if (db.prepare("SELECT 1 FROM listings WHERE id = ?").get(l.id)) { setPhotos(db, l.id, listingNo(l.id), l.room); continue; }
      const ar = l.ar, en = l.en;
      db.prepare(`INSERT INTO listings (id, landlord_id, status, uni, title, headline, description, area_label, address, stop, i18n, type, floor,
          price, deposit, gender, room, amenities, rules, commute, walk, metro, shop, lat, lng, governorate, district, street, residents, elevator, min_stay, internet_water,
          electricity, added_at, approved_at, expires_at, updated_at)
        VALUES (@id, @landlord, 'active', @uni, @title, @headline, @desc, @area, @address, @stop, @i18n, @room, @floor,
          @price, @deposit, @gender, @room, @amenities, @rules, @by, @walk, @metro, @shop, @lat, @lng, @governorate, @district, @street, @residents, @elevator, @minStay, @iw,
          @electricity, @added, @added, @expires, @now)`).run({
        id: l.id, landlord: landlordIds[l.landlord], uni: l.uni, title: ar.title, headline: ar.headline ?? "", desc: ar.desc, area: ar.area ?? "",
        address: ar.address ?? "", stop: ar.stop ?? "",
        i18n: JSON.stringify({ en: { title: en.title, headline: en.headline ?? "", description: en.desc, area_label: en.area ?? "", address: en.address ?? "", stop: en.stop ?? "" } }),
        room: l.room, floor: l.floor, price: l.price, deposit: l.deposit, gender: l.gender,
        amenities: JSON.stringify(l.amenities), rules: JSON.stringify(l.rules), by: l.by, walk: l.walk, metro: l.metro, shop: l.shop,
        lat: l.lat, lng: l.lng, governorate: l.governorate, district: l.district, street: l.street, residents: l.residents, elevator: l.elevator ? 1 : 0, minStay: l.minStay, iw: l.internetWater ? 1 : 0,
        electricity: l.electricity,
        added: l.added, expires: addDays(now, config.listingExpiryDays), now,
      });
      setPhotos(db, l.id, listingNo(l.id), l.room);
      counts.listings++;
    }

    // The admin account is made by `npm run create-admin`, not by the seed: give it the suit picture if it has none yet.
    db.prepare("UPDATE users SET avatar = ? WHERE role = 'admin' AND avatar IS NULL").run(ADMIN_AVATAR);
  });
  return counts;
}
