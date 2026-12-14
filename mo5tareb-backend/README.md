# Mo5tareb backend (Node.js)

REST API for the Mo5tareb front end. It replaces every place the React app says `Simulation:` or `BACKEND NOTE`
(see `src/BACKEND_NOTES.md` in the front end).

* Node **22.13+**, Express 5, SQLite (Node's built-in `node:sqlite`, nothing to compile)
* Only 4 runtime packages besides Express: `cors`, `helmet`, `express-rate-limit`, `multer`
* Passwords: scrypt. Tokens: HS256 signed, checked against the database on every request (a ban or "log out everywhere" works instantly)

## Run it

```bash
npm install
cp .env.example .env        # set JWT_SECRET (required in production)
npm run seed                # optional: 35 sample homes around Capital University + sample landlords and students
npm run create-admin -- admin@mo5tareb.com 'StrongPass123' 'Omar'
npm run dev                 # http://localhost:4000
npm test
```

Sample accounts (after `npm run seed`, password `Password123`):
`landlord.salma@example.test`, `student.mariam@example.test`, ... Do not seed production (the script refuses).

Connect the front end: in `vite.config.js` add `server: { proxy: { "/api": "http://localhost:4000", "/uploads": "http://localhost:4000" } }`
(or call `http://localhost:4000` directly; `CORS_ORIGINS` already allows `http://localhost:5173`).
Send the login token as `Authorization: Bearer <token>`.

## Conventions

* Errors: `{ "error": { "code", "message", "fields?" } }`. `fields` gives one short **code per form field**
  (`required`, `email`, `phone`, `passRule`, `match`, `doc`, `agree`, `contact`, `nameShort`, `amount`, `pastDate`, `count`, `placesMax`, `photos`,
  `fileType`, `fileSize`, `taken`, `reasonShort` ...) so the front end shows its own Arabic/English message. Status: 401 not logged in, 403 not allowed
  (`code`: `wrong_role`, `not_verified`, `banned`), 404, 409 conflict, 422 validation, 429 rate limit.
* Text language: add `?lang=ar|en` (or `Accept-Language`). Listings and profiles return `title`, `desc`, `area`, ... in that language.
* Lists: `?page=1&pageSize=20` -> `{ items, total, page, pageSize }`.
* Files: multipart/form-data, jpg/png/pdf, 10 MB, **type read from the file's bytes**. Photos are public at `/uploads/photos/...`;
  ID and ownership documents are private and only an admin can open them.

## Endpoints

| Area | Endpoint | Who |
|---|---|---|
| Auth | `POST /api/auth/register` (multipart: role, name, phone, email, university, password, confirm, agree, files `id`, `student`) | public |
| | `POST /api/auth/login` `{email, password, remember}` -> `{token, user}` | public |
| | `POST /api/auth/forgot-password` `{email}` / `POST /api/auth/reset-password` `{token, password}` | public |
| | `POST /api/auth/change-password`, `POST /api/auth/logout-all` | logged in |
| Search | `GET /api/listings?uni&min&max&gender&room&amenities=wifi,ac&verified=1&sort=price\|newest&bbox=` | public |
| | `GET /api/listings/featured`, `GET /api/listings/:id` (never contains a phone) | public |
| Contact | `POST /api/listings/:id/reveal-contact` -> `{phone}` (logged, max 30/day) | **verified student** |
| Landlord | `POST /api/listings` (multipart: Add Listing fields, `photos` x3-10, `doc`) -> waits for admin | landowner |
| | `PATCH/DELETE /api/listings/:id`, `POST /api/listings/:id/renew`, `POST /api/listings/:id/stays` | owner |
| | `GET /api/me/listings`, `GET/PUT/DELETE /api/me/listing-draft` | landowner |
| Student | `GET /api/me/saved`, `PUT/DELETE /api/me/saved/:listingId` | student |
| Roommates | `GET /api/students?uni&budget&group&options=0,3`, `GET /api/students/:id`, `POST /api/students/:id/requests`, `PATCH /api/roommate-requests/:id`, `GET /api/me/requests` | verified student |
| Reports | `POST /api/listings/:id/reports` `{reason, details}` | logged in |
| Reviews | `POST /api/stays/:id/reviews` `{rating, text}` (published at once), `GET /api/listings/:id/reviews`, `GET /api/users/:id/reviews`, `GET /api/me/stays` | logged in |
| Profile | `GET/PATCH /api/me`, `POST /api/me/avatar`, `POST /api/me/documents`, `GET /api/me/dashboard` | logged in |
| Bell | `GET /api/notifications`, `PATCH /api/notifications/read` `{ids}` or `{all:true}`, `DELETE /api/notifications` | logged in |
| Support | `POST /api/support` `{topic, name, email, message}` | public |
| Admin | `GET /api/admin/stats`, `verifications`, `documents/:id/file`, `POST documents/:id/approve\|reject`, `reports`, `POST reports/:listingId/suspend\|ban\|dismiss`, `listings`, `POST listings/:id/approve\|reject`, `reviews`, `POST reviews/:id/hide`, `audit` | admin |
| Misc | `GET /api/config` (limits), `GET /api/health` | public |

Reject / suspend / ban need `{ "reason": "..." }` (10+ characters). Every admin decision is written to the audit log.

## Rules the server enforces (from BACKEND_NOTES.md)

* A user is a **student or a landowner, never both**; `PATCH /api/me` cannot change role, email, phone or verification.
* **Verified** = student: ID + university card approved; landowner: ID approved. The phone is only released by `reveal-contact`.
* Contact details (phone/email) are refused in titles, descriptions, bios, reviews, streets, notes (`hasContactInfo`, same code as the front end).
* All validation from `utils/validators.js`, `addListing/validate.js` and the forms is repeated in `src/utils/validators.js` and `src/services/listings.js`.
* New listings and edited listing text are approved by an admin first. Reviews are shown at once and an admin can hide one. Listings expire after 2 months / 60 days (hourly sweep). Banning a user hides all their listings. 3 different reports of one listing within 30 days suspend it automatically. 5 wrong passwords lock an account for 15 minutes.

## Notifications

The server sends `{ id, key, type, params, target, read, minutesAgo }`; the front end writes the words in `t.notifications.items[key]`.
Keys to add to `i18n/notifications.js`: `docs-approved`, `docs-rejected` (params: kind, reason), `listing-approved`, `listing-rejected`, `listing-suspended`
(title, reason), `review-received`, `stay-added`, `roommate-request`, `roommate-accepted`, `roommate-declined` (name),
and for admins `admin-new-verification`, `admin-new-listing`, `admin-new-report`, `admin-listing-auto-suspended`; also `listing-auto-suspended` and `listing-restored` for landowners.

## Front-end changes still needed

1. Replace the bodies in `services/listings.js` and the `Simulation:` spots with `fetch` calls (functions become `async`).
2. Show the notification texts for the new keys; map error `fields` codes to `t.errors`.
3. Reset link: the email contains `APP_URL/?reset=<token>`; the Forgot-password page must read it and call `reset-password`.
4. Delete `<PageNavigator />` and the "Preview as" switches before launch.

## Not built yet (decisions for you)

* **Social login** buttons (Google, etc.).
* **Email**: without `SMTP_URL` emails are printed to the console. `npm i nodemailer` and set `SMTP_URL` for real sending.
* The student directory is limited to verified students (privacy). Relax it in `routes/people.js` if you want it public.
* File storage is local disk. For several servers use S3 or similar; for production put the API behind HTTPS and set `TRUST_PROXY`.

## Database (SQLite, 15 tables)

The file is `data/mo5tareb.db` (created on first start). The tables are in `src/db/index.js`:
users, documents, password_resets, listings, listing_photos, listing_drafts, saved_listings, contact_reveals, stays, reviews,
reports, roommate_requests, notifications, audit_log, support_messages.
The schema only runs `CREATE TABLE IF NOT EXISTS`, so after any schema change stop the server, delete `data/mo5tareb.db`
(this empties the database), then run `npm run seed` and `npm run create-admin` again.

## Tests

`npm test` runs `tests/core.test.js` (small pieces) and `tests/api.test.js` (the whole API: register, documents, admin approval,
listings, search, phone reveals, reports and auto-suspend, reviews and hiding, roommates, notifications, support, expiry, login lock).
