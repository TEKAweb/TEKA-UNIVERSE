import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Coins, Layers, Lock, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { Plan, Subscription } from "@/lib/types";
import { useAuth } from "@/stores/auth";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Badge, Card, Skeleton } from "@/components/ui/primitives";
import { cn, formatNumber } from "@/lib/utils";
import { StarGateCard } from "./StarGateCard";
import { prettyReason } from "./shared";

const STATUS_META: Record<Subscription["status"], { tone: "success" | "warning" | "danger" | "gold"; label: string }> = {
  active: { tone: "success", label: "Active" },
  pending_star: { tone: "gold", label: "Awaiting GitHub star" },
  pending_payment: { tone: "warning", label: "Pending payment" },
  canceled: { tone: "danger", label: "Canceled" },
  past_due: { tone: "danger", label: "Past due" },
};

function CurrentPlanCard({ subscription }: { subscription: Subscription | null }) {
  if (!subscription) {
    return (
      <Card className="p-5">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-3 h-7 w-24" />
        <Skeleton className="mt-3 h-3 w-48" />
      </Card>
    );
  }
  const meta = STATUS_META[subscription.status];
  return (
    <Card className="border-violet/30 p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-ink-muted">Current plan</p>
        <Badge tone={meta.tone}>{meta.label}</Badge>
      </div>
      <p className="mt-2 font-display text-2xl font-bold">{subscription.plan.name}</p>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ink-muted">
        <span className="flex items-center gap-1.5">
          <Coins className="size-3.5" aria-hidden />
          {formatNumber(subscription.plan.credits_monthly)} credits / month
        </span>
        <span className="flex items-center gap-1.5">
          <Layers className="size-3.5" aria-hidden />
          {formatNumber(subscription.plan.max_projects)} projects max
        </span>
        {subscription.status === "pending_star" ? (
          <span className="flex items-center gap-1.5 text-gold">
            <Lock className="size-3.5" aria-hidden />
            unlocks with a GitHub star
          </span>
        ) : null}
      </div>
    </Card>
  );
}

export function SubscriptionSection() {
  const subscription = useAuth((s) => s.subscription);
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPlans(await api.plans());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load plans");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const switchPlan = async (plan: Plan) => {
    setPendingCode(plan.code);
    setNote(null);
    try {
      await api.changePlan();
      await useAuth.getState().refresh();
    } catch (e) {
      const message = e instanceof ApiError ? e.message : "Could not switch plans.";
      setNote(message);
      toast("error", "Plan switch unavailable", message);
    } finally {
      setPendingCode(null);
    }
  };

  const currentCode = subscription?.plan.code;

  return (
    <div className="space-y-4">
      <CurrentPlanCard subscription={subscription} />

      {subscription?.status === "pending_star" ? <StarGateCard /> : null}

      <div className="flex items-center gap-2">
        <p className="text-xs font-medium text-ink-muted">Available plans</p>
      </div>

      {error ? (
        <Card>
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <AlertTriangle className="size-5 text-warning" aria-hidden />
            <p className="text-sm">{error}</p>
            <Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>
          </div>
        </Card>
      ) : loading && !plans ? (
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="p-5">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="mt-4 h-8 w-16" />
              <Skeleton className="mt-4 h-3 w-full" />
              <Skeleton className="mt-2 h-3 w-3/4" />
              <Skeleton className="mt-4 h-8 w-full" />
            </Card>
          ))}
        </div>
      ) : plans ? (
        <div className="grid gap-4 md:grid-cols-3">
          {plans.map((plan) => {
            const current = plan.code === currentCode;
            return (
              <Card key={plan.id} className={cn("flex flex-col p-5", current && "border-violet/40")}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-md font-semibold">{plan.name}</h3>
                  {current ? <Badge tone="violet">current</Badge> : null}
                </div>
                {plan.description ? <p className="mt-1 text-xs text-ink-muted">{plan.description}</p> : null}

                {/* price_monthly is null until payment integration ships — never invent a number */}
                <div className="mt-4 flex items-baseline gap-2">
                  {plan.price_monthly === null ? (
                    <>
                      <span className="font-display text-2xl font-bold">—</span>
                      <Badge tone="neutral">pricing pending</Badge>
                    </>
                  ) : (
                    <span className="font-display text-2xl font-bold">
                      ${formatNumber(plan.price_monthly)}
                      <span className="text-xs font-medium text-ink-muted"> / month</span>
                    </span>
                  )}
                </div>

                <ul className="mt-4 flex-1 space-y-1.5 text-xs">
                  <li className="flex items-center gap-2 text-ink">
                    <Check className="size-3.5 shrink-0 text-success" aria-hidden />
                    {formatNumber(plan.credits_monthly)} AI credits / month
                  </li>
                  <li className="flex items-center gap-2 text-ink">
                    <Check className="size-3.5 shrink-0 text-success" aria-hidden />
                    Up to {formatNumber(plan.max_projects)} projects
                  </li>
                  {Object.entries(plan.features).slice(0, 5).map(([key, enabled]) => (
                    <li key={key} className={cn("flex items-center gap-2", enabled ? "text-ink" : "text-ink-muted")}>
                      {enabled
                        ? <Check className="size-3.5 shrink-0 text-success" aria-hidden />
                        : <X className="size-3.5 shrink-0 text-ink-muted/60" aria-hidden />}
                      {prettyReason(key)}
                    </li>
                  ))}
                </ul>

                {current ? (
                  plan.code === "free" && subscription?.status === "pending_star" ? (
                    <Button variant="subtle" className="mt-4 w-full border-gold/40 text-gold" disabled>
                      <Lock className="size-3.5" aria-hidden /> Locked — verify your star above
                    </Button>
                  ) : (
                    <Button variant="subtle" className="mt-4 w-full" disabled>Current plan</Button>
                  )
                ) : (
                  <Button
                    variant="outline"
                    className="mt-4 w-full"
                    loading={pendingCode === plan.code}
                    disabled={pendingCode !== null && pendingCode !== plan.code}
                    onClick={() => void switchPlan(plan)}
                  >
                    Switch to {plan.name}
                  </Button>
                )}
              </Card>
            );
          })}
        </div>
      ) : null}

      {note ? (
        <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs">
          <p className="text-warning">{note}</p>
          <p className="mt-1 text-2xs text-ink-muted">
            Payments are not integrated yet — plan switching activates together with billing. Your data stays as-is.
          </p>
        </div>
      ) : null}
    </div>
  );
}
