import { useState } from "react";
import { ArrowRight, KeyRound, Mail } from "lucide-react";
import { useApp } from "../context/AppContext";
import { isEmail, isStrongPassword } from "../utils/validators";
import { ApiError, api, errorMessage } from "../api";
import PasswordInput from "../components/PasswordInput";
import PageShell from "../components/PageShell";
import Input from "../components/Input";
import Button from "../components/Button";

// The email link looks like  http://localhost:5173/?reset=<token>.  When the token is there, this page asks for the new password.
const resetToken = () => new URLSearchParams(window.location.search).get("reset");

export default function ForgotPassword() {
  const token = resetToken();
  return token ? <ResetForm token={token} /> : <RequestForm />;
}

function ResetForm({ token }) {
  const { t, go } = useApp();
  const f = t.forgot;
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (!isStrongPassword(password)) found.password = t.errors.passRule;
    if (!confirm || confirm !== password) found.confirm = t.errors.match;
    setErrors(found);
    setProblem("");
    if (Object.keys(found).length) return;
    try {
      await api("/auth/reset-password", { method: "POST", body: { token, password } });
      window.history.replaceState(null, "", window.location.pathname); // remove the token from the address bar
      setDone(true);
    } catch (err) {
      setProblem(err instanceof ApiError && err.code === "invalid_token" ? f.resetInvalid : errorMessage(err, t));
    }
  };

  return (
    <PageShell>
      <div className="mx-auto max-w-md px-5 py-12 lg:py-16">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 md:p-8">
          <span className="grid size-12 place-items-center rounded-xl bg-brand-soft text-brand"><KeyRound size={22} /></span>
          <h1 className="mt-5 text-3xl font-extrabold">{f.resetTitle}</h1>
          {done ? (
            <>
              <p className="mt-2 text-sm leading-7 text-emerald-700">{f.resetDone}</p>
              <Button className="mt-6 h-12 w-full" onClick={() => go("login")}>{f.back}</Button>
            </>
          ) : (
            <form onSubmit={submit} noValidate className="mt-6 space-y-4">
              <PasswordInput label={f.newPassword} autoComplete="new-password" value={password} error={errors.password} onChange={(e) => setPassword(e.target.value)} />
              <PasswordInput label={f.confirmPassword} autoComplete="new-password" value={confirm} error={errors.confirm} onChange={(e) => setConfirm(e.target.value)} />
              {problem && <p role="alert" className="text-sm font-semibold text-red-600">{problem}</p>}
              <Button type="submit" className="h-12 w-full">{f.resetSubmit}</Button>
            </form>
          )}
        </div>
      </div>
    </PageShell>
  );
}

function RequestForm() {
  const { t, go } = useApp();
  const f = t.forgot;
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  // The server always answers "sent", so nobody can find out which emails have accounts.
  const submit = async (e) => {
    e.preventDefault();
    if (!isEmail(email)) return setError(t.errors.email);
    setError("");
    try {
      await api("/auth/forgot-password", { method: "POST", body: { email: email.trim() } });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err, t));
    }
  };

  return (
    <PageShell>
      <div className="mx-auto max-w-md px-5 py-12 lg:py-16">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 md:p-8">
          <span className="grid size-12 place-items-center rounded-xl bg-brand-soft text-brand"><KeyRound size={22} /></span>
          <h1 className="mt-5 text-3xl font-extrabold">{f.title}</h1>
          <p className="mt-2 text-sm leading-7 text-slate-500">{f.sub}</p>

          <form onSubmit={submit} noValidate className="mt-6 space-y-4">
            <Input label={f.email} icon={Mail} type="email" autoComplete="email" placeholder={f.emailPh} value={email} error={error} onChange={(e) => { setEmail(e.target.value); setSent(false); }} />
            <Button type="submit" disabled={sent} className="h-12 w-full disabled:bg-emerald-600">{sent ? f.sent : f.submit}</Button>
          </form>

          <div className="mt-5 rounded-2xl bg-brand-soft p-4">
            <p className="flex items-center gap-2 text-sm font-bold text-brand"><Mail size={16} /> {f.infoTitle}</p>
            <p className="mt-1.5 text-xs leading-6 text-slate-600">{f.infoText}</p>
          </div>

          <div className="mt-6 border-t border-slate-200 pt-5 text-center">
            <button type="button" onClick={() => go("login")} className="inline-flex items-center gap-2 text-sm font-bold text-brand hover:underline">
              {f.back} <ArrowRight size={15} className="ltr:-scale-x-100" />
            </button>
            <p className="mt-3 text-xs text-slate-500">{f.help}</p>
          </div>
        </div>
      </div>
    </PageShell>
  );
}
