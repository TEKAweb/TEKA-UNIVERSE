import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, Check, Lock, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { CreditPackage, CreditTransaction, PaymentGateway } from "@/lib/types";
import { useAuth } from "@/stores/auth";
import { useMotion } from "@/design-system/motion";
import { Button } from "@/components/ui/Button";
import { Card, EmptyState, RingProgress, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { creditsLabel, persianNumber, savingsPercent, tomanPerCredit, tomans } from "@/lib/money";
import { formatResetDate, prettyReason, transactionRows } from "./shared";

/* ─────────────────────────── package cards ─────────────────────────── */

function PackageCard({
  pkg, base, gatewayReady, busy, onBuy,
}: {
  pkg: CreditPackage;
  base: number | null;
  gatewayReady: boolean;
  busy: boolean;
  onBuy: (pkg: CreditPackage) => void;
}) {
  const motionKit = useMotion();
  const saving = base ? savingsPercent(base, pkg.amountTomans / pkg.credits) : null;
  return (
    <motion.div
      initial={motionKit.still ? false : { opacity: 0, y: 18, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={motionKit.springSoft}
      className={cn(
        "relative flex flex-col rounded-2xl border p-5 transition-shadow",
        pkg.popular
          ? "border-violet/60 bg-violet/10 shadow-glow-violet"
          : "border-line bg-surface/60 hover:shadow-lux-sm",
      )}
    >
      {pkg.badge ? (
        <span className="absolute -top-2.5 start-5 rounded-full border border-violet/40 bg-surface px-2.5 py-0.5 text-2xs font-medium text-violet-soft">
          {pkg.badge}
        </span>
      ) : null}

      <p className="text-2xs text-ink-muted">بسته اعتبار</p>
      <p className="mt-1 font-display text-2xl font-semibold">{creditsLabel(pkg.credits)}</p>
      <p className="mt-3 text-sm text-ink-muted">
        <span className="font-display text-lg font-semibold text-ink">{tomans(pkg.amountTomans)}</span>
      </p>
      <p className="mt-1 text-2xs text-ink-muted">
        هر اعتبار {tomans(tomanPerCredit(pkg.amountTomans, pkg.credits))} · {persianNumber(pkg.credits)} اعتبار
      </p>
      {saving ? (
        <p className="mt-1 inline-flex items-center gap-1 text-2xs text-success">
          <Sparkles className="size-3" /> {saving} صرفه‌جویی نسبت به بسته کوچک
        </p>
      ) : null}

      <ul className="mt-4 space-y-1.5 text-2xs text-ink-muted">
        <li className="flex items-center gap-1.5"><Check className="size-3 text-success" /> بدون محدودیت زمانی</li>
        <li className="flex items-center gap-1.5"><Check className="size-3 text-success" /> قابل استفاده برای همه ابزارها</li>
        <li className="flex items-center gap-1.5"><Check className="size-3 text-success" /> فعال‌سازی آنی پس از پرداخت</li>
      </ul>

      <Button
        className="mt-5 w-full"
        variant={pkg.popular ? "primary" : "outline"}
        loading={busy}
        disabled={!gatewayReady}
        onClick={() => onBuy(pkg)}
      >
        خرید
      </Button>
    </motion.div>
  );
}

/* ─────────────────────────── section ─────────────────────────── */

export function CreditsSection() {
  const wallet = useAuth((s) => s.wallet);
  const refresh = useAuth((s) => s.refresh);
  const locale = useAuth((s) => s.user?.locale) ?? "en";
  const motionKit = useMotion();

  const [transactions, setTransactions] = useState<CreditTransaction[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [packages, setPackages] = useState<CreditPackage[]>([]);
  const [gateway, setGateway] = useState<PaymentGateway | null>(null);
  const [packagesError, setPackagesError] = useState<string | null>(null);
  const [buying, setBuying] = useState<string | null>(null);
  const [buyError, setBuyError] = useState<string | null>(null);

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setTransactions(await api.transactions());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load transactions");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPackages = useCallback(async () => {
    setPackagesError(null);
    try {
      const r = await api.paymentPackages();
      setPackages(r.data);
      setGateway(r.gateway);
    } catch (e) {
      setPackagesError(e instanceof ApiError ? e.message : "بسته‌ها در دسترس نیستند.");
    }
  }, []);

  useEffect(() => { void loadTransactions(); void loadPackages(); }, [loadTransactions, loadPackages]);

  const buy = async (pkg: CreditPackage) => {
    if (buying) return;
    setBuying(pkg.id);
    setBuyError(null);
    try {
      const created = await api.createPayment({ packageId: pkg.id });
      // the gateway owns the next screen — the browser never sees a token
      window.location.assign(created.paymentUrl);
    } catch (e) {
      setBuyError(e instanceof ApiError ? e.message : "ارتباط با درگاه پرداخت برقرار نشد. لطفاً دوباره تلاش کنید.");
    } finally {
      setBuying(null);
    }
  };

  const allowance = wallet?.monthly_allowance ?? 0;
  const balance = wallet?.balance ?? 0;
  const pct = allowance > 0 ? (balance / allowance) * 100 : 0;
  const base = packages.length ? packages.reduce((min, p) => Math.min(min, p.amountTomans / p.credits), Infinity) : null;
  const gatewayReady = Boolean(gateway?.configured);

  return (
    <div className="space-y-4 font-fa" dir="rtl">
      {/* balance — the hero number of this page */}
      <Card className="flex flex-wrap items-center gap-6 p-5">
        <div className="flex items-center gap-4">
          <RingProgress value={pct} size={72}>
            <span className="text-xs font-semibold">{persianNumber(balance)}</span>
          </RingProgress>
          <div className="text-xs">
            <p className="font-medium">موجودی اعتبار</p>
            <p className="mt-0.5 text-ink-muted">
              {creditsLabel(balance)} از {creditsLabel(allowance)} اعتبار ماهانه
            </p>
            <p className="mt-0.5 text-ink-muted">بازنشانی در {formatResetDate(wallet?.allowance_reset_at ?? null)}</p>
          </div>
        </div>
        <div className="ms-auto flex items-center gap-2 text-2xs text-ink-muted">
          <Button variant="ghost" size="icon" className="size-7" onClick={() => void refresh()} aria-label="به‌روزرسانی موجودی">
            <RefreshCw className="size-3.5" />
          </Button>
          <span>هر مصرف اعتبار در همین صفحه ثبت می‌شود.</span>
        </div>
      </Card>

      {/* packages */}
      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">افزایش اعتبار</h3>
            <p className="mt-0.5 text-xs text-ink-muted">بسته‌ها بدون محدودیت زمانی‌اند و بلافاصله پس از پرداخت فعال می‌شوند.</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/60 px-2.5 py-1 text-2xs text-ink-muted">
            <Lock className="size-3" /> پرداخت امن از طریق زرین‌پال
          </span>
        </div>

        {packagesError ? (
          <EmptyState
            icon={<AlertTriangle className="size-5" />}
            title="بسته‌ها بارگذاری نشدند"
            description={packagesError}
            action={<Button variant="outline" size="sm" onClick={() => void loadPackages()}>تلاش دوباره</Button>}
          />
        ) : packages.length === 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-56 w-full rounded-2xl" />)}
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {packages.map((pkg) => (
                <PackageCard
                  key={pkg.id}
                  pkg={pkg}
                  base={base}
                  gatewayReady={gatewayReady}
                  busy={buying === pkg.id}
                  onBuy={(p) => void buy(p)}
                />
              ))}
            </div>

            {!gatewayReady ? (
              <p className="mt-4 flex items-center gap-2 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs text-ink-muted">
                <AlertTriangle className="size-3.5 shrink-0 text-warning" />
                درگاه پرداخت موقتاً در دسترس نیست — بسته‌ها به‌زودی قابل خرید خواهند بود.
              </p>
            ) : null}

            {buyError ? (
              <motion.div
                role="alert"
                initial={motionKit.still ? false : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-4 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
              >
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                <span>{buyError}</span>
              </motion.div>
            ) : null}

            <p className="mt-4 flex items-center gap-1.5 text-2xs text-ink-muted">
              <ShieldCheck className="size-3.5 text-success" />
              پرداخت شما روی درگاه زرین‌پال انجام می‌شود؛ کارت بانکی شما هرگز به سرورهای ما نمی‌رسد.
            </p>
          </>
        )}
      </Card>

      {/* ledger */}
      <Card className="overflow-hidden p-0">
        {error ? (
          <EmptyState
            icon={<RefreshCw className="size-5" />}
            title="تراکنش‌ها در دسترس نیستند"
            description={error}
            action={<Button variant="outline" size="sm" onClick={() => void loadTransactions()}>تلاش دوباره</Button>}
          />
        ) : loading && !transactions ? (
          <div className="space-y-3 p-4">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-8 w-full" />)}
          </div>
        ) : transactions && transactions.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-2/60 text-2xs uppercase tracking-wide text-ink-muted">
                  <th className="px-4 py-2.5 text-start font-medium">مبلغ</th>
                  <th className="px-4 py-2.5 text-start font-medium">شرح</th>
                  <th className="px-4 py-2.5 text-start font-medium">موجودی بعد از تراکنش</th>
                  <th className="px-4 py-2.5 text-start font-medium">زمان</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {transactionRows(transactions).map((t) => (
                  <tr key={t.id} className="transition-colors hover:bg-surface-2/40">
                    <td className={cn("px-4 py-2.5 font-mono", t.amount >= 0 ? "text-success" : "text-danger")}>
                      {t.amount >= 0 ? "+" : "−"}{persianNumber(Math.abs(t.amount))}
                    </td>
                    <td className="px-4 py-2.5">{prettyReason(t.reason)}</td>
                    <td className="px-4 py-2.5 font-mono text-ink-muted">{persianNumber(t.balance_after)}</td>
                    <td className="px-4 py-2.5 text-2xs text-ink-muted">{new Date(t.created_at).toLocaleDateString("fa-IR")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="هنوز تراکنشی ثبت نشده" description="خرید اعتبار و مصرف آن اینجا نمایش داده می‌شود." />
        )}
      </Card>
    </div>
  );
}
