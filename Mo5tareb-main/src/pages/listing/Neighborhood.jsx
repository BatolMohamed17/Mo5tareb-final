import { useApp } from "../../context/AppContext";
import { fill } from "../../utils/format";
import HomeMap from "../../components/HomeMap";

// "Know your neighborhood": the address, a map with a pin (approximate place) and walking times.
// The exact building is never shown (it is shared after the student connects).
export default function Neighborhood({ home }) {
  const { t, n, lang } = useApp();
  const p = t.listingPage.neighborhood;
  // Homes added by landlords may not have a nearest stop or shop yet: only show what we know.
  const near = [
    fill(p.walkTo, { uni: home.university, min: n(home.walk) }),
    home.stop && home.metro ? fill(p.stopWalk, { stop: home.stop, min: n(home.metro) }) : null,
    home.shop ? fill(p.shop, { min: n(home.shop) }) : null,
  ].filter(Boolean);

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-6">
      <h2 className="text-xl font-extrabold">{p.title}</h2>
      <p className="mt-3 text-sm leading-7 text-slate-600">{home.address}</p>

      {home.lat != null && home.lng != null && (
        <HomeMap point={[home.lat, home.lng]} lang={lang} label={p.mapLabel} linkText={p.openMaps} />
      )}

      <ul className="mt-4 grid gap-2 text-xs text-slate-600 sm:grid-cols-3">
        {near.map((line) => <li key={line}>{line}</li>)}
      </ul>
      <p className="mt-4 text-[11px] text-slate-500">{p.note}</p>
    </section>
  );
}
