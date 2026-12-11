import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { CreditTransaction } from "@/lib/types";
import { useAuth } from "@/stores/auth";
import { Button } from "@/components/ui/Button";
import { Card, EmptyState, RingProgress, Skeleton } from "@/components/ui/primitives";
import { cn, formatNumber, relativeTime } from "@/lib/utils";
import { formatResetDate, prettyReason, transactionRows } from "./shared";

export function CreditsSection() {
  const wallet = useAuth((s) => s.wallet);
  const user = useAuth((s) => s.user);
  const locale = user?.locale ?? "en";
  const [transactions, setTransactions] = useState<CreditTransaction[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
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

  useEffect(() => { void load(); }, [load]);

  const allowance = wallet?.monthly_allowance ?? 0;
  const balance = wallet?.balance ?? 0;
  const pct = allowance > 0 ? (balance / allowance) * 100 : 0;

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-6 p-5">
        <div className="flex items-center gap-4">
          <RingProgress value={pct} size={72}>
            <span className="text-xs font-semibold">{formatNumber(balance, locale)}</span>
          </RingProgress>
          <div className="text-xs">
            <p className="font-medium">Credit balance</p>
            <p className="mt-0.5 text-ink-muted">
              {formatNumber(balance, locale)} of {formatNumber(allowance, locale)} monthly allowance
            </p>
            <p className="mt-0.5 text-ink-muted">Resets {formatResetDate(wallet?.allowance_reset_at ?? null)}</p>
          </div>
        </div>
        <p className="text-2xs text-ink-muted xl:ms-auto xl:text-end">
          Credits are consumed per AI run; failed runs are refunded by the backend automatically.
        </p>
      </Card>

      <Card className="overflow-hidden p-0">
        {error ? (
          <EmptyState
            icon={<RefreshCw className="size-5" />}
            title="Transactions unavailable"
            description={error}
            action={<Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>}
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
                  <th className="px-4 py-2.5 text-start font-medium">Amount</th>
                  <th className="px-4 py-2.5 text-start font-medium">Reason</th>
                  <th className="px-4 py-2.5 text-start font-medium">Balance after</th>
                  <th className="px-4 py-2.5 text-start font-medium">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {transactionRows(transactions).map((t) => (
                  <tr key={t.id} className="transition-colors hover:bg-surface-2/40">
                    <td className={cn("px-4 py-2.5 font-mono", t.amount >= 0 ? "text-success" : "text-danger")}>
                      {t.amount >= 0 ? "+" : "−"}{formatNumber(Math.abs(t.amount), locale)}
                    </td>
                    <td className="px-4 py-2.5">{prettyReason(t.reason)}</td>
                    <td className="px-4 py-2.5 font-mono text-ink-muted">{formatNumber(t.balance_after, locale)}</td>
                    <td className="px-4 py-2.5 text-2xs text-ink-muted">{relativeTime(t.created_at, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No transactions yet" description="Credit movements will appear here after your first run." />
        )}
      </Card>
    </div>
  );
}
