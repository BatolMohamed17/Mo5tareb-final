import { MessageCircle, ShieldCheck } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { fill } from "../../utils/format";
import Button from "../../components/Button";
import PersonAvatar from "../../components/PersonAvatar";

// The big card at the top: photo, name, badges, headline and the main button.
// For a student it also shows the roommate-request state:
//   nothing yet -> "Connect" | I sent it -> "Request sent" | I received it -> Accept / Decline | accepted -> phone + WhatsApp
export default function ProfileTop({ subject, sent, onConnect, answer, answerError, onReply }) {
  const { t, go } = useApp();
  const pp = t.publicProfile;
  const isOwner = subject.role === "landowner";

  // One simple "state" for the request, mixing what the server said with what I just did on this page.
  const req = subject.request;
  const status = answer?.status ?? (sent ? "pending" : req?.status ?? "none");
  const direction = answer ? "received" : sent ? "sent" : req?.direction;
  const phone = answer?.phone ?? subject.phone;

  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-5">
        <div className="flex min-w-0 items-center gap-5">
          <PersonAvatar src={subject.avatar} name={subject.name} className="size-24 text-3xl" />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-extrabold">{subject.name}</h1>
            <div className="mt-2 flex flex-wrap gap-2">
              {subject.verified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                  <ShieldCheck size={12} /> {pp.badges.identity}
                </span>
              )}
              <span className="rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-bold text-brand">
                {isOwner ? pp.badges.owner : pp.badges.student}
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-600">{subject.headline}</p>
          </div>
        </div>

        {subject.own ? (
          <Button variant="outline" onClick={() => go("dashboard")}>{pp.actions.edit}</Button>
        ) : (
          !isOwner && status === "none" && <Button onClick={onConnect}>{pp.actions.connect}</Button>
        )}
        {!subject.own && !isOwner && status === "pending" && direction === "sent" && <Button disabled>{pp.actions.sent}</Button>}
        {!subject.own && !isOwner && status === "pending" && direction === "received" && (
          <div className="flex gap-3">
            <Button onClick={() => onReply("accepted")}>{pp.actions.accept}</Button>
            <Button variant="outline" onClick={() => onReply("declined")}>{pp.actions.decline}</Button>
          </div>
        )}
        {!subject.own && !isOwner && status === "declined" && <Button disabled>{pp.actions.declined}</Button>}
      </div>

      {/* A short sentence under the card header that says what is going on. */}
      {!subject.own && !isOwner && status !== "none" && (
        <div className="mt-5 rounded-2xl bg-brand-soft p-4 text-sm leading-7 text-slate-700">
          {status === "pending" && direction === "received" && <p>{fill(pp.request.incoming, { name: subject.name })}</p>}
          {status === "pending" && direction === "sent" && <p>{pp.request.waiting}</p>}
          {status === "declined" && <p>{pp.request.declined}</p>}
          {status === "accepted" && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p>
                {pp.request.accepted}
                {phone && <span className="mt-1 block font-bold" dir="ltr">{pp.request.phone}: {phone}</span>}
              </p>
              {phone && (
                <a href={`https://wa.me/${phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700">
                  <MessageCircle size={16} /> {pp.request.whatsapp}
                </a>
              )}
            </div>
          )}
          {answerError && <p role="alert" className="mt-2 font-semibold text-red-700">{pp.request.error}</p>}
        </div>
      )}
    </div>
  );
}
