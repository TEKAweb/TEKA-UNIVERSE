import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useUi } from "@/stores/ui";
import { useProjects } from "@/stores/projects";
import { useMotion } from "@/design-system/motion";
import { Kbd } from "@/components/ui/primitives";
import { useHotkey } from "@/hooks";
import {
  ArrowRight, FolderKanban, LayoutDashboard, LogOut, Search, Sparkles, Wand2, Waves,
} from "lucide-react";
import { useAuth } from "@/stores/auth";
import { cn } from "@/lib/utils";
import { useT, type MessageKey } from "@/i18n";

interface Action {
  id: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  group: MessageKey;
  run: () => void;
}

export function CommandPalette() {
  const { paletteOpen, setPaletteOpen } = useUi();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { list } = useProjects();
  const motionKit = useMotion();
  const t = useT();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  // state (not a ref) so arrow-key navigation actually repaints the highlight
  const [activeIdx, setActiveIdx] = useState(0);

  useHotkey({ key: "k", meta: true }, () => setPaletteOpen(!paletteOpen));
  useEffect(() => {
    if (paletteOpen) {
      setQuery("");
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [paletteOpen]);

  const actions = useMemo<Action[]>(() => {
    const nav: Action[] = [
      { id: "nav-dash", label: t("palette.goDashboard"), icon: <LayoutDashboard className="size-4" />, group: "palette.groupNavigate", run: () => navigate("/app") },
      { id: "nav-projects", label: t("palette.browseProjects"), icon: <FolderKanban className="size-4" />, group: "palette.groupNavigate", run: () => navigate("/app?view=projects") },
      { id: "nav-generate", label: t("palette.generateAi"), icon: <Sparkles className="size-4" />, group: "palette.groupNavigate", run: () => navigate("/generate") },
      { id: "nav-motion", label: t("palette.openMotionLab"), icon: <Waves className="size-4" />, group: "palette.groupNavigate", run: () => navigate("/motion-lab") },
    ];
    const create: Action[] = [
      { id: "new-project", label: t("palette.newEmptyProject"), hint: "Ctrl N", icon: <Wand2 className="size-4" />, group: "palette.groupCreate", run: () => navigate("/generate?mode=blank") },
    ];
    const projects: Action[] = list.slice(0, 8).map((p) => ({
      id: `open-${p.id}`,
      label: p.name,
      icon: <FolderKanban className="size-4" />,
      group: "palette.groupProjects",
      run: () => navigate(`/studio/${p.id}`),
    }));
    const account: Action[] = user
      ? [{ id: "logout", label: t("nav.signOut"), icon: <LogOut className="size-4" />, group: "palette.groupAccount", run: () => void logout() }]
      : [];
    return [...nav, ...create, ...projects, ...account];
  }, [navigate, list, user, logout, t]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((a) => a.label.toLowerCase().includes(q));
  }, [actions, query]);

  const groups = useMemo(() => {
    const map = new Map<Action["group"], Action[]>();
    filtered.forEach((a) => {
      const arr = map.get(a.group) ?? [];
      arr.push(a);
      map.set(a.group, arr);
    });
    return [...map.entries()];
  }, [filtered]);

  const flat = groups.flatMap(([, items]) => items);

  if (!paletteOpen) return null;
  return (
    <AnimatePresence>
      <motion.div
        key="palette"
        className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[14vh]"
        role="dialog"
        aria-modal="true"
        aria-label={t("palette.title")}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: motionKit.duration }}
      >
        <div className="absolute inset-0 bg-obsidian/70 backdrop-blur-sm" onClick={() => setPaletteOpen(false)} />
        <motion.div
          className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-line tk-lux-glass"
          initial={motionKit.still ? false : { opacity: 0, y: -14, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
          transition={motionKit.spring}
        >
          <div className="flex h-12 items-center gap-3 border-b border-line px-4">
            <Search className="size-4 text-ink-muted" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); setActiveIdx((i) => Math.min(i + 1, flat.length - 1)); }
                if (e.key === "ArrowUp") { e.preventDefault(); setActiveIdx((i) => Math.max(i - 1, 0)); }
                if (e.key === "Enter" && flat[activeIdx]) { flat[activeIdx].run(); setPaletteOpen(false); }
                if (e.key === "Escape") setPaletteOpen(false);
              }}
              placeholder={t("palette.placeholder")}
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-ink-muted/60"
            />
            <Kbd>ESC</Kbd>
          </div>
          <div className="max-h-80 overflow-y-auto p-2">
            {flat.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-muted">{t("palette.noMatches")}</p>
            ) : (
              groups.map(([group, items]) => (
                <div key={group} className="mb-1">
                  <p className="px-3 pt-2 pb-1 text-2xs font-semibold uppercase tracking-wider text-ink-muted/70">{t(group)}</p>
                  {items.map((a) => {
                    const idx = flat.indexOf(a);
                    const active = idx === activeIdx;
                    return (
                      <button
                        key={a.id}
                        className={cn(
                          "flex h-9 w-full items-center gap-3 rounded-lg px-3 text-sm transition-colors",
                          active ? "bg-violet/15 text-ink" : "text-ink-muted hover:bg-surface-2/60 hover:text-ink",
                        )}
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => { a.run(); setPaletteOpen(false); }}
                      >
                        {a.icon}
                        <span className="flex-1 truncate text-start"><bdi>{a.label}</bdi></span>
                        {a.hint ? <Kbd>{a.hint}</Kbd> : <ArrowRight className="size-3.5 opacity-40 rtl:-scale-x-100" />}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
