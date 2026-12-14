// The map on one home's page: Google Maps in a frame, with a pin on the home's approximate place.
// It needs no key and no extra package. The link under it opens the same place in the full Google Maps.
//  point = [lat, lng], lang = "ar" | "en", label = accessible description, linkText = text of the link
import { ExternalLink } from "lucide-react";

export default function HomeMap({ point, lang, label, linkText }) {
  const place = `${point[0]},${point[1]}`;
  return (
    <div className="mt-4">
      <iframe
        title={label}
        src={`https://maps.google.com/maps?q=${place}&z=16&hl=${lang}&output=embed`}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        className="h-80 w-full rounded-2xl border border-slate-200"
      />
      <a href={`https://www.google.com/maps/search/?api=1&query=${place}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-brand hover:underline">
        <ExternalLink size={13} /> {linkText}
      </a>
    </div>
  );
}
