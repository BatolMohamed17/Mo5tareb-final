import { FileImage } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { useFileUrl } from "../../hooks/useFileUrl";

// The REAL uploaded document (admins only: the server checks the login on every download).
// large = bigger version used in the review panel and full-screen view.
export default function DocPreview({ item, large = false }) {
  const { t } = useApp();
  const d = t.admin.doc;
  const file = useFileUrl(item.file);

  if (file.loading) return <div className={`animate-pulse rounded-xl bg-mist ${large ? "h-80" : "h-24"}`} aria-label={t.errors.loading} />;
  if (file.failed) return <p className="rounded-xl bg-red-50 p-3 text-xs font-semibold text-red-700">{d.failed}</p>;

  if (file.mime === "application/pdf") {
    return large
      ? <iframe title={item.doc} src={file.url} className="h-[28rem] w-full rounded-xl border border-slate-200" />
      : (
        <a href={file.url} target="_blank" rel="noopener noreferrer" className="block rounded-xl bg-mist p-3">
          <FileImage size={16} className="text-brand" />
          <p className="mt-1.5 text-xs font-bold">{item.doc}</p>
          <p className="text-[10px] text-brand">PDF</p>
        </a>
      );
  }
  return (
    <a href={file.url} target="_blank" rel="noopener noreferrer" className="block">
      <img src={file.url} alt={item.doc} className={`w-full rounded-xl border border-slate-200 bg-mist object-contain ${large ? "max-h-[28rem]" : "h-24 object-cover"}`} />
    </a>
  );
}
