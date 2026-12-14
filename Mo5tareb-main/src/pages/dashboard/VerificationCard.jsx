import { useRef, useState } from "react";
import { CloudUpload, FileText } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { validateFile } from "../../utils/files";
import { fill } from "../../utils/format";
import { api, errorMessage } from "../../api";

const BADGE = { approved: "bg-emerald-50 text-emerald-700", pending: "bg-amber-100 text-amber-800", rejected: "bg-red-50 text-red-700" };

// "Profile Verification": your documents and their status. Click a document's box (or drop a file on it) to upload it.
// Students have two documents (National ID + Student ID). Landowners have only the National ID.
export default function VerificationCard() {
  const { t, role, user, fmtDate, updateProfile } = useApp();
  const v = t.dashboard.verification;
  const isStudent = role === "student";
  const keys = isStudent ? ["id", "student"] : ["id"];

  const docs = user.docs; // { id: { status, date, reason } | null, student: ... } from the server
  const target = useRef("id"); // which box was clicked, so the chosen file goes to that document
  const [dragging, setDragging] = useState(null); // box a file is being dragged over
  const [message, setMessage] = useState({ kind: "", text: "" });
  const inputRef = useRef(null);

  const upload = async (type, file) => {
    if (!file) return;
    const issue = validateFile(file, t);
    if (issue) return setMessage({ kind: "error", text: issue });
    const form = new FormData();
    form.append(type, file);
    try {
      // A new upload always goes back to "Pending review" and the admin team is told.
      const r = await api("/me/documents", { method: "POST", form });
      updateProfile(r.user);
      setMessage({ kind: "ok", text: v.upload.success });
    } catch (err) {
      setMessage({ kind: "error", text: err.fields?.[type] ? t.errors[err.fields[type]] ?? errorMessage(err, t) : errorMessage(err, t) });
    }
  };

  const choose = (key) => {
    target.current = key;
    inputRef.current?.click();
  };

  const noteFor = (key) => {
    const doc = docs[key];
    if (!doc) return v.notUploaded;
    const date = fmtDate(new Date(doc.date));
    if (doc.status === "pending") return fill(v.notes.pending, { date });
    if (doc.status === "rejected") return fill(v.notes.rejected, { date, reason: doc.reason ?? "" });
    return fill(key === "id" ? v.notes.approvedId : v.notes.approvedStudent, { date });
  };

  return (
    <section className="h-full rounded-3xl border border-slate-200 bg-white p-6">
      <h2 className="text-xl font-extrabold">{v.title}</h2>
      <p className="mb-5 mt-1 text-sm text-slate-500">{v.sub[role]}</p>

      <ul className="space-y-3">
        {keys.map((key) => {
          const locked = docs[key]?.status === "approved"; // an approved document cannot be replaced
          return (
            <li key={key}>
              <button
                type="button"
                disabled={locked}
                onClick={() => choose(key)}
                onDragOver={(e) => { e.preventDefault(); if (!locked) setDragging(key); }}
                onDragLeave={() => setDragging(null)}
                onDrop={(e) => { e.preventDefault(); setDragging(null); if (!locked) upload(key, e.dataTransfer.files[0]); }}
                className={`block w-full rounded-2xl border-2 p-4 text-start ${locked ? "border-transparent bg-mist" : "border-dashed border-brand/40 bg-brand-soft/60 hover:border-brand"} ${dragging === key ? "border-brand bg-brand-soft" : ""}`}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-sm font-extrabold">
                    <FileText size={16} className="text-brand" />
                    {v.docs[key]}
                  </span>
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${docs[key] ? BADGE[docs[key].status] : "bg-slate-100 text-slate-600"}`}>{docs[key] ? v.status[docs[key].status] : v.notUploaded}</span>
                </span>
                <span className="mt-1 block text-[11px] text-slate-500">{noteFor(key)}</span>
                {!locked && (
                  <span className="mt-2 flex items-center gap-1.5 text-xs font-bold text-brand">
                    <CloudUpload size={15} /> {docs[key] ? v.upload.replace : v.upload.add}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-[11px] text-slate-500">{v.upload.hint}</p>
      <input ref={inputRef} type="file" accept=".jpg,.jpeg,.png,.pdf" className="sr-only" onChange={(e) => { upload(target.current, e.target.files[0]); e.target.value = ""; }} />

      {message.text && (
        <p role="status" className={`mt-3 text-xs font-semibold ${message.kind === "error" ? "text-red-600" : "text-emerald-700"}`}>{message.text}</p>
      )}
      <p className="mt-4 text-center text-[11px] text-slate-500">{v.private}</p>
    </section>
  );
}
