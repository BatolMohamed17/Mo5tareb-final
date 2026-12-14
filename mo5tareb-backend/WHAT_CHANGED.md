# What changed in session 5 (explained for a classmate)

Folders: `mo5tareb-backend` (the Node.js server) and `Mo5tareb-main` (the React website).
"File" below means the file inside one of those two folders.

## 1. Bug fixes
| What | Why | File |
|---|---|---|
| The register form sent the university's NAME, the server wants its POSITION number (5 = Capital University). | The server answered `university: required`. | `Mo5tareb-main/src/pages/register/AccountDetails.jsx` |
| Roommates page hid students when no lifestyle filter was chosen. | An empty filter was read as "option 0". Now empty values are ignored. | `mo5tareb-backend/src/routes/people.js` |

## 2. Reviews (SRS FR-15/16)
- A review is shown **at once**. An admin can **hide** it with a written reason (10+ letters). Hiding removes its stars from the average.
- Front end: the admin page lists the latest reviews with one "Hide" button and a reason window. No approve/reject for reviews any more.
  Files: `src/pages/Admin.jsx`, `src/pages/admin/ReviewsQueue.jsx`, `src/i18n/admin.js`.
- "Waiting for moderation" texts now say the review is published (`i18n/dialogs.js`, `i18n/staysPage.js`, `i18n/dashboard.js`, `hooks/useMyReviews.js`).
- The audit log has Arabic and English names for `hide_review`, `approve_listing`, `reject_listing` (listing decisions used to be mixed up with document decisions).

## 3. Paid boosts removed everywhere
- Backend: the boost route, the `boosts` table, the `boosted_until` column, `boostListing()`, prices in config, `PAYMENTS_MODE`, the "payment" support topic, boost lines in README and tests.
- Front end: the buy-boost window (`BoostDialog.jsx` deleted), the promo box and button on the dashboard, the "Featured" badge on search cards, "featured first" sort notes, the FAQ answer about boosting, the support topic.
- Search now sorts only by cheapest or newest.

## 4. Reports suspend a listing automatically (SRS FR-16)
- New file `src/services/reports.js`: after a report is saved, if **3 different people** reported the same listing in the last **30 days**, the listing becomes `suspended`, the landowner and the admins get a notification.
- The admin report list shows suspended listings first. If the admin presses "Dismiss", an automatically suspended listing goes back online.
- Files: `src/routes/listings.js`, `src/routes/admin.js`, notification texts in `src/i18n/notifications.js`.

## 5. Small differences with the SRS
- 5 wrong passwords lock the account for 15 minutes (`src/routes/auth.js`; two new columns `failed_logins` and `locked_until` in `users`).
- Registration activates the account at once (kept as it was; the SRS text must say this).
- The reset link lasts 30 minutes (SRS said 1 hour: fix the SRS).
- A listing lives 60 days (2 months) counted from the approval date. Reveals: 30 per rolling 24 hours.

## 6. Capital University first
- "Helwan University" is renamed Capital University / جامعة العاصمة (position 5, no database change).
- It is the default in the home page search bar, Search page, register form and Add Listing form.
- The search location list now has all 7 universities (before it only had 4, so position 5 did not exist there).
- The home page campus cards start with Capital University.
- New district ids in Add Listing: Ain Helwan, Hadayek Helwan, Around Capital University.

## 7. Real map
- The old drawn map is replaced by Leaflet + OpenStreetMap (`src/pages/search/MapPanel.jsx`). Price pins, selecting a pin, and "Search this area" work on the real map; "Search this area" keeps the homes inside the part of the map you see.
- The listing page has a small real map with a soft circle (never the exact building): `src/components/HomeMap.jsx`.
- Campus coordinates: `src/data/campuses.js`. Capital University is 29.8512, 31.3422. **Please check it on a map.**
- `package.json` has a new package, `leaflet`: run `npm install`.
- The database columns `pin_x`, `pin_y` (the drawn-map position) are removed; homes use `lat` and `lng`.

## 8. Sample data
- 35 invented homes (11 around the university, 11 Helwan, 8 Ain Helwan, 5 Hadayek Helwan). All active, all `uni = 5`, with Arabic and English text, rents from 1,200 to 7,200 EGP and approximate coordinates. File: `src/db/seed-data.json`, loaded by `src/db/seed.js`.
- The same 4 landlords and 8 students as before (password `Password123`); the students now study at Capital University.
- The photos are the 3 files `room-1.jpg`, `room-2.jpg`, `room-3.jpg` in `Mo5tareb-main/public/images` (shared by all homes). See `README.txt` in that folder. Capital University card photo: `capital.jpg`.

## 9. Clean-up and tests
- `mssql` removed from `package.json`; the old SQL Server test file `db-test.js` deleted.
- `npm test` now has 18 tests, including one that calls the whole API (`tests/api.test.js`).
- Front end: `src/data/listings.js` only keeps 3 small constants (the old sample homes there were not used any more).

## 10. Database
The schema changed: boosts table and 3 columns removed, 2 login columns added. It is still **15 tables**.
After copying the new files you must delete `data\mo5tareb.db` (backend stopped!), then `npm run seed` and `npm run create-admin` again. This empties the database.
