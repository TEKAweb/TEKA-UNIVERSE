/**
 * Account recovery pages (v5):
 *   /reset-password?token=…  — choose a new password with a single-use link
 *   /verify-email?token=…    — confirm the email with a single-use link
 * The token only lives in the URL; it is sent to the API once and never stored.
 */

import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { useT, localizedError } from "@/i18n";
import { cn } from "@/lib/utils";

export default function RecoveryPage({ mode }: { mode: "reset" | "verify" }) {
  const t = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const emailVerified = useAuth((s) => s.user?.email_verified_at ?? null);

  /* verify mode: confirm as soon as the page opens with a token */
  useEffect(() => {
    if (mode !== "verify" || !token) return;
    let cancelled = false;
    setBusy(true);
    api.verifyEmail(token)
      .then(() => { if (!cancelled) setDone(true); })
      .catch((e) => { if (!cancelled) setError(localizedError(e as ApiError)); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [mode, token]);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) { setError(t("auth.reset.tooShort")); return; }
    if (password !== confirm) { setError(t("auth.reset.mismatch")); return; }
    setBusy(true);
    try {
      const result = await api.resetPassword(token, password);
      setDone(true);
      // the reset signs the user in: mirror that in the session
      const { setToken } = await import("@/lib/api");
      setToken(result.token);
      await useAuth.getState().refresh();
      setTimeout(() => navigate("/app"), 1200);
    } catch (err) {
      setError(localizedError(err as ApiError));
    } finally {
      setBusy(false);
    }
  };

  const title = mode === "reset" ? t("auth.reset.title") : t("auth.verify.title");
  const missing = !token && !done ? (mode === "reset" ? t("auth.reset.missing") : t("auth.verify.missing")) : null;

  return (
    <main className="grid min-h-screen place-items-center bg-bg p-6">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-e3">
        <p className="font-display text-xs font-semibold uppercase tracking-wider text-violet-soft">TEKA UNIVERSE</p>
        <h1 className="mt-2 font-display text-2xl font-semibold text-ink">{title}</h1>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{mode === "reset" ? t("auth.reset.body") : t("auth.verify.body")}</p>

        {done ? (
          <div role="status" className="mt-6 rounded-xl border border-success/40 bg-success/10 p-4 text-sm text-success">
            {mode === "reset" ? t("auth.reset.done") : (emailVerified ? t("auth.verify.done") : t("auth.verify.done"))}
            <div className="mt-3 flex gap-2">
              <Button variant="primary" size="sm" onClick={() => navigate("/app")}>{t("auth.reset.goApp")}</Button>
              <Button variant="ghost" size="sm" onClick={() => navigate("/auth")}>{t("auth.reset.goAuth")}</Button>
            </div>
          </div>
        ) : missing ? (
          <p role="alert" className="mt-6 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm text-warning">{missing}</p>
        ) : mode === "verify" ? (
          <p className="mt-6 text-sm text-ink-muted">{busy ? t("auth.verify.working") : error}</p>
        ) : (
          <form className="mt-6 space-y-4" onSubmit={onSubmit}>
            <div>
              <Label>{t("auth.reset.newPassword")}</Label>
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required minLength={8} dir="ltr" />
            </div>
            <div>
              <Label>{t("settings.security.confirm")}</Label>
              <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required minLength={8} dir="ltr" />
            </div>
            {error ? <p role="alert" className={cn("text-xs", "text-danger")}>{error}</p> : null}
            <Button type="submit" variant="primary" className="w-full" loading={busy}>{t("auth.reset.submit")}</Button>
          </form>
        )}
        {!done ? <button type="button" onClick={() => navigate("/auth")} className="mt-4 text-xs text-ink-muted hover:text-ink hover:underline">{t("auth.backToSignIn")}</button> : null}
      </div>
    </main>
  );
}
