import { useEffect } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell, CreditCard, FolderKanban, LayoutDashboard, LogOut, Menu, Moon, Search,
  Settings, ShieldCheck, Sparkles, Sun, Waves, X,
} from "lucide-react";
import { useUi } from "@/stores/ui";
import { useAuth } from "@/stores/auth";
import { useMotion } from "@/design-system/motion";
import { CommandPalette } from "./CommandPalette";
import { Button } from "@/components/ui/Button";
import { Badge, Kbd, RingProgress } from "@/components/ui/primitives";
import { TekaPrism } from "@/components/Brand";
import { cn, initials } from "@/lib/utils";
import { useLocale, useT, formatNumber, type MessageKey } from "@/i18n";
import { useHotkey } from "@/hooks";
import { applyAppearance } from "@/design-system/tokens";
import { useState } from "react";
import { api } from "@/lib/api";
import type { AppNotification } from "@/lib/types";

const NAV: ReadonlyArray<{ to: string; label: MessageKey; icon: typeof LayoutDashboard; end?: boolean }> = [
  { to: "/app", label: "nav.dashboard", icon: LayoutDashboard, end: true },
  { to: "/generate", label: "nav.generate", icon: Sparkles },
  { to: "/motion-lab", label: "nav.motionLab", icon: Waves },
  { to: "/app?view=projects", label: "nav.projects", icon: FolderKanban },
  { to: "/settings", label: "nav.settings", icon: Settings },
];

const ADMIN_NAV = { to: "/admin", label: "nav.admin" as MessageKey, icon: ShieldCheck, end: false };

/** Document direction — mobile drawer slides from the correct edge in RTL. */
function langDir(): "rtl" | "ltr" {
  return typeof document !== "undefined" && document.documentElement.dir === "rtl" ? "rtl" : "ltr";
}

function NotificationsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const motionKit = useMotion();
  const t = useT();
  useEffect(() => {
    if (!open) return;
    api.notifications().then(setItems).catch(() => setItems([]));
  }, [open]);

  return (
    <>
      {open ? <div className="fixed inset-0 z-30" onClick={onClose} /> : null}
      <AnimatePresence>
        {open ? (
          <motion.div
            key="notifications"
            role="dialog"
            aria-label={t("nav.notifications")}
            initial={motionKit.still ? false : { opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: motionKit.duration, ease: [0.16, 1, 0.3, 1] }}
            className="absolute end-0 top-12 z-40 w-80 origin-top-right overflow-hidden rounded-xl border border-line tk-lux-glass rtl:origin-top-left"
          >
            <div className="flex h-11 items-center justify-between border-b border-line px-4">
              <span className="text-sm font-medium">{t("nav.notifications")}</span>
              <button
                className="text-2xs text-ink-muted hover:text-ink"
                onClick={async () => { await api.markAllNotificationsRead(); setItems(items.map((i) => ({ ...i, read_at: new Date().toISOString() }))); }}
              >
                {t("nav.markAllRead")}
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto">
              {items.length === 0 ? (
                <p className="py-6 text-center text-xs text-ink-muted">{t("nav.noNotifications")}</p>
              ) : (
                items.map((n) => (
                  <button
                    key={n.id}
                    onClick={async () => { await api.markNotificationRead(n.id); n.read_at = new Date().toISOString(); setItems([...items]); }}
                    className={cn("w-full border-b border-line px-4 py-3 text-start transition-colors hover:bg-surface-2/60", !n.read_at && "bg-violet/5")}
                  >
                    <p className="flex items-center gap-2 text-sm font-medium">
                      {n.title}
                      {!n.read_at ? <span className="size-1.5 rounded-full bg-violet" /> : null}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-muted">{n.body}</p>
                  </button>
                ))
              )}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}

export function AppShell() {
  const { sidebarOpen, setSidebarOpen, paletteOpen, setPaletteOpen, notificationsOpen, setNotificationsOpen, themeMode, setThemeMode } = useUi();
  const { user, wallet } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const motionKit = useMotion();
  const t = useT();
  const locale = useLocale();
  /* the document language/direction is owned by the i18n store (one writer);
     the account's locale is synced into it by the auth store */

  useHotkey({ key: "n", meta: true }, () => navigate("/generate"));
  useEffect(() => { applyAppearance({ mode: themeMode }); }, [themeMode]);
  useEffect(() => { setSidebarOpen(false); setNotificationsOpen(false); }, [location.pathname, setSidebarOpen, setNotificationsOpen]);

  const credits = wallet?.balance ?? 0;
  const allowance = wallet?.monthly_allowance ?? 200;

  /** One active-state rule for every entry (query-aware for "Projects"). */
  const isActiveRoute = (to: string, end?: boolean): boolean => {
    const [path, query] = to.split("?");
    const pathMatched = end ? location.pathname === path : location.pathname.startsWith(path);
    if (!pathMatched) return false;
    if (!query) return !end || location.search === "";
    return location.search.includes(query);
  };

  const renderSidebar = (variant: "desktop" | "mobile") => (
    <aside className="tk-chrome flex h-full w-60 flex-col border-e border-line">
      <div className="flex h-16 items-center gap-3 border-b border-line px-5">
        <NavLink to="/" className="group flex items-center gap-2.5 font-display text-sm font-bold tracking-wide">
          <span className="transition-transform duration-500 group-hover:rotate-90 group-hover:scale-110">
            <TekaPrism size={28} glow={false} aura={false} id="sidebar" />
          </span>
          <span className="tk-gradient-text">TEKA UNIVERSE</span>
        </NavLink>
        <button className="ms-auto lg:hidden text-ink-muted" onClick={() => setSidebarOpen(false)} aria-label={t("nav.closeSidebar")}><X className="size-4" /></button>
      </div>
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {(user?.is_admin ? [...NAV, ADMIN_NAV] : NAV).map(({ to, label, icon: Icon, end }) => {
          const active = isActiveRoute(to, end);
          return (
            <NavLink
              key={to}
              to={to}
              end={end}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors",
                active ? "text-ink font-medium" : "text-ink-muted hover:text-ink hover:bg-surface-2/70",
              )}
            >
              {active ? (
                <motion.span
                  layoutId={`tk-nav-active-${variant}`}
                  className="absolute inset-0 rounded-lg bg-violet/15"
                  transition={motionKit.spring}
                  style={{ boxShadow: "inset 0 0 0 1px rgb(var(--tk-primary) / 0.22)" }}
                />
              ) : null}
              <Icon className={cn("relative z-10 size-4 transition-colors", active ? "text-violet-soft" : "")} />
              <span className="relative z-10">{t(label)}</span>
            </NavLink>
          );
        })}
      </nav>
      <div className="border-t border-line p-4 space-y-3">
        <div className="flex items-center gap-3">
          <RingProgress value={(credits / Math.max(1, allowance)) * 100} size={44} stroke={5}>
            <span className="text-2xs font-semibold">{formatNumber(credits, locale)}</span>
          </RingProgress>
          <div className="text-xs">
            <p className="font-medium">{t("nav.aiCredits")}</p>
            <p className="text-ink-muted text-2xs">{t("nav.cycleUsage", { credits: formatNumber(credits, locale), allowance: formatNumber(allowance, locale) })}</p>
          </div>
        </div>
        <Button size="sm" className="w-full" onClick={() => navigate("/generate")} icon={<Sparkles className="size-3.5" />}>
          {t("nav.newGeneration")}
        </Button>
      </div>
    </aside>
  );

  return (
    <div className="flex h-full">
      <div className="hidden lg:flex h-full">{renderSidebar("desktop")}</div>
      <AnimatePresence>
        {sidebarOpen ? (
          <div className="fixed inset-0 z-40 lg:hidden">
            <motion.div
              className="absolute inset-0 bg-obsidian/60 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: motionKit.duration }}
              onClick={() => setSidebarOpen(false)}
            />
            <motion.div
              className="absolute inset-y-0 start-0"
              initial={motionKit.still ? false : { x: langDir() === "rtl" ? 260 : -260 }}
              animate={{ x: 0 }}
              exit={{ x: langDir() === "rtl" ? 260 : -260 }}
              transition={motionKit.spring}
            >
              {renderSidebar("mobile")}
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="tk-chrome tk-chrome-inset tk-hairline-glow relative flex h-16 shrink-0 items-center gap-3 border-b border-line px-4 lg:px-6">
          <button className="grid size-9 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink lg:hidden" onClick={() => setSidebarOpen(true)} aria-label={t("nav.openSidebar")}><Menu className="size-5" /></button>
          <button
            onClick={() => setPaletteOpen(true)}
            className="group flex h-9 w-64 items-center gap-2.5 rounded-lg border border-line bg-surface-2/60 px-3 text-xs text-ink-muted transition-all duration-300 hover:border-violet/40 hover:bg-surface-2 hover:shadow-[0_0_24px_-10px_rgb(var(--tk-primary)/0.6)]"
          >
            <Search className="size-3.5 transition-colors group-hover:text-violet-soft" />
            <span className="flex-1 text-start">{t("nav.searchAnything")}</span>
            <span className="flex gap-1"><Kbd>⌘</Kbd><Kbd>K</Kbd></span>
          </button>
          <div className="ms-auto flex items-center gap-2">
            <Badge tone="violet" className="hidden sm:inline-flex"><CreditCard className="size-3" /> {t("nav.creditsBadge", { credits: formatNumber(credits, locale) })}</Badge>
            <button
              className="grid size-9 place-items-center rounded-lg text-ink-muted transition-all duration-300 hover:bg-surface-2 hover:text-ink hover:shadow-[0_0_20px_-8px_rgb(var(--tk-primary)/0.55)]"
              onClick={() => setThemeMode(themeMode === "dark" ? "light" : "dark")}
              aria-label={t("nav.toggleTheme")}
            >
              {themeMode === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
            <div className="relative">
              <button
                className="grid size-9 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink"
                onClick={() => setNotificationsOpen(!notificationsOpen)}
                aria-label={t("nav.notifications")}
                aria-expanded={notificationsOpen}
              >
                <Bell className="size-4" />
              </button>
              <NotificationsPanel open={notificationsOpen} onClose={() => setNotificationsOpen(false)} />
            </div>
            {user ? (
              <div className="flex items-center gap-2 border-s border-line ps-2">
                <span
                  className="grid size-8 place-items-center rounded-full text-xs font-bold text-white shadow-lux-sm"
                  style={{ background: `linear-gradient(135deg, ${user.avatar_color}, rgb(var(--tk-secondary)))` }}
                  aria-label={user.name}
                >
                  {initials(user.name)}
                </span>
                <span className="hidden text-xs md:block">
                  <span className="block font-medium leading-tight">{user.name}</span>
                  <span className="block text-2xs text-ink-muted"><bdi>{user.email}</bdi></span>
                </span>
                <button
                  className="p-1.5 text-ink-muted transition-colors hover:text-danger"
                  onClick={() => void useAuth.getState().logout()}
                  aria-label={t("nav.signOut")}
                  title={t("nav.signOut")}
                >
                  <LogOut className="size-4 rtl:-scale-x-100" />
                </button>
              </div>
            ) : null}
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
      <CommandPalette />
    </div>
  );
}
