import { useEffect, useState } from "react";
import { History, Lock, ShieldCheck } from "lucide-react";
import { useApp } from "../context/AppContext";
import { api, errorMessage } from "../api";
import { useAsync } from "../hooks/useAsync";
import Button from "../components/Button";
import AdminNavbar from "./admin/AdminNavbar";
import StatCards from "./admin/StatCards";
import VerificationQueue from "./admin/VerificationQueue";
import DocumentReview from "./admin/DocumentReview";
import FlaggedReports from "./admin/FlaggedReports";
import ListingsQueue from "./admin/ListingsQueue";
import ReasonDialog from "./admin/ReasonDialog";
import AuditLog from "./admin/AuditLog";

// The administrator area. Only an account with the admin role gets in (the server checks it on every call too).
export default function Admin() {
  const { loggedIn, role, go } = useApp();
  const allowed = loggedIn && role === "admin";
  useEffect(() => {
    if (!loggedIn) go("login");
    else if (role !== "admin") go("landing");
  }, [loggedIn, role, go]);
  return allowed ? <AdminBody /> : null;
}

function AdminBody() {
  const { t, n, lang, fmtDate, fmtDateTime } = useApp();
  const a = t.admin;

  const [filter, setFilter] = useState("all"); // "all" | "student" | "national"
  const [selectedId, setSelectedId] = useState(null);
  const [dialog, setDialog] = useState(null); // { kind, item } while the reason pop-up is open
  const [auditOpen, setAuditOpen] = useState(false);
  const [version, setVersion] = useState(0); // goes up after every decision so the lists load again
  const [problem, setProblem] = useState("");

  // Everything the page shows comes from the server.
  const { data } = useAsync(async () => {
    const [stats, queue, reports, listings] = await Promise.all([
      api("/admin/stats"),
      api("/admin/verifications", { query: { status: "pending", kind: filter === "all" ? "" : filter, pageSize: 100 } }),
      api("/admin/reports"),
      api("/admin/listings", { lang, query: { status: "pending" } }),
    ]);
    return { stats, queue, reports, listings };
  }, [filter, version, lang]);
  const audit = useAsync(() => (auditOpen ? api("/admin/audit", { query: { limit: 100 } }).then((r) => r.items) : Promise.resolve([])), [auditOpen, version]);

  // Server rows -> the shapes the tables already know.
  const queueItems = (data?.queue.items ?? []).map((d) => ({
    id: d.id, name: d.user.name, role: d.user.role === "landowner" ? t.dashboard.roles.landowner : t.dashboard.roles.student,
    date: fmtDateTime(new Date(d.createdAt)), uploaded: fmtDate(new Date(d.createdAt)),
    doc: a.queue.filters[d.docKind], docKind: d.docKind, university: t.register.universities[d.user.university] ?? "",
    identityApproved: d.identityApproved, ai: d.ai, file: d.file.replace(/^\/api/, ""),
  }));
  const reasonLabel = Object.fromEntries(t.dialogs.report.reasons.map((r) => [r.id, r.label]));
  const reportItems = (data?.reports.items ?? []).map((g) => ({
    id: g.listingId, title: g.title, owner: `${g.owner.name} · ${t.dashboard.roles.landowner}`,
    tag: g.listingStatus === "suspended" ? a.reports.tags.suspended : g.count >= 4 ? a.reports.tags.high : g.otherReportedListings > 0 ? a.reports.tags.repeat : a.reports.tags.normal,
    count: g.count, reason: g.reasons.map((x) => reasonLabel[x.reason] ?? x.reason).join(" / "), latest: fmtDateTime(new Date(g.latest)),
    action: g.otherReportedListings > 0 ? "ban" : "suspend", // repeat offenders are banned, a first problem only suspends the listing
    evidence: g.evidence.map((e) => ({ when: fmtDateTime(new Date(e.date)), date: e.date, text: e.text })),
  }));
  const listingItems = data?.listings.items ?? [];

  const selected = queueItems.find((i) => i.id === selectedId) ?? queueItems[0];
  const pending = data?.stats.pendingVerifications ?? 0;
  const stats = data
    ? [n(pending), n(data.stats.reportedListings), n(data.stats.verifiedUsers), data.stats.avgReviewHours == null ? "—" : `${n(data.stats.avgReviewHours)}${a.hoursUnit}`]
    : ["…", "…", "…", "…"];

  // One place that runs a decision, shows a problem if it fails, and reloads the lists.
  const run = async (call) => {
    setProblem("");
    try { await call(); setVersion((v) => v + 1); } catch (err) { setProblem(errorMessage(err, t)); }
  };
  const post = (path, body) => api(path, { method: "POST", body });

  const approve = (item) => run(() => post(`/admin/documents/${item.id}/approve`));
  const dismiss = (item) => run(() => post(`/admin/reports/${encodeURIComponent(item.id)}/dismiss`));
  const approveListing = (item) => run(() => post(`/admin/listings/${encodeURIComponent(item.id)}/approve`));

  // Reject / suspend / ban all need a written reason first.
  const confirmReason = async (reason) => {
    const { kind, item } = dialog;
    const path = {
      reject: `/admin/documents/${item.id}/reject`,
      suspend: `/admin/reports/${encodeURIComponent(item.id)}/suspend`,
      ban: `/admin/reports/${encodeURIComponent(item.id)}/ban`,
      rejectListing: `/admin/listings/${encodeURIComponent(item.id)}/reject`,
    }[kind];
    setDialog(null);
    await run(() => post(path, { reason }));
  };

  const jump = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  const tabClass = (active) => `rounded-full border px-4 py-1.5 text-xs font-bold ${active ? "border-brand bg-brand text-white" : "border-slate-200 bg-white text-brand"}`;

  return (
    <div className="min-h-screen bg-mist">
      <AdminNavbar onAudit={() => setAuditOpen(true)} />

      <main className="mx-auto max-w-6xl space-y-6 px-5 py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand"><ShieldCheck size={13} /> {a.badge}</span>
            <h1 className="mt-4 text-3xl font-extrabold md:text-4xl">{a.title}</h1>
            <p className="mt-2 text-sm text-slate-500">{a.sub}</p>
          </div>
          <Button variant="outline" icon={History} onClick={() => setAuditOpen(true)}>{a.auditBtn}</Button>
        </div>

        {problem && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{problem}</p>}

        <StatCards values={stats} />

        <div className="flex flex-wrap gap-2">
          <button type="button" className={tabClass(true)} onClick={() => jump("queue")}>{a.tabs.verifications} · {n(pending)}</button>
          <button type="button" className={tabClass(false)} onClick={() => jump("reports")}>{a.tabs.reports} · {n(reportItems.length)}</button>
          <button type="button" className={tabClass(false)} onClick={() => jump("listings-queue")}>{a.tabs.listings} · {n(listingItems.length)}</button>
        </div>

        <VerificationQueue
          items={queueItems}
          totalPending={pending}
          filter={filter}
          onFilter={setFilter}
          selectedId={selected?.id}
          onSelect={setSelectedId}
          decisions={{}}
          onApprove={approve}
          onReject={(item) => setDialog({ kind: "reject", item })}
        />

        {selected && <DocumentReview key={selected.id} item={selected} decision={undefined} onApprove={approve} onReject={(item) => setDialog({ kind: "reject", item })} />}

        <FlaggedReports items={reportItems} onModerate={(kind, item) => setDialog({ kind, item })} onDismiss={dismiss} />

        <ListingsQueue items={listingItems} onApprove={approveListing} onReject={(item) => setDialog({ kind: "rejectListing", item })} />

        <p className="flex items-start gap-2 rounded-xl bg-brand-soft p-4 text-xs leading-6 text-brand">
          <Lock size={14} className="mt-1 shrink-0" /> {a.footerNote}
        </p>
      </main>

      {dialog && (
        <ReasonDialog kind={dialog.kind} subject={dialog.item.name ?? dialog.item.title} onCancel={() => setDialog(null)} onConfirm={confirmReason} />
      )}
      {auditOpen && <AuditLog entries={audit.data ?? []} onClose={() => setAuditOpen(false)} />}
    </div>
  );
}
