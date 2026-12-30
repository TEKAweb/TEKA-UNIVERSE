import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  tone?: "default" | "danger";
  separatorBefore?: boolean;
}

export function DropdownMenu({
  trigger, items, align = "start",
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div className="relative inline-flex" ref={ref}>
      {trigger({ open, toggle: () => setOpen((v) => !v) })}
      {open ? (
        <div
          role="menu"
          className={cn(
            "absolute top-full mt-1.5 z-40 min-w-44 p-1.5 rounded-xl border border-line tk-lux-glass shadow-e3 animate-scale-in origin-top",
            align === "end" ? "end-0" : "start-0",
          )}
        >
          {items.map((item, i) => (
            <div key={item.label}>
              {item.separatorBefore && i > 0 ? <div className="my-1.5 h-px bg-line" /> : null}
              <button
                type="button"
                role="menuitem"
                onClick={() => { setOpen(false); item.onSelect(); }}
                className={cn(
                  "w-full flex items-center gap-2.5 px-2.5 h-8 rounded-lg text-sm transition-colors",
                  item.tone === "danger" ? "text-danger hover:bg-danger/10" : "text-ink hover:bg-surface-2",
                )}
              >
                {item.icon ? <span className="text-ink-muted">{item.icon}</span> : null}
                {item.label}
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
