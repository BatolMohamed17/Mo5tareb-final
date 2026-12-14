import { useState } from "react";
import { useApp } from "../context/AppContext";
import { fill } from "../utils/format";
import { ApiError, api, errorMessage } from "../api";
import { useAsync } from "../hooks/useAsync";
import PageFrame from "../components/PageFrame";
import Filters from "./roommates/Filters";
import PersonCard from "./roommates/PersonCard";
import { ShieldCheck } from "lucide-react";
import Button from "../components/Button";

// What the filters start with: nothing chosen, so everyone is shown.
const NO_FILTERS = { university: "", budget: "", group: "", options: [] };

// Roommates page: filters on one side, the students that match on the other.
export default function Roommates() {
  return (
    <PageFrame>
      <RoommatesBody />
    </PageFrame>
  );
}

function RoommatesBody() {
  const { t, n, loggedIn, role, verified, go, lang } = useApp();
  const r = t.roommatesPage;
  const [filters, setFilters] = useState(NO_FILTERS);
  const [requests, setRequests] = useState({}); // student id -> { status, direction } for every request between you and them
  const [problem, setProblem] = useState("");
  const allowed = loggedIn && role === "student" && verified; // the server enforces this too

  // The server filters the students (university, budget "up to", group, lifestyle chips that must ALL match).
  const { data, loading, error } = useAsync(
    () => (allowed
      ? api("/students", { lang, query: { uni: filters.university, budget: filters.budget, group: filters.group, options: filters.options, pageSize: 50 } })
      : Promise.resolve({ items: [] })),
    [allowed, lang, filters.university, filters.budget, filters.group, filters.options.join()],
  );
  const shown = data?.items ?? [];

  // Requests that already exist (sent or received) change the button on each card.
  useAsync(
    () => (allowed ? api("/me/requests").then((x) => setRequests(Object.fromEntries(x.items.map((q) => [q.other.id, { status: q.status, direction: q.direction }])))) : Promise.resolve()),
    [allowed],
  );

  const connect = async (id) => {
    setProblem("");
    try {
      await api(`/students/${id}/requests`, { method: "POST" });
      setRequests((m) => ({ ...m, [id]: { status: "pending", direction: "sent" } }));
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setRequests((m) => ({ ...m, [id]: m[id] ?? { status: "pending", direction: "sent" } }));
      else setProblem(errorMessage(err, t));
    }
  };

  // Not allowed to see students yet: say why and what to do.
  if (!allowed) {
    const g = !loggedIn ? r.gate.visitor : role !== "student" ? r.gate.owner : r.gate.locked;
    return (
      <div className="mx-auto max-w-lg px-5 py-20 text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-brand-soft text-brand"><ShieldCheck size={26} /></span>
        <h1 className="mt-5 text-2xl font-extrabold">{g.title}</h1>
        <p className="mt-2 text-sm leading-7 text-slate-500">{g.text}</p>
        {g.button && <Button className="mt-6" onClick={() => go(!loggedIn ? "login" : "dashboard")}>{g.button}</Button>}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 lg:py-10">
      <p className="text-xs font-bold text-brand">{r.eyebrow}</p>
      <h1 className="mt-1 text-3xl font-extrabold md:text-4xl">{r.title}</h1>
      <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-500">{r.sub}</p>

      <div className="mt-8 grid gap-6 lg:grid-cols-[280px_1fr]">
        <Filters filters={filters} onChange={setFilters} onReset={() => setFilters(NO_FILTERS)} />

        <div className="min-w-0">
          <p className="mb-4 flex items-start gap-2.5 rounded-2xl bg-brand-soft p-4 text-xs leading-6 text-slate-600">
            <ShieldCheck size={16} className="mt-1 shrink-0 text-brand" />
            {r.safety}
          </p>
          {(error || problem) && <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{problem || r.gate.error}</p>}
          <p className="mb-4 text-sm font-bold" aria-live="polite">{loading && shown.length === 0 ? t.errors.loading : fill(r.count, { n: n(shown.length) })}</p>

          {shown.length > 0 || loading ? (
            <div className="grid gap-5 md:grid-cols-2">
              {shown.map((person) => (
                <PersonCard key={person.id} person={person} request={requests[person.id]} onConnect={() => connect(person.id)} />
              ))}
            </div>
          ) : (
            <div className="rounded-3xl border border-slate-200 bg-white px-6 py-12 text-center">
              <h2 className="text-lg font-extrabold">{r.empty.title}</h2>
              <p className="mb-5 mt-1 text-sm text-slate-500">{r.empty.text}</p>
              <Button variant="outline" onClick={() => setFilters(NO_FILTERS)}>{r.empty.reset}</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
