import { AlertTriangle, HardDrive, LayoutTemplate, RefreshCw, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import type { StatsPayload } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Card, EmptyState, ProgressBar, RingProgress, Skeleton } from "@/components/ui/primitives";
import { clamp, cn, formatNumber } from "@/lib/utils";

interface Props {
  stats: StatsPayload | null;
  loading: boolean;
  error: string | null;
  locale: string;
  onRetry: () => void;
}

/** v1.5 — 14-day generation rhythm, straight from the runs table (real data,
    honest zeros for quiet days). Pure CSS bars, no chart library. */
function TrendSpark({ data }: { data: { date: string; count: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="mt-3 flex items-end gap-1" role="img" aria-label="Generations per day, last 14 days">
      {data.map((d, i) => (
        <div key={d.date} className="group relative flex-1">
          <div
            className={cn(
              "w-full rounded-t-sm transition-all duration-500 motion-safe:animate-rise-in",
              d.count > 0 ? "bg-violet/70 group-hover:bg-violet" : "bg-ink-muted/20",
            )}
            style={{ height: `${Math.max(3, (d.count / max) * 26)}px`, animationDelay: `${i * 30}ms` }}
          />
          <span className="pointer-events-none absolute -top-6 start-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded border border-line bg-surface px-1.5 py-0.5 text-2xs opacity-0 shadow-e2 transition-opacity group-hover:opacity-100">
            {d.count} · {d.date.slice(5)}
          </span>
        </div>
      ))}
    </div>
  );
}

function CardShell({ label, sub, icon, children }: { label: string; sub?: ReactNode; icon?: ReactNode; children: ReactNode }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-ink-muted">{label}</p>
        {icon ? <span className="text-ink-muted/70">{icon}</span> : null}
      </div>
      {children}
      {sub ? <p className="mt-1 text-2xs text-ink-muted">{sub}</p> : null}
    </Card>
  );
}

function SkeletonGrid() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <Card key={i} className="p-4">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-3 h-7 w-16" />
          <Skeleton className="mt-3 h-2.5 w-full" />
        </Card>
      ))}
    </div>
  );
}

export function StatsRow({ stats, loading, error, locale, onRetry }: Props) {
  if (error && !stats) {
    return (
      <Card>
        <EmptyState
          icon={<AlertTriangle className="size-5" />}
          title="Stats unavailable"
          description={error}
          action={
            <Button variant="outline" size="sm" icon={<RefreshCw className="size-3.5" />} onClick={onRetry}>
              Retry
            </Button>
          }
        />
      </Card>
    );
  }
  if (loading && !stats) return <SkeletonGrid />;
  if (!stats) return null;

  const s = stats.stats;
  const wallet = stats.wallet;
  const creditPct = (wallet.balance / Math.max(1, wallet.monthly_allowance)) * 100;
  // No storage quota exists in the API yet — the bar is a scaled indicator, labelled honestly.
  const storagePct = clamp(Math.round((s.storage_used_kb / 10240) * 100), 3, 100);

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <CardShell label="Projects" icon={<LayoutTemplate className="size-4" />} sub="in this workspace">
        <p className="mt-2 font-display text-2xl font-bold">{formatNumber(s.projects_count, locale)}</p>
      </CardShell>

      <CardShell
        label="Generations this month"
        icon={<Sparkles className="size-4" />}
        sub="every run attempt (any status) · per day, last 14 days"
      >
        <p className="mt-2 font-display text-2xl font-bold">{formatNumber(s.generations_this_month, locale)}</p>
        {s.generations_last_14_days?.length ? <TrendSpark data={s.generations_last_14_days} /> : null}
      </CardShell>

      <CardShell
        label="AI credits"
        sub={`${formatNumber(wallet.balance, locale)} / ${formatNumber(wallet.monthly_allowance, locale)} monthly allowance`}
      >
        <div className="mt-1 flex items-center gap-3">
          <RingProgress value={creditPct} size={52} stroke={6}>
            <span className="text-2xs font-semibold">{formatNumber(wallet.balance, locale)}</span>
          </RingProgress>
          <p className="text-xs text-ink-muted">balance</p>
        </div>
      </CardShell>

      <CardShell
        label="Storage used"
        icon={<HardDrive className="size-4" />}
        sub="quota tracking arrives with billing"
      >
        <p className="mt-2 font-display text-2xl font-bold">
          {formatNumber(s.storage_used_kb, locale)} <span className="text-sm font-medium text-ink-muted">KB</span>
        </p>
        <ProgressBar value={storagePct} className="mt-3" tone="cyber" />
      </CardShell>
    </div>
  );
}
