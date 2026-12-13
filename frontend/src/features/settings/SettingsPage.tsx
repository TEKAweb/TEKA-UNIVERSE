import { useState } from "react";
import { LogOut } from "lucide-react";
import { useAuth } from "@/stores/auth";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/Modal";
import { ProfileSection } from "./ProfileSection";
import { AppearanceSection } from "./AppearanceSection";
import { GithubConnectionSection } from "./GithubConnectionSection";
import { SubscriptionSection } from "./SubscriptionSection";
import { CreditsSection } from "./CreditsSection";
import { NotificationsSection } from "./NotificationsSection";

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

  return (
    <div className="mx-auto w-full max-w-4xl space-y-8 p-5 lg:p-8">
      <header className="flex items-center gap-3">
        <h1 className="font-display text-2xl font-bold">Settings</h1>
      </header>

      <section aria-labelledby="settings-profile">
        <SectionHeading id="settings-profile" title="Profile" hint="Identity, locale, theme and avatar." />
        <ProfileSection />
      </section>

      <section aria-labelledby="settings-appearance">
        <SectionHeading id="settings-appearance" title="Appearance" hint="32 color themes, layout density, text size and motion — synced to your account." />
        <AppearanceSection />
      </section>

      <section aria-labelledby="settings-github">
        <SectionHeading id="settings-github" title="GitHub" hint="Sign-in, identity link and the repository star that unlocks your Free plan." />
        <GithubConnectionSection />
      </section>

      <section aria-labelledby="settings-subscription">
        <SectionHeading id="settings-subscription" title="Subscription" hint="Your plan and what each tier includes." />
        <SubscriptionSection />
      </section>

      <section aria-labelledby="settings-credits">
        <SectionHeading id="settings-credits" title="Credits & usage" hint="Balance, allowance cycle and transaction history." />
        <CreditsSection />
      </section>

      <section aria-labelledby="settings-notifications">
        <SectionHeading id="settings-notifications" title="Notifications" hint="Product updates and workspace alerts." />
        <NotificationsSection />
      </section>

      <section aria-labelledby="settings-session">
        <SectionHeading id="settings-session" title="Session" />
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <h3 className="text-sm font-medium">Sign out</h3>
            <p className="mt-0.5 text-xs text-ink-muted">End this session on this device and return to the landing page.</p>
          </div>
          <Button
            variant="outline"
            className="border-danger/40 text-danger hover:border-danger/60 hover:bg-danger/10"
            icon={<LogOut className="size-4" />}
            onClick={() => setConfirmOut(true)}
          >
            Sign out
          </Button>
        </Card>
      </section>

      <ConfirmDialog
        open={confirmOut}
        onClose={() => setConfirmOut(false)}
        onConfirm={() => void useAuth.getState().logout()}
        title="Sign out?"
        description="You will be returned to the landing page. Your projects stay saved in the workspace."
        confirmLabel="Sign out"
      />
    </div>
  );
}
