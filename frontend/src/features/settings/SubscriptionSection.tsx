import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, Check, Coins, Layers, Lock, ShieldCheck, Sparkles, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { Plan, Subscription } from "@/lib/types";
import { useAuth } from "@/stores/auth";
import { useMotion } from "@/design-system/motion";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Badge, Card, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { creditsLabel, persianNumber, tomans } from "@/lib/money";
import { StarGateCard } from "./StarGateCard";

const STATUS_META: Record<Subscription["status"], { tone: "success" | "warning" | "danger" | "gold"; label: string }> = {
  active: { tone: "success", label: "فعال" },
  pending_star: { tone: "gold", label: "در انتظار ستاره گیت‌هاب" },
  pending_payment: { tone: "warning", label: "در انتظار پرداخت" },
  canceled: { tone: "danger", label: "لغوشده" },
  past_due: { tone: "danger", label: "پرداخت عقبافتاده" },
};

/** Benefit-driven Persian copy — the plan card sells an outcome, not a spec. */
const PLAN_COPY: Record<string, { headline: string; subline: string }> = {
  free: {
    headline: "برای شروع و آشنایی",
    subline: "با ۲۰۰ اعتبار ماهانه و ۳ پروژه، تیکا را همین امروز امتحان کنید.",
  },
  pro: {
    headline: "برای حرفه‌ایهایی که جدی کار می‌کنند",
    subline: "اعتبار بیشتر، پروژه بیشتر و خروجی کد برای مشتری‌های واقعی.",
  },
  business: {
    headline: "برای تیمها و آژانسها",
    subline: "حجم بالا، پروژههای نامحدود و ابزارهای تیمی برای تحویل سریعتر.",
  },
};

/** Persian labels for the plan feature flags (server keys are English). */
const FEATURE_FA: Record<string, string> = {
  live_preview: "پیشنمایش زنده",
  code_export: "خروجی کد",
  advanced_motion: "انیمیشن پیشرفته",
  fullstack: "پروژههای تمامعرض",
  teams: "فضای تیمی",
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
        <p className="text-xs font-medium text-ink-muted">پلن فعلی</p>
        <Badge tone={meta.tone}>{meta.label}</Badge>
      </div>
      <p className="mt-2 font-display text-2xl font-bold">{subscription.plan.name}</p>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ink-muted">
        <span className="flex items-center gap-1.5">
          <Coins className="size-3.5" aria-hidden />
          {creditsLabel(subscription.plan.credits_monthly)} در ماه
        </span>
        <span className="flex items-center gap-1.5">
          <Layers className="size-3.5" aria-hidden />
          تا {persianNumber(subscription.plan.max_projects)} پروژه
        </span>
        {subscription.status === "pending_star" ? (
          <span className="flex items-center gap-1.5 text-gold">
            <Lock className="size-3.5" aria-hidden />
            با ستاره گیت‌هاب فعال می‌شود
          </span>
        ) : null}
      </div>
    </Card>
  );
}

export function SubscriptionSection() {
  const subscription = useAuth((s) => s.subscription);
  const motionKit = useMotion();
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
      setError(e instanceof ApiError ? e.message : "پلنها بارگذاری نشدند.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  /* Plan checkout rides the same ZarinPal path as credit packages: the server
     prices the plan, the browser only receives a gateway URL. */
  const choosePlan = async (plan: Plan) => {
    setPendingCode(plan.code);
    setNote(null);
    try {
      const created = await api.createPayment({ planId: plan.code });
      window.location.assign(created.paymentUrl);
    } catch (e) {
      const message = e instanceof ApiError ? e.message : "ارتباط با درگاه پرداخت برقرار نشد.";
      setNote(message);
      toast("error", "فعال‌سازی پلن ممکن نشد", message);
    } finally {
      setPendingCode(null);
    }
  };

  const currentCode = subscription?.plan.code;

  return (
    <div className="space-y-4 font-fa" dir="rtl">
      <CurrentPlanCard subscription={subscription} />

      {subscription?.status === "pending_star" ? <StarGateCard /> : null}

      <div className="flex items-center gap-2">
        <p className="text-xs font-medium text-ink-muted">پلنهای موجود</p>
        <span className="ms-auto inline-flex items-center gap-1.5 text-2xs text-ink-muted">
          <ShieldCheck className="size-3.5 text-success" /> پرداخت امن از طریق زرین‌پال
        </span>
      </div>

      {error ? (
        <Card>
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <AlertTriangle className="size-5 text-warning" aria-hidden />
            <p className="text-sm">{error}</p>
            <Button variant="outline" size="sm" onClick={() => void load()}>تلاش دوباره</Button>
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
          {plans.map((plan, index) => {
            const current = plan.code === currentCode;
            const copy = PLAN_COPY[plan.code] ?? { headline: plan.name, subline: plan.description ?? "" };
            const paid = plan.price_tomans > 0;
            const highlight = plan.code === "pro";
            return (
              <motion.div
                key={plan.id}
                initial={motionKit.still ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: motionKit.duration, delay: index * 0.05, ease: [0.16, 1, 0.3, 1] }}
                className={cn("h-full", highlight && !current ? "" : "")}
              >
                <Card className={cn("relative flex h-full flex-col p-5", current && "border-violet/40", highlight && "border-violet/50 shadow-glow-violet")}>
                  {highlight ? (
                    <span className="absolute -top-2.5 start-5 rounded-full border border-violet/40 bg-surface px-2.5 py-0.5 text-2xs font-medium text-violet-soft">
                      <Sparkles className="me-1 inline size-3" />پیشنهاد ما
                    </span>
                  ) : null}

                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-md font-semibold">{plan.name}</h3>
                    {current ? <Badge tone="violet">فعلی</Badge> : null}
                  </div>
                  <p className="mt-1 text-xs font-medium text-ink">{copy.headline}</p>
                  <p className="mt-1 text-2xs leading-5 text-ink-muted">{copy.subline}</p>

                  {/* Tomans — never the legacy USD column */}
                  <div className="mt-4 flex items-baseline gap-1.5">
                    {paid ? (
                      <>
                        <span className="font-display text-2xl font-bold">{tomans(plan.price_tomans)}</span>
                        <span className="text-2xs text-ink-muted">/ ماه</span>
                      </>
                    ) : (
                      <span className="font-display text-2xl font-bold">رایگان</span>
                    )}
                  </div>

                  <ul className="mt-4 flex-1 space-y-1.5 text-xs">
                    <li className="flex items-center gap-2 text-ink">
                      <Check className="size-3.5 shrink-0 text-success" aria-hidden />
                      {creditsLabel(plan.credits_monthly)} در ماه
                    </li>
                    <li className="flex items-center gap-2 text-ink">
                      <Check className="size-3.5 shrink-0 text-success" aria-hidden />
                      تا {persianNumber(plan.max_projects)} پروژه
                    </li>
                    {Object.entries(plan.features).slice(0, 5).map(([key, enabled]) => (
                      <li key={key} className={cn("flex items-center gap-2", enabled ? "text-ink" : "text-ink-muted")}>
                        {enabled
                          ? <Check className="size-3.5 shrink-0 text-success" aria-hidden />
                          : <X className="size-3.5 shrink-0 text-ink-muted/60" aria-hidden />}
                        {FEATURE_FA[key] ?? key}
                      </li>
                    ))}
                  </ul>

                  {current ? (
                    plan.code === "free" && subscription?.status === "pending_star" ? (
                      <Button variant="subtle" className="mt-4 w-full border-gold/40 text-gold" disabled>
                        <Lock className="size-3.5" aria-hidden /> با ستاره گیت‌هاب فعال می‌شود
                      </Button>
                    ) : (
                      <Button variant="subtle" className="mt-4 w-full" disabled>پلن فعلی شما</Button>
                    )
                  ) : paid ? (
                    <Button
                      variant={highlight ? "primary" : "outline"}
                      className="mt-4 w-full"
                      loading={pendingCode === plan.code}
                      disabled={pendingCode !== null && pendingCode !== plan.code}
                      onClick={() => void choosePlan(plan)}
                    >
                      فعال‌سازی با {tomans(plan.price_tomans)}
                    </Button>
                  ) : (
                    <Button variant="outline" className="mt-4 w-full" disabled>رایگان — بدون نیاز به پرداخت</Button>
                  )}
                </Card>
              </motion.div>
            );
          })}
        </div>
      ) : null}

      <p className="flex items-center gap-1.5 text-2xs text-ink-muted">
        <ShieldCheck className="size-3.5 text-success" />
        قیمت‌ها به تومان است و پرداخت روی درگاه زرین‌پال انجام می‌شود؛ کارت بانکی شما هرگز به سرورهای ما نمی‌رسد.
      </p>

      {note ? (
        <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs">
          <p className="text-warning">{note}</p>
        </div>
      ) : null}
    </div>
  );
}
