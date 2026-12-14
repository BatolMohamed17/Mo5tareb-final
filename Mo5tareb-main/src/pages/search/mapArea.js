// "Search this area": which homes are inside the part of the map you can see.
// area = [south, west, north, east] (latitudes and longitudes). A home without coordinates is only shown for the whole map.
export const inArea = (home, area) => {
  if (!area) return true;
  if (home.lat == null || home.lng == null) return false;
  const [south, west, north, east] = area;
  return home.lat >= south && home.lat <= north && home.lng >= west && home.lng <= east;
};
