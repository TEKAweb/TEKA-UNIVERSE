import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface TabDef { id: string; label: string; icon?: ReactNode; badge?: string | number }

export function Tabs({ tabs, active, onChange, className, compact }: { tabs: TabDef[]; active: string; onChange: (id: string) => void; className?: string; compact?: boolean }) {
  const [local, setLocal] = useState(active);
  const current = active ?? local;
  return (
    <div className={cn("flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)} role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={current === t.id}
          onClick={(e) => { if (onChange) onChange(t.id); else setLocal(t.id); e.currentTarget.blur(); }}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-lg transition-colors",
            compact ? "h-7 px-2 text-2xs" : "h-8 px-3 text-xs",
            current === t.id ? "bg-surface-2 text-ink font-medium" : "text-ink-muted hover:text-ink hover:bg-surface-2/60",
          )}
        >
          {t.icon}
          {t.label}
          {t.badge !== undefined ? (
            <span className="ms-0.5 rounded bg-violet/20 text-violet-soft px-1.5 text-2xs font-semibold">{t.badge}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
