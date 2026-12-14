import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed, RefreshCw, X } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { CAMPUS_POINTS, DEFAULT_CENTER } from "../../data/campuses";
import Button from "../../components/Button";
import Photo from "../../components/Photo";

const START_ZOOM = 14;

// A real map (Leaflet + OpenStreetMap, free, no key needed). The pins are the homes' approximate places.
//  homes = the homes to pin (with words, lat and lng), uni = university position, selectedId / hoveredId = highlighted pins,
//  onSelect(id | null), onSearchArea([south, west, north, east]) = the "Search this area" button.
// The map is drawn by Leaflet (not by React), so the effects below add and remove the pins by hand.
export default function MapPanel({ homes, uni, selectedId, hoveredId, onSelect, onSearchArea }) {
  const { t, lang, money } = useApp();
  const m = t.searchPage.map;
  const box = useRef(null); // the <div> Leaflet draws into
  const map = useRef(null); // the Leaflet map
  const pins = useRef(null); // the layer that holds the home pins
  const campusPin = useRef(null);
  const fittedFor = useRef(null); // the university the map was last zoomed to
  const onSelectRef = useRef(onSelect); // always the newest callback (the Leaflet events live longer than one render)
  onSelectRef.current = onSelect;

  const campus = CAMPUS_POINTS[uni] ?? DEFAULT_CENTER;
  const selected = homes.find((h) => h.id === selectedId);

  // 1. Create the map once.
  useEffect(() => {
    const leaflet = L.map(box.current, { scrollWheelZoom: true }).setView(campus, START_ZOOM);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    }).addTo(leaflet);
    pins.current = L.layerGroup().addTo(leaflet);
    campusPin.current = L.layerGroup().addTo(leaflet);
    leaflet.on("click", () => onSelectRef.current(null)); // a click on the empty map closes the small card
    map.current = leaflet;
    // The map box is hidden while the phone shows the list tab: tell Leaflet when its size changes.
    const watcher = new ResizeObserver(() => leaflet.invalidateSize());
    watcher.observe(box.current);
    return () => { watcher.disconnect(); leaflet.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. A new university: move to its campus and draw the campus label.
  useEffect(() => {
    if (!map.current) return;
    fittedFor.current = null;
    map.current.setView(campus, START_ZOOM);
    campusPin.current.clearLayers();
    L.marker(campus, {
      interactive: false,
      icon: L.divIcon({ className: "mo-icon", iconSize: [0, 0], html: `<span class="mo-campus">🎓 ${escapeHtml(t.register.universities[uni] ?? "")}</span>` }),
    }).addTo(campusPin.current);
  }, [uni, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  // 3. Draw one price pin per home. The picked / hovered one is purple.
  useEffect(() => {
    if (!map.current) return;
    pins.current.clearLayers();
    const points = [];
    homes.forEach((h) => {
      if (h.lat == null || h.lng == null) return; // a home without coordinates has no pin
      const active = h.id === selectedId || h.id === hoveredId;
      points.push([h.lat, h.lng]);
      L.marker([h.lat, h.lng], {
        title: `${money(h.price)} · ${h.title}`,
        zIndexOffset: active ? 1000 : 0,
        icon: L.divIcon({ className: "mo-icon", iconSize: [0, 0], html: `<span class="mo-pin${active ? " mo-pin-active" : ""}">${escapeHtml(money(h.price))}</span>` }),
      }).on("click", () => onSelectRef.current(h.id)).addTo(pins.current);
    });
    // The first time homes arrive for a university, zoom so that they all fit.
    if (points.length > 0 && fittedFor.current !== uni) {
      fittedFor.current = uni;
      map.current.fitBounds(L.latLngBounds([...points, campus]), { padding: [40, 40], maxZoom: 15 });
    }
  }, [homes, selectedId, hoveredId, money]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pointing at a home in the list (mouse or one tap) moves the map to it.
  useEffect(() => {
    const home = homes.find((h) => h.id === hoveredId);
    if (!map.current || home?.lat == null) return undefined;
    // A short wait, so the map does not jump around while the mouse passes over the list.
    const timer = setTimeout(() => map.current?.setView([home.lat, home.lng], Math.max(map.current.getZoom(), 15), { animate: true }), 150);
    return () => clearTimeout(timer);
  }, [hoveredId]); // eslint-disable-line react-hooks/exhaustive-deps

  const searchHere = () => {
    const b = map.current.getBounds();
    onSearchArea([b.getSouth(), b.getWest(), b.getNorth(), b.getEast()]);
  };
  const recenter = () => { map.current.setView(campus, START_ZOOM); onSelect(null); };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold">{m.title}</h2>
        <button type="button" onClick={searchHere} className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1.5 text-[11px] font-bold text-brand hover:bg-brand/10">
          <RefreshCw size={12} /> {m.searchArea}
        </button>
      </div>

      {/* dir="ltr": a map is not mirrored in Arabic, left stays left. */}
      <div dir="ltr" className="relative isolate h-[34vh] min-h-56 overflow-hidden rounded-3xl border border-slate-200 lg:h-[calc(100vh-11rem)] lg:min-h-96">
        <div ref={box} className="absolute inset-0" />

        <button type="button" aria-label={m.recenter} onClick={recenter} className="absolute right-3 top-3 z-[1000] grid size-9 place-items-center rounded-lg bg-white text-ink shadow hover:text-brand">
          <LocateFixed size={16} />
        </button>

        {selected && (
          <div className="absolute inset-x-3 bottom-8 z-[1000] flex items-center gap-3 rounded-2xl bg-white p-3 shadow-xl" dir={lang === "ar" ? "rtl" : "ltr"}>
            <Photo src={selected.photoUrls[0]} alt={selected.title} className="size-16 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{selected.title}</p>
              <p className="truncate text-[11px] text-slate-500">{selected.area} · {selected.typeLabel}</p>
              <p className="text-sm font-extrabold text-brand">{money(selected.price)} <span className="text-[11px] font-normal text-slate-400">{t.featured.perMonth}</span></p>
            </div>
            <Button className="shrink-0 px-3 py-2 text-xs" onClick={() => selected.open()}>{m.view}</Button>
            <button type="button" aria-label={m.close} onClick={() => onSelect(null)} className="absolute end-1.5 top-1.5 rounded-full p-1 text-slate-400 hover:bg-slate-100"><X size={14} /></button>
          </div>
        )}
      </div>
      <p className="mt-3 hidden text-xs text-slate-500 lg:block">{m.hint}</p>
    </div>
  );
}

// The pin text is put into HTML, so special characters are made safe first.
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
