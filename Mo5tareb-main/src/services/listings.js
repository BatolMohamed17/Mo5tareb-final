// Everything the pages ask about homes goes through this file. It calls the Node.js backend (see ../api.js).
// Every call takes the current language so the server sends the title / description in that language.
import { api } from "../api";
import { BUDGET } from "../data/listings";

// What the filters start with: the first university, the full budget range, nothing else chosen.
export const DEFAULT_FILTERS = {
  uni: 5, // position in t.register.universities (5 = Capital University, the default)
  min: BUDGET.min,
  max: BUDGET.max,
  gender: "", // "" = any, or "women" | "men" | "any"(mixed homes)
  room: "", // "" = any, or "private" | "shared" | "entire"
  amenities: [], // ids from AMENITY_IDS; a home must have ALL of them
  verifiedOnly: false, // only homes whose landlord is identity-verified
  area: null, // null = whole map, otherwise [south, west, north, east] of the map part the student pressed "Search this area" on
};

// Homes that match the filters, then the chosen sort ("price" = cheapest first, "newest").
// Returns { items, total }. "Load more" in the page shows more of the items we already have (up to 50).
export const searchListings = (filters, sort, lang) =>
  api("/listings", {
    lang,
    query: {
      uni: filters.uni, min: filters.min, max: filters.max, gender: filters.gender, room: filters.room,
      amenities: filters.amenities, verified: filters.verifiedOnly, sort, pageSize: 50,
    },
  });

export const getListing = (id, lang) => api(`/listings/${encodeURIComponent(id)}`, { lang }).then((r) => r.listing);
export const getFeatured = (lang) => api("/listings/featured", { lang }).then((r) => r.items);

// The landlord's phone number. Only a verified student gets it, and only when "Reveal" is pressed.
export const revealContact = (id) => api(`/listings/${encodeURIComponent(id)}/reveal-contact`, { method: "POST" }).then((r) => r.phone);

export const reportListing = (id, reason, details) => api(`/listings/${encodeURIComponent(id)}/reports`, { method: "POST", body: { reason, details } });
