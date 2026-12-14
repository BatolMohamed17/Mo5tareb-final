import { ArrowRight } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { IMG } from "../../data/images";
import Photo from "../../components/Photo";

// One card per campus. u.uni is the university's position in t.register.universities; u.count is only shown when we know it.
export default function Campuses() {
  const { t, n, go } = useApp();
  const c = t.campus;
  return (
    <section className="bg-mist py-16">
      <div className="mx-auto max-w-6xl px-5">
        <p className="text-xs font-bold text-brand">{c.eyebrow}</p>
        <h2 className="mt-1 text-3xl font-extrabold">{c.title}</h2>
        <p className="mt-1 text-sm text-slate-500">{c.sub}</p>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {c.items.map((u) => (
            <button key={u.name} type="button" onClick={() => go("search", { uni: u.uni })} className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-start transition-shadow hover:shadow-md">
              <Photo src={IMG.campuses[u.uni]} alt={u.name} className="h-40 w-full" />
              <div className="flex items-end justify-between gap-2 p-4">
                <div>
                  <h3 className="font-bold">{u.name}</h3>
                  <p className="mt-1 text-xs text-slate-500">{u.area}</p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-brand">
                  {u.count ? `${n(u.count)} ${c.homes}` : null} <ArrowRight size={13} className="rtl:-scale-x-100" />
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
