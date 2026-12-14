import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CAMPUS_POINTS, DEFAULT_CENTER } from "../../data/campuses";

// A map the landowner clicks to mark where the home is. It starts at the chosen university.
//  lat, lng = the chosen place as text ("" = not chosen yet), uni = university position, onPick(lat, lng)
export default function LocationPicker({ lat, lng, uni, label, hint, error, onPick }) {
  const box = useRef(null);
  const map = useRef(null);
  const pin = useRef(null);
  const onPickRef = useRef(onPick); // always the newest callback (the click event lives longer than one render)
  onPickRef.current = onPick;

  // 1. Create the map once.
  useEffect(() => {
    const leaflet = L.map(box.current).setView(DEFAULT_CENTER, 15);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    }).addTo(leaflet);
    leaflet.on("click", (e) => onPickRef.current(e.latlng.lat.toFixed(5), e.latlng.lng.toFixed(5)));
    map.current = leaflet;
    return () => { leaflet.remove(); map.current = null; pin.current = null; };
  }, []);

  // 2. Another university: show its area (only while no place is chosen yet).
  useEffect(() => {
    if (!lat) map.current?.setView(CAMPUS_POINTS[uni] ?? DEFAULT_CENTER, 15);
  }, [uni]); // eslint-disable-line react-hooks/exhaustive-deps

  // 3. Draw the chosen place (also when a saved draft brings it back).
  useEffect(() => {
    if (!map.current) return;
    pin.current?.remove();
    pin.current = null;
    if (!lat || !lng) return;
    const point = [Number(lat), Number(lng)];
    pin.current = L.circleMarker(point, { radius: 10, color: "#ffffff", weight: 3, fillColor: "#551abb", fillOpacity: 1 }).addTo(map.current);
    if (!map.current.getBounds().contains(point)) map.current.setView(point, 16);
  }, [lat, lng]);

  return (
    <div>
      <p className="mb-1.5 text-sm font-bold">{label} <span className="text-brand">*</span></p>
      <p className="mb-2 text-xs text-slate-500">{hint}</p>
      {/* dir="ltr": a map is not mirrored in Arabic. isolate: the map stays under pop-ups and the top bar. */}
      <div dir="ltr" ref={box} className={`isolate h-72 overflow-hidden rounded-2xl border ${error ? "border-red-400" : "border-slate-200"}`} />
      {error && <p data-error className="mt-1.5 text-xs font-semibold text-red-600">{error}</p>}
    </div>
  );
}
