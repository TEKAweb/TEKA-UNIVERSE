import { useState } from "react";
import { LogOut } from "lucide-react";
import { useAuth } from "@/stores/auth";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/Modal";
import { SecuritySection } from "./SecuritySection";
import { ProfileSection } from "./ProfileSection";
import { AppearanceSection } from "./AppearanceSection";
import { GithubConnectionSection } from "./GithubConnectionSection";
import { SubscriptionSection } from "./SubscriptionSection";
import { CreditsSection } from "./CreditsSection";
import { NotificationsSection } from "./NotificationsSection";
import { useT } from "@/i18n";

function SectionHeading({ id, title, hint }: { id: string; title: string; hint?: string }) {
  return (
    <div className="mb-3">
      <h2 id={id} className="font-display text-lg font-semibold">{title}</h2>
      {hint ? <p className="mt-0.5 text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
}

export default function SettingsPage() {
  const [confirmOut, setConfirmOut] = useState(false);
  const t = useT();

  return (
    <div className="mx-auto w-full max-w-4xl space-y-8 p-5 lg:p-8">
      <header className="flex items-center gap-3">
        <h1 className="font-display text-2xl font-bold">{t("nav.settings")}</h1>
      </header>

      <section aria-labelledby="settings-profile">
        <SectionHeading id="settings-profile" title={t("settings.profile.title")} hint={t("settings.profile.hint")} />
        <ProfileSection />
      </section>

      <section aria-labelledby="settings-security">
        <SectionHeading id="settings-security" title={t("settings.security.title")} hint={t("settings.security.hint")} />
        <SecuritySection />
      </section>

      <section aria-labelledby="settings-appearance">
        <SectionHeading id="settings-appearance" title={t("settings.appearance.title")} hint={t("settings.appearance.hint")} />
        <AppearanceSection />
      </section>

      <section aria-labelledby="settings-github">
        <SectionHeading id="settings-github" title={t("settings.github.title")} hint={t("settings.github.hint")} />
        <GithubConnectionSection />
      </section>

      <section aria-labelledby="settings-subscription">
        <SectionHeading id="settings-subscription" title={t("settings.subscription.title")} hint={t("settings.subscription.hint")} />
        <SubscriptionSection />
      </section>

      <section aria-labelledby="settings-credits">
        <SectionHeading id="settings-credits" title={t("settings.credits.title")} hint={t("settings.credits.hint")} />
        <CreditsSection />
      </section>

      <section aria-labelledby="settings-notifications">
        <SectionHeading id="settings-notifications" title={t("settings.notifications.title")} hint={t("settings.notifications.hint")} />
        <NotificationsSection />
      </section>

      <section aria-labelledby="settings-session">
        <SectionHeading id="settings-session" title={t("settings.session.title")} />
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <h3 className="text-sm font-medium">{t("nav.signOut")}</h3>
            <p className="mt-0.5 text-xs text-ink-muted">{t("settings.session.body")}</p>
          </div>
          <Button
            variant="outline"
            className="border-danger/40 text-danger hover:border-danger/60 hover:bg-danger/10"
            icon={<LogOut className="size-4" />}
            onClick={() => setConfirmOut(true)}
          >
            {t("nav.signOut")}
          </Button>
        </Card>
      </section>

      <ConfirmDialog
        open={confirmOut}
        onClose={() => setConfirmOut(false)}
        onConfirm={() => void useAuth.getState().logout()}
        title={t("settings.session.confirmTitle")}
        description={t("settings.session.confirmBody")}
        confirmLabel={t("nav.signOut")}
      />
    </div>
  );
}
