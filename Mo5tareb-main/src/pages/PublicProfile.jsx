import { useState } from "react";
import { Eye } from "lucide-react";
import { useApp } from "../context/AppContext";
import { ApiError, api, errorMessage } from "../api";
import { useAsync } from "../hooks/useAsync";
import { fill } from "../utils/format";
import PageFrame from "../components/PageFrame";
import Button from "../components/Button";
import ProfileTop from "./publicProfile/ProfileTop";
import AboutCard from "./publicProfile/AboutCard";
import ListingsSection from "./publicProfile/ListingsSection";
import SideCards from "./publicProfile/SideCards";

// Public profile: what OTHER people see about someone.
//  From the dashboard ("View public profile")   -> your own profile, as a preview.
//  From the Roommates page (go("publicProfile", { personId })) -> that student's profile.
// Documents, phone numbers and addresses are never shown here.
export default function PublicProfile() {
  const { viewData, role, loggedIn } = useApp();
  // key makes React start fresh when you open a different profile (so the "request sent" state doesn't carry over)
  return (
    <PageFrame>
      <ProfileBody key={`${viewData?.personId ?? viewData?.landlordId ?? "me"}-${role}-${loggedIn}`} />
    </PageFrame>
  );
}

// Loads and builds one simple object ("subject") that the cards below can show:
// a landowner (opened from a listing), a student (opened from Roommates) or you (the dashboard preview).
function useSubject() {
  const { t, n, year, lang, role, viewData, user } = useApp();
  const pp = t.publicProfile;
  const monthYear = (date) => new Date(date).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { month: "long", year: "numeric" });

  const landlordId = viewData?.landlordId;
  const personId = viewData?.personId;

  return useAsync(async () => {
    if (landlordId) {
      const { landlord, listings } = await api(`/landlords/${landlordId}`, { lang });
      return {
        own: false, role: "landowner", verified: landlord.verified,
        name: landlord.name, avatar: landlord.img,
        headline: fill(t.listings.landlord.headline, { year: year(landlord.since) }),
        bio: landlord.bio, options: [],
        facts: [[t.listings.landlord.properties, n(landlord.properties)], [t.listings.landlord.since, year(landlord.since)]],
        listings,
      };
    }
    if (personId) {
      const { student: p, request } = await api(`/students/${personId}`, { lang });
      const university = t.register.universities[p.university];
      const yearLabel = t.dashboard.bio.years[p.year] ?? "";
      return {
        own: false, role: "student", verified: p.verified, id: p.id,
        name: p.name, avatar: p.img, headline: `${university} · ${yearLabel}`, bio: p.bio, options: p.options,
        facts: [
          [pp.facts.university, university], [pp.facts.year, yearLabel], [pp.facts.field, p.field], [pp.facts.city, p.city],
          [pp.facts.looking, pp.facts.group[p.group] ?? ""], [pp.facts.since, monthYear(p.since)],
        ],
        budget: p.budget, phone: p.phone, request,
      };
    }
    // Your own profile, as other people will see it.
    const university = t.register.universities[user.university] ?? "";
    const yearLabel = t.dashboard.bio.years[user.year ?? t.dashboard.bio.defaultYear];
    return {
      own: true, role, verified: user.verified,
      name: user.name, avatar: user.avatar,
      headline: role === "student" ? `${university} · ${yearLabel}` : t.dashboard.roles[role],
      bio: user.bio, options: user.options ?? [],
      facts: [
        ...(role === "student" ? [[pp.facts.university, university], [pp.facts.year, yearLabel]] : []),
        [pp.facts.since, monthYear(user.createdAt)],
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landlordId, personId, lang, user?.id]);
}

function ProfileBody() {
  const { t, go, loggedIn } = useApp();
  const pp = t.publicProfile;
  const { data: subject, loading, error } = useSubject();
  const [sent, setSent] = useState(false); // "request sent"
  const [answer, setAnswer] = useState(null); // my reply to a request I received: { status, phone }
  const [answerError, setAnswerError] = useState(false);

  // Visitors must log in first. The server only lets verified students send requests.
  const connect = async () => {
    if (!loggedIn) return go("login");
    try {
      await api(`/students/${subject.id}/requests`, { method: "POST" });
      setSent(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setSent(true);
      else if (err instanceof ApiError && err.code === "not_verified") go("dashboard");
    }
  };

  // The person who RECEIVED the request answers it here. After "accepted" the server shows the other student's phone.
  const reply = async (status) => {
    setAnswerError(false);
    try {
      await api(`/roommate-requests/${subject.request.id}`, { method: "PATCH", body: { status } });
      const fresh = await api(`/students/${subject.id}`);
      setAnswer({ status, phone: fresh.student.phone });
    } catch {
      setAnswerError(true);
    }
  };

  if (loading) return <p className="px-5 py-24 text-center text-sm text-slate-500">{t.errors.loading}</p>;
  if (error || !subject) {
    return (
      <div className="mx-auto max-w-md px-5 py-24 text-center">
        <p className="text-sm font-semibold text-slate-600">{errorMessage(error, t)}</p>
        <Button className="mt-5" onClick={() => go("landing")}>{t.nav.home}</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 lg:py-10">
      <nav aria-label={pp.crumbs.current} className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        {subject.own ? (
          <button type="button" onClick={() => go("dashboard")} className="font-semibold hover:text-brand">{pp.crumbs.account}</button>
        ) : (
          subject.role === "landowner" ? (
          <button type="button" onClick={() => go("search")} className="font-semibold hover:text-brand">{t.nav.housing}</button>
        ) : (
          <button type="button" onClick={() => go("roommates")} className="font-semibold hover:text-brand">{pp.crumbs.roommates}</button>
        )
        )}
        <span aria-hidden="true">/</span>
        <span className="font-bold text-ink">{subject.own ? pp.crumbs.current : subject.name}</span>
      </nav>

      {subject.own && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-soft p-4">
          <p className="flex items-center gap-2.5 text-xs font-semibold leading-6 text-slate-700">
            <Eye size={16} className="shrink-0 text-brand" />
            {pp.preview.text}
          </p>
          <Button variant="outline" className="py-2 text-xs" onClick={() => go("dashboard")}>{pp.preview.back}</Button>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0 space-y-6">
          <ProfileTop subject={subject} sent={sent} onConnect={connect} answer={answer} answerError={answerError} onReply={reply} />
          <AboutCard subject={subject} />
          {subject.role === "landowner" && <ListingsSection listings={subject.listings ?? []} />}
        </div>
        <SideCards subject={subject} />
      </div>
    </div>
  );
}
