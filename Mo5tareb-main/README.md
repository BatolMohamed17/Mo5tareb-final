# Mo5tareb (مغترب)

Student housing and roommate site for Egypt. Default university: Capital University (جامعة العاصمة), Helwan.

Run it:

    npm install
    npm run dev

Then open the address it prints (usually http://localhost:5173). The backend must be running too (see below).

Structure

    src/i18n/translations.js   all Arabic + English text (other pages have their own file in src/i18n/)
    src/context/AppContext.jsx language, current page, go("page")
    src/pages/                 one file per page (landing/ holds home sections)
    src/components/            reusable pieces (Button, Input, Navbar, HomeMap ...)
    src/data/campuses.js       where each campus is on the map (latitude, longitude)
    public/images/             your photos (see README.txt inside)

## The map

The Search page and the listing page use a real map: Leaflet + OpenStreetMap (free, no key). The map tiles come from the
internet, so the map is blank without a connection. Homes only show an approximate place (a pin on Search, a soft circle on the listing page).
The campus position of Capital University is in `src/data/campuses.js` (number 5). Change it there if the pin is not on the faculty.

## Backend (Node.js)

The site talks to the API in `mo5tareb-backend`. Start both:

```bash
# terminal 1
cd mo5tareb-backend && npm run dev        # http://localhost:4000
# terminal 2
cd Mo5tareb-main && npm run dev           # http://localhost:5173  (vite.config.js forwards /api and /uploads to port 4000)
```

All calls are in `src/api.js` and the pages. For production set `VITE_API_URL` to the API address.
Admin: log in with the account made by `npm run create-admin`; the admin panel opens by itself.
