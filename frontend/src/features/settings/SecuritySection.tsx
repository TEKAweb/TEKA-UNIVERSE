/**
 * Security section (v5) — change the password (current password required, other
 * sessions are signed out by the server) and confirm the email address.
 */

import { useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { Card } from "@/components/ui/primitives";
import { useT, localizedError } from "@/i18n";

export function SecuritySection() {
  const t = useT();
  const user = useAuth((s) => s.user);
  const refresh = useAuth((s) => s.refresh);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [resending, setResending] = useState(false);

  const onChangePassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (next !== confirm) { toast("error", t("settings.security.mismatch")); return; }
    setSaving(true);
    try {
      const r = await api.changePassword(current, next);
      toast("success", t("settings.security.done"), r.message);
      setCurrent(""); setNext(""); setConfirm("");
    } catch (err) {
      toast("error", localizedError(err as ApiError));
    } finally {
      setSaving(false);
    }
  };

  const onResend = async () => {
    setResending(true);
    try {
      const r = await api.resendVerification();
      toast("success", t("settings.security.resent"));
      void r;
      await refresh();
    } catch (err) {
      // mail_not_configured is reported honestly instead of pretending the mail went out
      toast("error", localizedError(err as ApiError));
    } finally {
      setResending(false);
    }
  };

  return (
    <Card className="space-y-6 p-5">
      <form onSubmit={onChangePassword} className="space-y-4">
        <div>
          <h3 className="text-sm font-medium">{t("settings.security.password")}</h3>
        </div>
        <div>
          <Label>{t("settings.security.current")}</Label>
          <Input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required dir="ltr" />
        </div>
        <div>
          <Label>{t("settings.security.new")}</Label>
          <Input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required minLength={8} dir="ltr" />
        </div>
        <div>
          <Label>{t("settings.security.confirm")}</Label>
          <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required minLength={8} dir="ltr" />
        </div>
        <Button type="submit" variant="primary" size="sm" loading={saving} disabled={!current || next.length < 8}>{t("settings.security.submit")}</Button>
      </form>

      <div className="border-t border-line pt-5">
        <h3 className="text-sm font-medium">{t("settings.security.email")}</h3>
        <p className="mt-1 text-xs text-ink-muted">
          {user?.email_verified_at ? t("settings.security.emailVerified", { email: user?.email ?? "" }) : t("settings.security.emailPending", { email: user?.email ?? "" })}
        </p>
        {!user?.email_verified_at ? (
          <Button variant="outline" size="sm" className="mt-3" loading={resending} onClick={() => void onResend()}>{t("settings.security.resend")}</Button>
        ) : null}
      </div>
    </Card>
  );
}
