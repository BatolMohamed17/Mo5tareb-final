import { useState } from "react";
import { Clock, Plus } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { fill } from "../../utils/format";
import { api, errorMessage } from "../../api";
import { useAsync } from "../../hooks/useAsync";
import { areaOf } from "../../utils/listingView";
import Button from "../../components/Button";

const ROOM = { private: 0, shared: 1, entire: 2 };
const BADGE = {
  pending: "bg-amber-100 text-amber-800",
  rejected: "bg-red-50 text-red-700",
  suspended: "bg-red-50 text-red-700",
  active: "bg-emerald-50 text-emerald-700",
  inactive: "bg-slate-100 text-slate-600",
  rented: "bg-brand-soft text-brand",
  expiring: "bg-amber-100 text-amber-800",
};

// "Listings Management" (landowners only): a table of your properties with one quick action per row.
export default function ListingsCard() {
  const { t, n, money, go, fmtDate, lang } = useApp();
  const l = t.dashboard.listings;
  const { data, loading, reload } = useAsync(() => api("/me/listings", { lang }).then((r) => r.items), [lang]);
  const [problem, setProblem] = useState("");

  // The server's status plus "expiring" (active but ending within a week) so the table can warn.
  const statusOf = (h) => (h.status === "active" && h.expiresAt && new Date(h.expiresAt) - Date.now() < 7 * 86400000 ? "expiring" : h.status === "expired" ? "inactive" : h.status);
  const items = (data ?? []).map((h) => ({ ...h, status: statusOf(h), sub: `${areaOf(t, h)} · ${t.search.rooms[ROOM[h.room]]}` }));
  const activeCount = items.filter((i) => i.status === "active" || i.status === "expiring").length;

  // Re-activate = a listing that was approved before goes live again for another 2 months.
  const reactivate = async (id) => {
    setProblem("");
    try { await api(`/listings/${encodeURIComponent(id)}/renew`, { method: "POST" }); reload(); } catch (err) { setProblem(errorMessage(err, t)); }
  };

  // One quick-action button per row, depending on the status.
  const action = (item) => {
    if (item.status === "active" || item.status === "expiring")
      return <p className="text-[11px] text-slate-500">{l.liveNote}</p>;
    if (item.status === "inactive")
      return <Button className="w-full py-2 text-xs" onClick={() => reactivate(item.id)}>{l.reactivate}</Button>;
    return <p className="text-[11px] text-slate-500">{item.status === "pending" ? l.pendingNote : l.needsFix}</p>;
  };

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-6">
      <h2 className="text-xl font-extrabold">{l.title}</h2>
      <p className="mb-4 mt-1 text-sm text-slate-500">{l.sub}</p>

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="rounded-full bg-brand-soft px-3 py-1.5 text-[11px] font-bold text-brand">
          {fill(l.summary, { n: n(items.length), a: n(activeCount) })}
        </span>
        <Button variant="outline" icon={Plus} className="py-2 text-xs" onClick={() => go("addListing")}>{l.add}</Button>
      </div>

      {/* The table scrolls sideways on small screens instead of squashing. */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-start text-sm">
          <thead>
            <tr className="bg-mist text-[11px] font-bold text-slate-500">
              {l.cols.map((c) => <th key={c} scope="col" className="px-3 py-3 text-start first:rounded-s-xl last:rounded-e-xl">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {!loading && items.length === 0 && <tr><td colSpan={5} className="px-3 py-8 text-center text-sm text-slate-500">{l.none}</td></tr>}
            {items.map((item) => (
              <tr key={item.id} className="border-b border-slate-100 last:border-0">
                <td className="px-3 py-4">
                  <p className="font-bold">{item.title}</p>
                  <p className="text-[11px] text-slate-500">{item.sub}</p>
                </td>
                <td className="px-3 py-4 font-extrabold">{money(item.price)}</td>
                <td className="px-3 py-4">
                  <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ${BADGE[item.status]}`}>{l.status[item.status]}</span>
                </td>
                <td className="px-3 py-4 text-xs text-slate-500">{item.expiresAt && item.status !== "pending" ? fmtDate(new Date(item.expiresAt)) : item.statusReason ?? "—"}</td>
                <td className="w-40 px-3 py-4">{action(item)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {problem && <p role="alert" className="mt-3 text-xs font-semibold text-red-600">{problem}</p>}
      <p className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800">
        <Clock size={14} className="mt-0.5 shrink-0" />
        {l.notice}
      </p>

    </section>
  );
}
