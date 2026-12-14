// Turns a home from the API into one object that also has the WORDS in the current language, so cards and pages can just show it.
// The server already sends title, headline, desc, area, address and stop in the chosen language.
import { fill } from "./format";

const ROOM_LABEL = { private: 0, shared: 1, entire: 2 }; // position in t.search.rooms

// Homes added through the Add Listing form have no ready-made area text: build it from the district and governorate they chose.
export function areaOf(t, l) {
  if (l.area) return l.area;
  const gov = t.addListing.location.places.find((p) => p.id === l.governorate);
  const district = gov?.districts.find((d) => d.id === l.district);
  return [district?.label, gov?.label].filter(Boolean).join("، ") || t.register.universities[l.uni];
}

export function listingView(t, n, listing) {
  const university = t.register.universities[listing.uni];
  const landlord = listing.landlord ?? {};
  return {
    ...listing,
    area: areaOf(t, listing),
    headline: listing.headline || listing.title,
    photoUrls: (listing.photos ?? []).map((p) => p.url), // the photos are { url, space } objects from the API
    university,
    typeLabel: t.search.rooms[ROOM_LABEL[listing.room]],
    genderLabel: t.listings.gender[listing.gender],
    distance: fill(t.listings.distance[listing.by], { min: n(listing.walk), uni: university }),
    verified: !!landlord.verified,
    landlordInfo: landlord, // { id, name, bio, verified, img, since, properties } (never a phone number)
  };
}

// The small object the shared ListingCard needs (landing page, landlord profile).
export const cardItem = (t, n, listing) => {
  const v = listingView(t, n, listing);
  return { id: v.id, title: v.title, area: v.area, type: v.typeLabel, distance: v.distance, price: v.price, gender: v.genderLabel, verified: v.verified, photo: v.photoUrls[0] };
};
