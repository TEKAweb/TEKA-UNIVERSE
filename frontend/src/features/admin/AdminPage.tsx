/**
 * TEKA UNIVERSE — Admin Panel (v1.4, docs/ADMIN.md).
 *
 * Route /admin — guarded client-side by RequireAdmin (user.is_admin) and
 * server-side by the admin API gate. Every number rendered here comes from a
 * real SQL aggregate over the live database; there is no demo path. Where a
 * capability genuinely does not exist yet (payments), the panel says so
 * instead of dressing the ledger up as something it is not.
 */
import { useCallback, useEffect, useState } from "react";
import {
  Activity, BarChart3, ChevronLeft, ChevronRight, Coins, Database, FolderKanban,
  LogIn, RefreshCw, Search, ShieldCheck, Sparkles, Users2,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type {
  AdminLoginRow, AdminOverview, AdminPurchasesPage, AdminPurchaseRow, AdminStats,
  AdminUserDetail, AdminUserRow, AdminUsersPage, ExternalDbStatus, ExternalDbSyncResult,
  ExternalDbTestResult,
} from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { Tabs } from "@/components/ui/Tabs";
import { Input, Label, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { cn, formatNumber, initials, relativeTime } from "@/lib/utils";
import { toast } from "@/stores/toast";
import { barHeights, compact, eventTone, kindTone, METRICS, metricLabel, truncate } from "./adminUtils";

const TABS = [
  { id: "overview", label: "Overview", icon: <ShieldCheck className="size-3.5" /> },
  { id: "analytics", label: "Analytics", icon: <BarChart3 className="size-3.5" /> },
  { id: "users", label: "Users", icon: <Users2 className="size-3.5" /> },
  { id: "logins", label: "Logins", icon: <LogIn className="size-3.5" /> },
  { id: "purchases", label: "Purchases", icon: <Activity className="size-3.5" /> },
  { id: "external", label: "External DB", icon: <Database className="size-3.5" /> },
];

function LoadError({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <EmptyState
      icon={<RefreshCw className="size-5" />}
      title="Could not load admin data"
      description={error}
      action={<Button variant="outline" size="sm" onClick={onRetry}>Retry</Button>}
    />
  );
}

function Th({ children, className }: { children?: React.ReactNode; className?: string }) {
  return <th className={cn("px-4 py-2.5 text-start font-medium", className)}>{children}</th>;
}

/* ── Overview ─────────────────────────────────────────────────────────── */

function StatTile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "gold" | "violet" | "success" | "danger" }) {
  return (
    <Card className="p-4">
      <p className="text-2xs uppercase tracking-wide text-ink-muted">{label}</p>
      <p className={cn(
        "mt-1 font-display text-2xl font-bold",
        tone === "gold" && "text-gold",
        tone === "violet" && "text-violet-soft",
        tone === "success" && "text-success",
        tone === "danger" && "text-danger",
      )}>{value}</p>
      {hint ? <p className="mt-0.5 text-2xs text-ink-muted">{hint}</p> : null}
    </Card>
  );
}

function OverviewTab() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setData(await api.adminOverview()); }
    catch (e) { setError(e instanceof ApiError ? e.message : "Request failed"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (error) return <Card className="p-0"><LoadError error={error} onRetry={() => void load()} /></Card>;
  if (!data) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <Skeleton key={i} className="h-24" />)}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section aria-label="People" className="space-y-2">
        <h3 className="text-xs font-medium text-ink-muted">People</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <StatTile label="Total users" value={compact(data.users_total)} />
          <StatTile label="New today" value={compact(data.users_today)} />
          <StatTile label="New (7d)" value={compact(data.users_7d)} />
          <StatTile label="Admins" value={compact(data.admins_total)} tone="gold" />
          <StatTile label="Star gate pending" value={compact(data.star_pending)} tone={data.star_pending > 0 ? "violet" : undefined} hint="accounts waiting to unlock Free" />
        </div>
      </section>
      <section aria-label="Product" className="space-y-2">
        <h3 className="text-xs font-medium text-ink-muted">Product</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <StatTile label="Projects" value={compact(data.projects_total)} />
          <StatTile label="Generations" value={compact(data.generations_total)} />
          <StatTile label="Generations 24h" value={compact(data.generations_24h)} />
          <StatTile label="Queue active" value={compact(data.generations_active)} tone={data.generations_active > 0 ? "violet" : undefined} hint="queued or running" />
          <StatTile label="Publishes" value={compact(data.publishes_total)} />
          <StatTile label="Marketplace installs" value={compact(data.installs_total)} />
        </div>
      </section>
      <section aria-label="Credits" className="space-y-2">
        <h3 className="text-xs font-medium text-ink-muted">Credits</h3>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-2">
          <StatTile label="Outstanding balances" value={formatNumber(data.credits_outstanding)} hint="sum of all wallets" />
          <StatTile label="Credits spent (total)" value={formatNumber(data.credits_spent_total)} />
        </div>
      </section>
      <section aria-label="Access" className="space-y-2">
        <h3 className="text-xs font-medium text-ink-muted">Access</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatTile label="Logins today" value={compact(data.logins_today)} />
          <StatTile label="Logins (7d)" value={compact(data.logins_7d)} />
          <StatTile label="Failed logins 24h" value={compact(data.failed_logins_24h)} tone={data.failed_logins_24h > 0 ? "danger" : "success"} />
          <Card className="p-4">
            <p className="text-2xs uppercase tracking-wide text-ink-muted">External database</p>
            <div className="mt-1.5">
              <Badge tone={data.external_db === "connected" ? "success" : "neutral"}>
                {data.external_db === "connected" ? "connected" : "not configured"}
              </Badge>
            </div>
            <p className="mt-1 text-2xs text-ink-muted">mirror status on the External DB tab</p>
          </Card>
        </div>
      </section>
      <p className="text-2xs text-ink-muted">Snapshot generated {relativeTime(data.generated_at)}. Every value is a live SQL aggregate — nothing here is cached or simulated.</p>
    </div>
  );
}

/* ── Analytics ────────────────────────────────────────────────────────── */

function AnalyticsTab() {
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const [metric, setMetric] = useState<string>("signups");
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setStats(await api.adminStats(days)); }
    catch (e) { setError(e instanceof ApiError ? e.message : "Request failed"); }
  }, [days]);
  useEffect(() => { void load(); }, [load]);

  const values = (stats?.series ?? []).map((p) => p[metric as keyof typeof p] as number ?? 0);
  const heights = barHeights(values);
  const total = values.reduce((s, v) => s + v, 0);
  const peakIndex = values.indexOf(Math.max(...values));
  const active = stats?.series[peakIndex];

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-40">
            <Label>Window</Label>
            <Select value={String(days)} onChange={(e) => setDays(Number(e.target.value) as 7 | 14 | 30)} aria-label="Analytics window">
              <option value="7">Last 7 days</option>
              <option value="14">Last 14 days</option>
              <option value="30">Last 30 days</option>
            </Select>
          </div>
          <div className="w-48">
            <Label>Metric</Label>
            <Select value={metric} onChange={(e) => setMetric(e.target.value)} aria-label="Analytics metric">
              {METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            </Select>
          </div>
          <div className="ms-auto text-end">
            <p className="text-2xs uppercase tracking-wide text-ink-muted">{metricLabel(metric)} · {days}d</p>
            <p className="font-display text-2xl font-bold">{formatNumber(total)}</p>
            {active && total > 0 ? <p className="text-2xs text-ink-muted">peak {active.date}: {formatNumber(values[peakIndex])}</p> : null}
          </div>
        </div>

        <div className="mt-5">
          {error ? (
            <LoadError error={error} onRetry={() => void load()} />
          ) : !stats ? (
            <Skeleton className="h-40 w-full" />
          ) : total === 0 ? (
            <EmptyState title="No events in this window" description={`Zero ${metricLabel(metric).toLowerCase()} recorded in the last ${days} days.`} />
          ) : (
            <>
              <div className="flex h-40 items-end gap-[3px]" role="img" aria-label={`${metricLabel(metric)} per day over the last ${days} days`}>
                {heights.map((h, i) => (
                  <div key={stats.series[i].date} className="group relative flex-1">
                    <div
                      className={cn(
                        "w-full rounded-t transition-[height] duration-500 ease-standard",
                        metric === "failed_logins" ? "bg-gradient-to-t from-danger/70 to-danger/30" : "bg-gradient-to-t from-violet/80 to-cyber/50",
                      )}
                      style={{ height: `${Math.max(2, (h / 100) * 100)}%` }}
                      title={`${stats.series[i].date}: ${formatNumber(values[i])}`}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between text-2xs text-ink-muted">
                <span>{stats.series[0]?.date}</span>
                <span>{stats.series[stats.series.length - 1]?.date}</span>
              </div>
            </>
          )}
        </div>
      </Card>
      <p className="text-2xs text-ink-muted">Series are daily UTC buckets computed directly from the database tables (users, login_events, generation_runs, credit_transactions).</p>
    </div>
  );
}

/* ── Users ────────────────────────────────────────────────────────────── */

function UserDetailModal({ userId, onClose, onUpdated }: { userId: string; onClose: () => void; onUpdated: () => void }) {
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState("100");
  const [reason, setReason] = useState("");
  const [granting, setGranting] = useState(false);
  const [grantError, setGrantError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setDetail(await api.adminUser(userId)); }
    catch (e) { setError(e instanceof ApiError ? e.message : "Request failed"); }
  }, [userId]);
  useEffect(() => { void load(); }, [load]);

  const grant = async () => {
    const n = Number(amount);
    if (!Number.isInteger(n) || n < 1 || n > 100_000) {
      setGrantError("amount must be an integer between 1 and 100000");
      return;
    }
    if (reason.trim().length < 3 || reason.trim().length > 120) {
      setGrantError("reason must be 3-120 characters — it is written to the user's ledger");
      return;
    }
    setGrantError(null);
    setGranting(true);
    try {
      const r = await api.adminGrantCredits(userId, n, reason.trim());
      toast("success", "Credits granted", `Granted ${r.granted} credits — new balance ${r.balance}`);
      setReason("");
      await load();
      onUpdated();
    } catch (e) {
      const msg = e instanceof ApiError ? (e.errors ? Object.values(e.errors).flat().join(", ") : e.message) : "Grant failed";
      setGrantError(msg);
    } finally {
      setGranting(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={detail ? detail.user.name : "Account detail"}
      description={detail ? `${detail.user.email} · joined ${relativeTime(detail.user.created_at)}` : "Loading account…"}
    >
      {error ? (
        <LoadError error={error} onRetry={() => void load()} />
      ) : !detail ? (
        <div className="space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        <div className="max-h-[60vh] space-y-5 overflow-y-auto pe-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={detail.subscription.status === "active" ? "success" : detail.subscription.status === "pending_star" ? "gold" : "neutral"}>
              plan {detail.subscription.plan?.code ?? "free"} · {detail.subscription.status}
            </Badge>
            {detail.user.is_admin ? <Badge tone="gold">admin</Badge> : null}
            {detail.user.github_star_verified_at ? <Badge tone="violet">star verified{detail.user.github_username ? ` · ${detail.user.github_username}` : ""}</Badge> : null}
            <Badge tone="neutral">locale {detail.user.locale}</Badge>
            <Badge tone="neutral">theme {detail.user.theme}</Badge>
          </div>

          <Card className="flex items-center gap-4 p-4">
            <span className="grid size-10 place-items-center rounded-full text-sm font-bold text-white" style={{ background: `linear-gradient(135deg, ${detail.user.avatar_color}, #4B9DFF)` }} aria-hidden>
              {initials(detail.user.name)}
            </span>
            <div className="text-sm">
              <p className="font-medium">Wallet balance: <span className="font-mono">{formatNumber(detail.wallet.balance)}</span></p>
              <p className="text-2xs text-ink-muted">allowance {formatNumber(detail.wallet.monthly_allowance)} · resets {detail.wallet.allowance_reset_at ?? "—"}</p>
            </div>
            <div className="ms-auto text-end text-2xs text-ink-muted">
              <p>{detail.projects.length ? `${detail.projects.length} recent projects` : "no projects"}</p>
              <p>{detail.generations.length ? `${detail.generations.length} recent generations` : "no generations"}</p>
            </div>
          </Card>

          <section aria-label="Grant credits" className="rounded-xl border border-gold/30 bg-gold/5 p-4">
            <h4 className="flex items-center gap-2 text-sm font-medium"><Coins className="size-4 text-gold" /> Grant credits</h4>
            <p className="mt-1 text-2xs text-ink-muted">Writes a real <code>admin_grant</code> ledger row, notifies the user, and is audited in the activity log.</p>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div className="w-32">
                <Label>Amount</Label>
                <Input type="number" min={1} max={100000} value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Credit amount" />
              </div>
              <div className="min-w-56 flex-1">
                <Label>Reason (3–120 chars, shown to the user)</Label>
                <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. beta tester bonus" maxLength={120} aria-label="Grant reason" />
              </div>
              <Button onClick={() => void grant()} loading={granting} size="md">Grant</Button>
            </div>
            {grantError ? <p className="mt-2 text-xs text-danger" role="alert">{grantError}</p> : null}
          </section>

          <section aria-label="Recent logins">
            <h4 className="mb-2 text-sm font-medium">Recent logins</h4>
            {detail.logins.length === 0 ? <p className="text-2xs text-ink-muted">No login events recorded.</p> : (
              <div className="overflow-hidden rounded-lg border border-line">
                <table className="w-full text-xs">
                  <thead><tr className="border-b border-line bg-surface-2/60 text-2xs uppercase text-ink-muted"><Th>Event</Th><Th>IP</Th><Th>Agent</Th><Th>When</Th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {detail.logins.map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-1.5"><Badge tone={eventTone(l.event)}>{l.event}</Badge></td>
                        <td className="px-4 py-1.5 font-mono text-ink-muted">{l.ip ?? "—"}</td>
                        <td className="px-4 py-1.5 text-ink-muted">{l.user_agent ? truncate(l.user_agent, 42) : "—"}</td>
                        <td className="px-4 py-1.5 text-ink-muted">{relativeTime(l.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-label="Recent projects">
            <h4 className="mb-2 text-sm font-medium">Recent projects</h4>
            {detail.projects.length === 0 ? <p className="text-2xs text-ink-muted">No projects yet.</p> : (
              <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line text-xs">
                {detail.projects.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 px-4 py-2">
                    <FolderKanban className="size-3.5 text-ink-muted" aria-hidden />
                    <span className="font-medium">{p.name}</span>
                    <Badge tone="neutral">{p.category}</Badge>
                    <Badge tone={p.status === "published" ? "success" : "neutral"}>{p.status}</Badge>
                    <span className="ms-auto text-2xs text-ink-muted">{relativeTime(p.updated_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-label="Recent generations">
            <h4 className="mb-2 text-sm font-medium">Recent generations</h4>
            {detail.generations.length === 0 ? <p className="text-2xs text-ink-muted">No generations yet.</p> : (
              <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line text-xs">
                {detail.generations.map((g) => (
                  <li key={g.id} className="flex items-center gap-2 px-4 py-2">
                    <Sparkles className="size-3.5 text-ink-muted" aria-hidden />
                    <span className="font-mono text-ink-muted">{g.mode}</span>
                    <Badge tone={g.status === "succeeded" ? "success" : g.status === "failed" ? "danger" : "neutral"}>{g.status}</Badge>
                    {g.credits_spent > 0 ? <span className="text-2xs text-ink-muted">−{formatNumber(g.credits_spent)} credits</span> : null}
                    {g.error ? <span className="truncate text-2xs text-danger">{truncate(g.error, 60)}</span> : null}
                    <span className="ms-auto shrink-0 text-2xs text-ink-muted">{relativeTime(g.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Modal>
  );
}

function UsersTab() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [data, setData] = useState<AdminUsersPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setError(null);
    try { setData(await api.adminUsers(page, debounced)); }
    catch (e) { setError(e instanceof ApiError ? e.message : "Request failed"); }
  }, [page, debounced]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or email…" className="ps-9" aria-label="Search users" />
        </div>
        {data ? <p className="text-2xs text-ink-muted">{formatNumber(data.total)} users · page {data.page} of {data.pages}</p> : null}
        <div className="ms-auto flex gap-1.5">
          <Button variant="outline" size="icon" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={!data || data.page <= 1} aria-label="Previous page"><ChevronLeft className="size-4" /></Button>
          <Button variant="outline" size="icon" onClick={() => setPage((p) => (data && p < data.pages ? p + 1 : p))} disabled={!data || data.page >= data.pages} aria-label="Next page"><ChevronRight className="size-4" /></Button>
        </div>
      </div>

      <Card className="overflow-hidden p-0">
        {error ? (
          <LoadError error={error} onRetry={() => void load()} />
        ) : !data ? (
          <div className="space-y-3 p-4">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
        ) : data.data.length === 0 ? (
          <EmptyState icon={<Users2 className="size-5" />} title="No users match" description={`Nothing found for "${debounced}".`} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-2/60 text-2xs uppercase tracking-wide text-ink-muted">
                  <Th>User</Th><Th>Plan</Th><Th>Credits</Th><Th>Projects</Th><Th>Star gate</Th><Th>Last login</Th><Th>Joined</Th><Th />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.data.map((u: AdminUserRow) => (
                  <tr key={u.id} className="cursor-pointer transition-colors hover:bg-surface-2/40" onClick={() => setSelected(u.id)}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="grid size-8 shrink-0 place-items-center rounded-full text-2xs font-bold text-white" style={{ background: "linear-gradient(135deg, #8657FF, #4B9DFF)" }} aria-hidden>{initials(u.name)}</span>
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 font-medium leading-tight">
                            <span className="truncate">{u.name}</span>
                            {u.is_admin ? <Badge tone="gold">admin</Badge> : null}
                          </p>
                          <p className="truncate text-2xs text-ink-muted">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={u.sub_status === "active" ? "success" : u.sub_status === "pending_star" ? "gold" : "neutral"}>{u.plan_code}</Badge>
                    </td>
                    <td className="px-4 py-2.5 font-mono">{formatNumber(u.balance)}</td>
                    <td className="px-4 py-2.5">{formatNumber(u.projects_count)}</td>
                    <td className="px-4 py-2.5">{u.star_verified ? <Badge tone="violet">verified</Badge> : <Badge tone="neutral">pending</Badge>}</td>
                    <td className="px-4 py-2.5 text-2xs text-ink-muted">{u.last_login_at ? relativeTime(u.last_login_at) : "never"}</td>
                    <td className="px-4 py-2.5 text-2xs text-ink-muted">{relativeTime(u.created_at)}</td>
                    <td className="px-4 py-2.5 text-end">
                      <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); setSelected(u.id); }} aria-label={`Open ${u.name}`}>View</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {selected ? <UserDetailModal userId={selected} onClose={() => setSelected(null)} onUpdated={() => void load()} /> : null}
    </div>
  );
}

/* ── Logins ───────────────────────────────────────────────────────────── */

function LoginsTab() {
  const [event, setEvent] = useState<string>("");
  const [limit, setLimit] = useState(60);
  const [rows, setRows] = useState<AdminLoginRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setRows((await api.adminLogins(event || null, limit)).data); }
    catch (e) { setError(e instanceof ApiError ? e.message : "Request failed"); }
  }, [event, limit]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Label>Event</Label>
          <Select value={event} onChange={(e) => setEvent(e.target.value)} aria-label="Login event filter">
            <option value="">All events</option>
            <option value="register">register</option>
            <option value="login">login</option>
            <option value="login_failed">login_failed</option>
            <option value="logout">logout</option>
          </Select>
        </div>
        <div className="w-36">
          <Label>Rows</Label>
          <Select value={String(limit)} onChange={(e) => setLimit(Number(e.target.value))} aria-label="Row limit">
            {[30, 60, 120, 200].map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </div>
        <Button variant="ghost" size="sm" icon={<RefreshCw className="size-3.5" />} onClick={() => void load()}>Refresh</Button>
      </div>

      <Card className="overflow-hidden p-0">
        {error ? (
          <LoadError error={error} onRetry={() => void load()} />
        ) : !rows ? (
          <div className="space-y-3 p-4">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
        ) : rows.length === 0 ? (
          <EmptyState icon={<LogIn className="size-5" />} title="No login events" description="Authentication events appear here the moment accounts are used." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-2/60 text-2xs uppercase tracking-wide text-ink-muted">
                  <Th>Event</Th><Th>Account</Th><Th>IP</Th><Th>User agent</Th><Th>When</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((l) => (
                  <tr key={l.id} className="transition-colors hover:bg-surface-2/40">
                    <td className="px-4 py-2.5"><Badge tone={eventTone(l.event)}>{l.event}</Badge></td>
                    <td className="px-4 py-2.5">
                      <p className="font-medium leading-tight">{l.email}</p>
                      {l.name ? <p className="text-2xs text-ink-muted">{l.name}</p> : null}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-2xs text-ink-muted">{l.ip ?? "—"}</td>
                    <td className="px-4 py-2.5 text-2xs text-ink-muted">{l.user_agent ? truncate(l.user_agent, 52) : "—"}</td>
                    <td className="px-4 py-2.5 text-2xs text-ink-muted" title={l.created_at}>{relativeTime(l.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="text-2xs text-ink-muted">Recorded server-side on every register, login, failed login and logout with IP and user agent. Failed attempts against unknown emails are stored with a null user id.</p>
    </div>
  );
}

/* ── Purchases ────────────────────────────────────────────────────────── */

function PurchasesTab() {
  const [kind, setKind] = useState<string>("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminPurchasesPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setData(await api.adminPurchases(page, kind || null)); }
    catch (e) { setError(e instanceof ApiError ? e.message : "Request failed"); }
  }, [page, kind]);
  useEffect(() => { void load(); }, [load]);

  const totals = data?.totals;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Granted (total)" value={totals ? formatNumber(totals.granted) : "—"} tone="success" />
        <StatTile label="Spent (total)" value={totals ? formatNumber(totals.spent) : "—"} />
        <StatTile label="Refunds (total)" value={totals ? formatNumber(totals.refunds) : "—"} tone="violet" />
        <StatTile label="Transactions" value={totals ? formatNumber(totals.transactions) : "—"} />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Label>Kind</Label>
          <Select value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }} aria-label="Ledger kind filter">
            <option value="">All movements</option>
            <option value="grant">grants</option>
            <option value="spend">spends</option>
            <option value="refund">refunds</option>
          </Select>
        </div>
        {data ? <p className="text-2xs text-ink-muted">{formatNumber(data.total)} rows · page {data.page} of {data.pages}</p> : null}
        <div className="ms-auto flex gap-1.5">
          <Button variant="outline" size="icon" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={!data || data.page <= 1} aria-label="Previous page"><ChevronLeft className="size-4" /></Button>
          <Button variant="outline" size="icon" onClick={() => setPage((p) => (data && p < data.pages ? p + 1 : p))} disabled={!data || data.page >= data.pages} aria-label="Next page"><ChevronRight className="size-4" /></Button>
        </div>
      </div>

      <Card className="overflow-hidden p-0">
        {error ? (
          <LoadError error={error} onRetry={() => void load()} />
        ) : !data ? (
          <div className="space-y-3 p-4">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
        ) : data.data.length === 0 ? (
          <EmptyState title="No ledger movements" description="Credit movements appear here as soon as accounts start consuming the platform." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-2/60 text-2xs uppercase tracking-wide text-ink-muted">
                  <Th>Amount</Th><Th>Kind</Th><Th>Account</Th><Th>Reason</Th><Th>Balance after</Th><Th>When</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.data.map((t: AdminPurchaseRow) => (
                  <tr key={t.id} className="transition-colors hover:bg-surface-2/40">
                    <td className={cn("px-4 py-2.5 font-mono", t.amount >= 0 ? "text-success" : "text-danger")}>
                      {t.amount >= 0 ? "+" : "−"}{formatNumber(Math.abs(t.amount))}
                    </td>
                    <td className="px-4 py-2.5"><Badge tone={kindTone(t.kind)}>{t.kind}</Badge></td>
                    <td className="px-4 py-2.5 text-xs">{t.email ?? t.user_id}</td>
                    <td className="px-4 py-2.5 text-xs text-ink-muted">{t.reason}</td>
                    <td className="px-4 py-2.5 font-mono text-ink-muted">{formatNumber(t.balance_after)}</td>
                    <td className="px-4 py-2.5 text-2xs text-ink-muted" title={t.created_at}>{relativeTime(t.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="text-2xs text-ink-muted">
        Real card payments are not integrated yet — the subscribe endpoint answers 501 (<code>payments_pending_integration</code>). This view therefore shows the credit ledger honestly: grants, spends and refunds.
      </p>
    </div>
  );
}

/* ── External DB ──────────────────────────────────────────────────────── */

function ExternalDbTab() {
  const [status, setStatus] = useState<ExternalDbStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncResult, setSyncResult] = useState<ExternalDbSyncResult | null>(null);
  const [testResult, setTestResult] = useState<ExternalDbTestResult | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setStatus(await api.adminExternalDb()); }
    catch (e) { setError(e instanceof ApiError ? e.message : "Request failed"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const sync = async () => {
    setSyncing(true);
    try { setSyncResult(await api.adminExternalDbSync()); await load(); }
    catch (e) { toast("error", "Sync failed", e instanceof ApiError ? e.message : "Request failed"); }
    finally { setSyncing(false); }
  };
  const test = async () => {
    setTesting(true);
    try { setTestResult(await api.adminExternalDbTest()); }
    catch (e) { toast("error", "Connection test failed", e instanceof ApiError ? e.message : "Request failed"); }
    finally { setTesting(false); }
  };

  if (error) return <Card className="p-0"><LoadError error={error} onRetry={() => void load()} /></Card>;
  if (!status) return <Card className="p-5"><Skeleton className="h-48 w-full" /></Card>;

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="flex items-center gap-2 text-sm font-medium"><Database className="size-4 text-cyber-soft" /> External database mirror</h3>
          <Badge tone={status.configured ? "success" : "neutral"}>{status.configured ? `configured · ${status.provider}` : "not configured"}</Badge>
          {status.base ? <span className="font-mono text-2xs text-ink-muted">{status.base}</span> : null}
          <div className="ms-auto flex gap-2">
            <Button variant="outline" size="sm" loading={testing} onClick={() => void test()}>Test connection</Button>
            <Button size="sm" loading={syncing} onClick={() => void sync()}>Sync now</Button>
          </div>
        </div>
        <p className="mt-2 text-2xs text-ink-muted">
          The local database stays the single source of truth; the mirror upserts into any PostgREST-compatible endpoint (Supabase, self-hosted PostgREST, Hasura REST). Password hashes and tokens never leave the server, and deletes are never propagated.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
          <div><p className="text-2xs uppercase text-ink-muted">Sync interval</p><p className="mt-0.5 font-medium">{status.interval_seconds}s</p></div>
          <div><p className="text-2xs uppercase text-ink-muted">Last sync</p><p className="mt-0.5 font-medium">{status.last_sync_at ? relativeTime(status.last_sync_at) : "never"}</p></div>
          <div><p className="text-2xs uppercase text-ink-muted">Consecutive failures</p><p className={cn("mt-0.5 font-medium", (status.consecutive_failures ?? 0) > 0 && "text-danger")}>{status.consecutive_failures ?? 0}</p></div>
          <div><p className="text-2xs uppercase text-ink-muted">Mirrored tables</p><p className="mt-0.5 font-medium">{status.mirrored_tables.length}</p></div>
        </div>
        {status.last_error ? <p className="mt-3 rounded-lg border border-danger/30 bg-danger/10 p-2.5 text-2xs text-danger" role="alert">last error: {status.last_error}</p> : null}
        {!status.configured ? (
          <p className="mt-3 rounded-lg border border-line bg-surface-2/60 p-3 text-2xs text-ink-muted">
            Configure server environment variables <code>EXTERNAL_DB_URL</code> (REST base) and <code>EXTERNAL_DB_API_KEY</code> (service key, server-side only), optionally <code>EXTERNAL_DB_TABLES</code> and <code>EXTERNAL_DB_SYNC_SECONDS</code>. Until then nothing is synced — the panel will not pretend otherwise. Required table schemas are documented in docs/ADMIN.md.
          </p>
        ) : null}
      </Card>

      {testResult ? (
        <Card className="p-5">
          <h4 className="text-sm font-medium">Connection test</h4>
          {!testResult.configured ? (
            <p className="mt-2 text-xs text-ink-muted">{testResult.message}</p>
          ) : (
            <div className="mt-2 space-y-2 text-xs">
              <p className="flex items-center gap-2">
                <Badge tone={testResult.reachable ? "success" : "danger"}>{testResult.reachable ? "reachable" : "unreachable"}</Badge>
                {testResult.root_status ? <span className="text-ink-muted">root HTTP {testResult.root_status}</span> : null}
                {testResult.root_error ? <span className="text-danger">{testResult.root_error}</span> : null}
                {testResult.all_tables_ok ? <Badge tone="success">all tables ok</Badge> : null}
              </p>
              <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {Object.entries(testResult.tables ?? {}).map(([t, v]) => (
                  <li key={t} className="flex items-center justify-between rounded-lg border border-line px-2.5 py-1.5">
                    <span className="font-mono text-2xs">{t}</span>
                    <Badge tone={v === "ok" ? "success" : "danger"}>{v === "ok" ? "ok" : v}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      ) : null}

      {syncResult ? (
        <Card className="p-5">
          <h4 className="text-sm font-medium">Manual sync result</h4>
          {!syncResult.configured ? (
            <p className="mt-2 text-xs text-ink-muted">{syncResult.message}</p>
          ) : (
            <div className="mt-2 space-y-2 text-xs">
              <p className="flex items-center gap-2">
                <Badge tone={syncResult.ok ? "success" : "danger"}>{syncResult.ok ? "all tables synced" : "completed with errors"}</Badge>
                <span className="text-ink-muted">{syncResult.duration_ms}ms</span>
                {syncResult.error ? <span className="text-danger">{syncResult.error}</span> : null}
              </p>
              <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {Object.entries(syncResult.tables ?? {}).map(([t, r]) => (
                  <li key={t} className="flex items-center justify-between rounded-lg border border-line px-2.5 py-1.5">
                    <span className="font-mono text-2xs">{t}</span>
                    <Badge tone={r.ok ? "success" : "danger"}>{r.ok ? `+${r.rows}` : "failed"}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      ) : null}

      <Card className="overflow-hidden p-0">
        <h4 className="px-5 pt-4 text-sm font-medium">Per-table watermarks (incremental cursors)</h4>
        {Object.keys(status.watermarks).length === 0 ? (
          <p className="px-5 py-6 text-2xs text-ink-muted">No sync has run yet — watermarks appear after the first successful pass.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-2/60 text-2xs uppercase tracking-wide text-ink-muted">
                  <Th>Table</Th><Th>Rows mirrored</Th><Th>Cursor</Th><Th>Updated</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {Object.entries(status.watermarks).map(([t, w]) => (
                  <tr key={t}>
                    <td className="px-4 py-2.5 font-mono text-xs">{t}</td>
                    <td className="px-4 py-2.5 font-mono">{formatNumber(w.synced_rows)}</td>
                    <td className="px-4 py-2.5 font-mono text-2xs text-ink-muted">{w.watermark ? truncate(w.watermark, 26) : "—"}</td>
                    <td className="px-4 py-2.5 text-2xs text-ink-muted">{w.updated_at ? relativeTime(w.updated_at) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ── Page ─────────────────────────────────────────────────────────────── */

export function AdminPage() {
  const [tab, setTab] = useState<string>("overview");
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-8 lg:px-8">
      <header className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 font-display text-2xl font-bold">
            <ShieldCheck className="size-6 text-gold" aria-hidden />
            <span className="tk-gradient-text">TEKA Admin</span>
          </h1>
          <p className="mt-1 text-sm text-ink-muted">Platform telemetry, accounts, access audit, credit ledger and the external database mirror.</p>
        </div>
        <div className="ms-auto"><Tabs tabs={TABS} active={tab} onChange={setTab} /></div>
      </header>

      <div role="tabpanel" aria-label={`Admin ${tab}`}>
        {tab === "overview" ? <OverviewTab />
          : tab === "analytics" ? <AnalyticsTab />
            : tab === "users" ? <UsersTab />
              : tab === "logins" ? <LoginsTab />
                : tab === "purchases" ? <PurchasesTab />
                  : <ExternalDbTab />}
      </div>
    </div>
  );
}
