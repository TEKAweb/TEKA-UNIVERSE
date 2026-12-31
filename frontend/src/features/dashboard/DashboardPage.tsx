import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { FolderKanban, FolderPlus, Plus, RefreshCw, Search, Settings2, Sparkles, Waves } from "lucide-react";
import { api } from "@/lib/api";
import type { StatsPayload } from "@/lib/types";
import { useAuth } from "@/stores/auth";
import { useProjects } from "@/stores/projects";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Input";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useLocale, useT, localizedError, formatNumber, categoryLabel, statusLabel } from "@/i18n";
import { ActivityList } from "./ActivityList";
import { NewProjectModal } from "./NewProjectModal";
import { ProjectCard } from "./ProjectCard";
import { StatsRow } from "./StatsRow";
import { StarGateCard } from "@/features/settings/StarGateCard";

const CATEGORIES = ["all", "website", "landing", "portfolio", "shop", "dashboard", "blog", "other"] as const;
const STATUSES = ["all", "draft", "published", "archived"] as const;

export default function DashboardPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const highlight = params.get("view") === "projects";
  const { user } = useAuth();
  const subscription = useAuth((s) => s.subscription);
  const locale = useLocale();
  const t = useT();
  const {
    list, loading: projectsLoading, error: projectsError,
    search, category, status,
  } = useProjects();

  const [stats, setStats] = useState<StatsPayload | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [searchInput, setSearchInput] = useState(() => useProjects.getState().search);
  const projectsRef = useRef<HTMLElement | null>(null);

  const loadStats = useCallback(async (initial = false) => {
    if (initial) setStatsLoading(true);
    setStatsError(null);
    try {
      setStats(await api.stats());
      void useAuth.getState().refresh();
    } catch (e) {
      setStatsError(localizedError(e));
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => { void loadStats(true); }, [loadStats]);
  useEffect(() => { void useProjects.getState().load(); }, []);

  // Debounced search → store (which reloads server-side).
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== useProjects.getState().search) useProjects.getState().setSearch(searchInput);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!highlight) return;
    const timer = setTimeout(() => {
      projectsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 400);
    return () => clearTimeout(timer);
  }, [highlight]);

  const filtersActive = search !== "" || category !== "all" || status !== "all";
  const firstName = user?.name.split(" ")[0] ?? t("common.friend");
  const hour = new Date().getHours();
  const greet = hour < 12 ? "dashboard.greet.morning" : hour < 18 ? "dashboard.greet.afternoon" : "dashboard.greet.evening";
  const summary = stats
    ? t("dashboard.summary", {
      projects: formatNumber(stats.stats.projects_count, locale),
      generations: formatNumber(stats.stats.generations_this_month, locale),
      credits: formatNumber(stats.stats.credits_balance, locale),
    })
    : t("dashboard.summaryFallback");

  const clearFilters = () => {
    setSearchInput("");
    useProjects.getState().setSearch("");
    useProjects.getState().setCategory("all");
    useProjects.getState().setStatus("all");
  };

  return (
    <div className="mx-auto w-full max-w-6xl p-5 lg:p-8">
      {/* GitHub Star Gate — free plan unlocks with a verified star */}
      {subscription?.status === "pending_star" ? (
        <div className="mb-6 motion-safe:animate-rise-in">
          <StarGateCard compact />
        </div>
      ) : null}

      {/* welcome hero — ambient aurora + date + quick actions */}
      <section className="tk-spotlight relative overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-violet/12 via-surface/60 to-cyber/10 p-6 lg:p-8">
        <div className="pointer-events-none absolute -end-20 -top-24 size-64 rounded-full bg-violet/20 blur-3xl motion-safe:animate-aurora" aria-hidden />
        <div className="pointer-events-none absolute -bottom-24 start-10 size-56 rounded-full bg-cyber/15 blur-3xl motion-safe:animate-aurora [animation-delay:-9s]" aria-hidden />
        <div className="relative">
          <div className="flex items-center gap-2">
            <p className="text-xs font-medium uppercase tracking-widest text-ink-muted">{t("dashboard.workspace")}</p>
            <span className="h-px w-8 bg-gradient-to-r from-violet/60 to-transparent" aria-hidden />
            <p className="text-xs text-ink-muted">
              {new Date().toLocaleDateString(locale === "fa" ? "fa-IR" : "en-US", { weekday: "long", month: "long", day: "numeric" })}
            </p>
          </div>
          <h1 className="mt-2 font-display text-3xl font-bold lg:text-4xl">
            {t(greet)}, <span className="tk-gradient-text">{firstName}</span>
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">{summary}</p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <Button icon={<Plus className="size-4" />} onClick={() => setCreateOpen(true)}>{t("dashboard.newProject")}</Button>
            <Button variant="outline" icon={<Sparkles className="size-4" />} onClick={() => navigate("/generate")}>
              {t("dashboard.generateAi")}
            </Button>
            <Button variant="outline" icon={<Waves className="size-4" />} onClick={() => navigate("/motion-lab")}>
              {t("nav.motionLab")}
            </Button>
            <Button variant="ghost" icon={<Settings2 className="size-4" />} onClick={() => navigate("/settings")}>
              {t("nav.settings")}
            </Button>
          </div>
        </div>
      </section>

      {/* stats */}
      <div className="mt-6">
        <StatsRow stats={stats} loading={statsLoading} error={statsError} locale={locale} onRetry={() => void loadStats()} />
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-[1fr_320px]">
        {/* projects */}
        <section
          id="projects"
          ref={projectsRef}
          className={cn("scroll-mt-4 rounded-2xl", highlight && "ring-1 ring-violet/50")}
        >
          <div className="flex items-center justify-between gap-3 py-3">
            <h2 className="font-display text-lg font-semibold">{t("dashboard.projects")}</h2>
            <span className="text-2xs text-ink-muted">
              {projectsLoading ? t("common.loading") : t(list.length === 1 ? "dashboard.projectCountOne" : "dashboard.projectCountMany", { count: formatNumber(list.length, locale) })}
            </span>
          </div>

          <Card className="mb-4 flex flex-wrap items-end gap-3 p-3.5">
            <div className="min-w-44 flex-1">
              <Label>{t("dashboard.search")}</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-muted" aria-hidden />
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={t("dashboard.searchPlaceholder")}
                  className="ps-9"
                  aria-label={t("dashboard.searchPlaceholder")}
                />
              </div>
            </div>
            <div className="w-40">
              <Label>{t("dashboard.category")}</Label>
              <Select value={category} onChange={(e) => useProjects.getState().setCategory(e.target.value)} aria-label={t("dashboard.category")}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c === "all" ? t("dashboard.allCategories") : categoryLabel(c)}</option>
                ))}
              </Select>
            </div>
            <div className="w-36">
              <Label>{t("dashboard.status")}</Label>
              <Select value={status} onChange={(e) => useProjects.getState().setStatus(e.target.value)} aria-label={t("dashboard.status")}>
                {STATUSES.map((st) => (
                  <option key={st} value={st}>{st === "all" ? t("dashboard.allStatuses") : statusLabel(st)}</option>
                ))}
              </Select>
            </div>
          </Card>

          {projectsError ? (
            <Card>
              <EmptyState
                icon={<RefreshCw className="size-5" />}
                title={t("dashboard.projectsUnavailable")}
                description={localizedError(projectsError)}
                action={<Button variant="outline" size="sm" onClick={() => void useProjects.getState().load()}>{t("common.retry")}</Button>}
              />
            </Card>
          ) : projectsLoading && list.length === 0 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <Card key={i} className="overflow-hidden p-0">
                  <Skeleton className="h-28 rounded-none" />
                  <div className="space-y-2 p-4">
                    <Skeleton className="h-3.5 w-32" />
                    <Skeleton className="h-2.5 w-20" />
                    <Skeleton className="h-5 w-full" />
                  </div>
                </Card>
              ))}
            </div>
          ) : list.length === 0 && !filtersActive ? (
            <Card>
              <EmptyState
                icon={<FolderKanban className="size-5" />}
                title={t("dashboard.noProjectsTitle")}
                description={t("dashboard.noProjectsBody")}
                action={
                  <div className="flex gap-2">
                    <Button size="sm" icon={<FolderPlus className="size-3.5" />} onClick={() => setCreateOpen(true)}>{t("dashboard.createFirst")}</Button>
                    <Button size="sm" variant="outline" icon={<Sparkles className="size-3.5" />} onClick={() => navigate("/generate")}>{t("dashboard.generateAi")}</Button>
                  </div>
                }
              />
            </Card>
          ) : list.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Search className="size-5" />}
                title={t("dashboard.noMatchesTitle")}
                description={t("dashboard.noMatchesBody")}
                action={<Button size="sm" variant="outline" onClick={clearFilters}>{t("dashboard.clearFilters")}</Button>}
              />
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {list.map((p, i) => (
                <ProjectCard key={p.id} project={p} index={i} onMutated={() => void loadStats()} />
              ))}
            </div>
          )}

          {list.length > 0 ? (
            <p className="mt-3 text-2xs text-ink-muted">{t("dashboard.pinHint")}</p>
          ) : null}
        </section>

        {/* recent activity */}
        <aside className="xl:pt-3">
          <h2 className="py-3 font-display text-lg font-semibold">{t("dashboard.recentActivity")}</h2>
          <Card className="px-4 py-2">
            {stats ? (
              <ActivityList items={stats.stats.recent_activity} locale={locale} />
            ) : statsError ? (
              <p className="py-6 text-center text-xs text-ink-muted">{t("dashboard.activityUnavailable")}</p>
            ) : (
              <div className="space-y-3 py-3">
                {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-8 w-full" />)}
              </div>
            )}
          </Card>
        </aside>
      </div>

      <NewProjectModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => {
          setCreateOpen(false);
          void loadStats();
          navigate(`/studio/${id}`);
        }}
      />
    </div>
  );
}
