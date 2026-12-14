import { Check, FileText, X } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiFile } from "../../api";
import { areaOf } from "../../utils/listingView";
import Button from "../../components/Button";

// New listings waiting for approval. An approved listing becomes visible to students for 30 days.
export default function ListingsQueue({ items, onApprove, onReject }) {
  const { t, n, money } = useApp();
  const q = t.admin.listingsQueue;

  // The ownership document is private: it is downloaded with the admin's login, then opened in a new tab.
  const openDoc = async (item) => {
    try { window.open((await apiFile(item.ownershipDoc.replace(/^\/api/, ""))).url, "_blank", "noopener"); } catch { /* the file is missing: nothing to open */ }
  };

  return (
    <section id="listings-queue" className="scroll-mt-32 rounded-2xl border border-slate-200 bg-white p-5 md:p-7">
      <h2 className="text-2xl font-extrabold">{q.title} · {n(items.length)}</h2>
      <p className="mt-2 text-sm text-slate-500">{q.sub}</p>
      <div className="mt-4 space-y-3">
        {items.length === 0 && <p className="rounded-xl bg-mist p-6 text-center text-sm text-slate-500">{q.empty}</p>}
        {items.map((it) => (
          <div key={it.id} className="grid gap-4 rounded-xl border border-slate-200 p-4 md:grid-cols-[1.6fr_1fr_auto] md:items-center">
            <div>
              <p className="font-bold">{it.title}</p>
              <p className="mt-1 text-xs text-slate-500">{areaOf(t, it)} · {t.search.rooms[{ private: 0, shared: 1, entire: 2 }[it.room]]} · {money(it.price)}</p>
              <p className="mt-2 text-xs text-slate-500">{it.ownerName} · {it.ownerVerified ? q.ownerVerified : q.ownerNotVerified}</p>
              <p className="mt-2 line-clamp-2 text-xs leading-6 text-slate-600">{it.desc}</p>
              <p className="mt-1 text-xs text-slate-500">{it.privateAddress}</p>
            </div>
            <div className="space-y-2 text-xs">
              <p className="text-slate-500">{n(it.photos.length)} {q.photos}</p>
              {it.hasOwnershipDoc && <Button variant="outline" icon={FileText} className="py-2 text-xs" onClick={() => openDoc(it)}>{q.viewDoc}</Button>}
            </div>
            <div className="flex gap-2 md:flex-col">
              <Button icon={Check} className="flex-1 py-2.5" onClick={() => onApprove(it)}>{q.approve}</Button>
              <Button variant="danger" icon={X} className="flex-1 py-2.5" onClick={() => onReject(it)}>{q.reject}</Button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
