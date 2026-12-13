import { useEffect } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bell, CreditCard, FolderKanban, LayoutDashboard, LogOut, Menu, Moon, Search,
  Settings, ShieldCheck, Sparkles, Sun, Waves, X,
} from "lucide-react";
import { useUi } from "@/stores/ui";
import { useAuth } from "@/stores/auth";
import { CommandPalette } from "./CommandPalette";
import { Button } from "@/components/ui/Button";
import { Badge, Kbd, RingProgress } from "@/components/ui/primitives";
import { TekaPrism } from "@/components/Brand";
import { useHotkey } from "@/hooks";
import { applyAppearance } from "@/design-system/tokens";
import { cn, initials } from "@/lib/utils";
import { useState } from "react";
import { api } from "@/lib/api";
import type { AppNotification } from "@/lib/types";

const NAV = [
  { to: "/app", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/generate", label: "Generate", icon: Sparkles },
  { to: "/motion-lab", label: "Motion Lab", icon: Waves },
  { to: "/app?view=projects", label: "Projects", icon: FolderKanban },
  { to: "/settings", label: "Settings", icon: Settings },
];

const ADMIN_NAV = { to: "/admin", label: "Admin", icon: ShieldCheck, end: false };

function NotificationsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [items, setItems] = useState<AppNotification[]>([]);
  useEffect(() => {
    if (!open) return;
    api.notifications().then(setItems).catch(() => setItems([]));
  }, [open]);
  if (!open) return null;
  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} />
      <div className="absolute right-0 top-12 z-40 w-80 tk-panel shadow-e3 animate-scale-in origin-top-right overflow-hidden">
        <div className="flex items-center justify-between px-4 h-11 border-b border-line">
          <span className="text-sm font-medium">Notifications</span>
          <button
            className="text-2xs text-ink-muted hover:text-ink"
            onClick={async () => { await api.markAllNotificationsRead(); setItems(items.map((i) => ({ ...i, read_at: new Date().toISOString() }))); }}
          >
            Mark all read
          </button>
        </div>
        <div className="max-h-72 overflow-y-auto">
          {items.length === 0 ? (
            <p className="text-xs text-ink-muted text-center py-6">Nothing yet</p>
          ) : (
            items.map((n) => (
              <button
                key={n.id}
                onClick={async () => { await api.markNotificationRead(n.id); n.read_at = new Date().toISOString(); setItems([...items]); }}
                className={cn("w-full text-left px-4 py-3 border-b border-line/50 hover:bg-surface-2/60 transition-colors", !n.read_at && "bg-violet/5")}
              >
                <p className="text-sm font-medium flex items-center gap-2">
                  {n.title}
                  {!n.read_at ? <span className="size-1.5 rounded-full bg-violet" /> : null}
                </p>
                <p className="text-xs text-ink-muted mt-0.5">{n.body}</p>
              </button>
            ))
          )}
        </div>
      </div>
    </>
  );
}

export function AppShell() {
  const { sidebarOpen, setSidebarOpen, paletteOpen, setPaletteOpen, notificationsOpen, setNotificationsOpen, themeMode, setThemeMode } = useUi();
  const { user, wallet } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useHotkey({ key: "n", meta: true }, () => navigate("/generate"));
  useEffect(() => { applyAppearance({ mode: themeMode }); }, [themeMode]);
  useEffect(() => { setSidebarOpen(false); setNotificationsOpen(false); }, [location.pathname, setSidebarOpen, setNotificationsOpen]);

  const credits = wallet?.balance ?? 0;
  const allowance = wallet?.monthly_allowance ?? 200;

  const Sidebar = (
    <aside className="flex h-full w-60 flex-col border-e border-line bg-bg-2/60">
      <div className="flex h-16 items-center gap-3 border-b border-line px-5">
        <NavLink to="/" className="group flex items-center gap-2.5 font-display text-sm font-bold tracking-wide">
          <span className="transition-transform duration-500 group-hover:rotate-90 group-hover:scale-110">
            <TekaPrism size={28} glow={false} aura={false} id="sidebar" />
          </span>
          <span className="tk-gradient-text">TEKA UNIVERSE</span>
        </NavLink>
        <button className="ms-auto lg:hidden text-ink-muted" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar"><X className="size-4" /></button>
      </div>
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {(user?.is_admin ? [...NAV, ADMIN_NAV] : NAV).map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={label}
            to={to}
            end={end}
            className={({ isActive }) => cn(
              "flex items-center gap-3 h-10 px-3 rounded-lg text-sm transition-colors",
              isActive && location.search === new URL(to, "https://x").search
                ? "bg-violet/15 text-ink font-medium"
                : to === "/app?view=projects" && location.search.includes("view=projects")
                  ? "bg-violet/15 text-ink font-medium"
                  : isActive
                    ? "bg-violet/15 text-ink font-medium"
                    : "text-ink-muted hover:text-ink hover:bg-surface-2/70",
            )}
          >
            <Icon className="size-4" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-line p-4 space-y-3">
        <div className="flex items-center gap-3">
          <RingProgress value={(credits / Math.max(1, allowance)) * 100} size={44} stroke={5}>
            <span className="text-2xs font-semibold">{credits}</span>
          </RingProgress>
          <div className="text-xs">
            <p className="font-medium">AI credits</p>
            <p className="text-ink-muted text-2xs">{credits} / {allowance} this cycle</p>
          </div>
        </div>
        <Button size="sm" className="w-full" onClick={() => navigate("/generate")} icon={<Sparkles className="size-3.5" />}>
          New generation
        </Button>
      </div>
    </aside>
  );

  return (
    <div className="flex h-full">
      <div className="hidden lg:flex h-full">{Sidebar}</div>
      {sidebarOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-obsidian/60 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
          <div className="absolute inset-y-0 start-0 animate-fade-in">{Sidebar}</div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="tk-hairline-glow relative flex h-16 shrink-0 items-center gap-3 border-b border-line bg-bg/70 backdrop-blur-xl px-4 lg:px-6">
          <button className="lg:hidden text-ink-muted" onClick={() => setSidebarOpen(true)} aria-label="Open sidebar"><Menu className="size-5" /></button>
          <button
            onClick={() => setPaletteOpen(true)}
            className="flex h-9 w-64 items-center gap-2.5 rounded-lg border border-line bg-surface-2/60 px-3 text-xs text-ink-muted hover:border-violet/40 transition-colors"
          >
            <Search className="size-3.5" />
            Search anything…
            <span className="ms-auto flex gap-1"><Kbd>⌘</Kbd><Kbd>K</Kbd></span>
          </button>
          <div className="ms-auto flex items-center gap-2">
            <Badge tone="violet" className="hidden sm:inline-flex"><CreditCard className="size-3" /> {credits} credits</Badge>
            <button
              className="grid size-9 place-items-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors"
              onClick={() => setThemeMode(themeMode === "dark" ? "light" : "dark")}
              aria-label="Toggle theme"
            >
              {themeMode === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
            <div className="relative">
              <button
                className="grid size-9 place-items-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors"
                onClick={() => setNotificationsOpen(!notificationsOpen)}
                aria-label="Notifications"
              >
                <Bell className="size-4" />
              </button>
              <NotificationsPanel open={notificationsOpen} onClose={() => setNotificationsOpen(false)} />
            </div>
            {user ? (
              <div className="flex items-center gap-2 ps-2 border-s border-line">
                <span
                  className="grid size-8 place-items-center rounded-full text-xs font-bold text-white"
                  style={{ background: `linear-gradient(135deg, ${user.avatar_color}, rgb(var(--tk-secondary)))` }}
                  aria-label={user.name}
                >
                  {initials(user.name)}
                </span>
                <span className="hidden md:block text-xs">
                  <span className="block font-medium leading-tight">{user.name}</span>
                  <span className="block text-ink-muted text-2xs">{user.email}</span>
                </span>
                <button
                  className="text-ink-muted hover:text-danger transition-colors p-1.5"
                  onClick={() => void useAuth.getState().logout()}
                  aria-label="Sign out"
                  title="Sign out"
                >
                  <LogOut className="size-4" />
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
