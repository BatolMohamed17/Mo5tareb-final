import { useApp } from "../../context/AppContext";
import ListingCard from "../../components/ListingCard";
import { cardItem } from "../../utils/listingView";

// For landowners: the places they currently offer. listings = their active homes from GET /api/landlords/:id.
export default function ListingsSection({ listings }) {
  const { t, n } = useApp();
  const l = t.publicProfile.listings;
  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-6">
      <h2 className="text-xl font-extrabold">{l.title}</h2>
      <p className="mb-5 mt-1 text-sm text-slate-500">{l.sub}</p>
      <div className="grid gap-5 md:grid-cols-2">
        {listings.map((h) => <ListingCard key={h.id} item={cardItem(t, n, h)} />)}
      </div>
    </section>
  );
}
