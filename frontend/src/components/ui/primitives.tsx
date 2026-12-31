import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { isRtl } from "@/i18n";
import { useMotion } from "@/design-system/motion";

export function Card({ className, children, ...rest }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("bg-surface/70 border border-line rounded-xl", className)} {...rest}>
      {children}
    </div>
  );
}

const badgeTones = {
  violet: "bg-violet/15 text-violet-soft border-violet/25",
  cyber: "bg-cyber/15 text-cyber-soft border-cyber/25",
  gold: "bg-gold/15 text-gold border-gold/30",
  success: "bg-success/15 text-success border-success/25",
  warning: "bg-warning/15 text-warning border-warning/25",
  danger: "bg-danger/15 text-danger border-danger/25",
  neutral: "bg-surface-2 text-ink-muted border-line",
} as const;

export function Badge({ tone = "neutral", className, children }: { tone?: keyof typeof badgeTones; className?: string; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-2xs font-medium", badgeTones[tone], className)}>
      {children}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex items-center h-5 px-1.5 rounded border border-line bg-surface-2 font-mono text-2xs text-ink-muted">
      {children}
    </kbd>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-block size-5 rounded-full border-2 border-line-strong border-t-violet animate-spin", className)}
      role="status"
      aria-label="loading"
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("rounded-lg bg-surface-2 animate-pulse", className)} aria-hidden />;
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  const motionKit = useMotion();
  return (
    <motion.div
      className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center"
      initial={motionKit.still ? false : { opacity: 0, y: 14, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={motionKit.springSoft}
    >
      {icon ? (
        <motion.div
          className="grid size-12 place-items-center rounded-xl border border-line bg-surface-2 text-ink-muted shadow-lux-sm"
          initial={motionKit.still ? false : { scale: 0.85 }}
          animate={{ scale: 1 }}
          transition={motionKit.spring}
        >
          {icon}
        </motion.div>
      ) : null}
      <h3 className="font-display font-semibold text-md">{title}</h3>
      {description ? <p className="max-w-sm text-sm leading-relaxed text-ink-muted">{description}</p> : null}
      {action}
    </motion.div>
  );
}

export function ProgressBar({ value, className, tone = "violet" }: { value: number; className?: string; tone?: "violet" | "cyber" | "success" }) {
  const bg = { violet: "from-violet to-violet-soft", cyber: "from-cyber to-cyber-soft", success: "from-success to-cyber" }[tone];
  return (
    <div className={cn("h-1.5 w-full rounded-full bg-surface-2 overflow-hidden", className)} role="progressbar" aria-valuenow={Math.round(value)}>
      <div className={cn("h-full rounded-full bg-gradient-to-r transition-[width] duration-500 ease-standard", bg)} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

export function RingProgress({ value, size = 72, stroke = 7, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.min(100, Math.max(0, value));
  return (
    <div className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--tk-line-strong))" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none"
          stroke="url(#ringGrad)" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (c * pct) / 100}
          className="transition-[stroke-dashoffset] duration-700 ease-standard"
        />
        <defs>
          <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#8657FF" />
            <stop offset="100%" stopColor="#4B9DFF" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn("relative h-5.5 w-10 h-[22px] rounded-full transition-colors duration-200", checked ? "bg-violet" : "bg-surface-2 border border-line")}
    >
      <span
        className={cn("absolute top-[2px] size-[16px] rounded-full bg-white shadow transition-all duration-200 ease-standard", checked ? "start-[20px]" : "start-[3px]")}
      />
    </button>
  );
}

export function Slider({ value, min, max, step = 1, onChange, className }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; className?: string }) {
  return (
    <input
      type="range"
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(e) => onChange(Number(e.target.value))}
      className={cn("w-full h-1.5 rounded-full appearance-none bg-surface-2 accent-violet cursor-pointer", className)}
      /* a native range fills from the inline start, so the track gradient must mirror under RTL */
      style={{ background: `linear-gradient(${isRtl() ? "to left" : "to right"}, #8657FF ${((value - min) / (max - min)) * 100}%, rgb(var(--tk-surface-2)) ${((value - min) / (max - min)) * 100}%)` }}
    />
  );
}

export function Tooltip({ label, children, side = "top" }: { label: string; children: ReactNode; side?: "top" | "bottom" }) {
  return (
    <span className="relative inline-flex group">
      {children}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute z-40 whitespace-nowrap rounded-md border border-line bg-surface px-2 py-1 text-2xs text-ink opacity-0 scale-95 transition-all duration-150 group-hover:opacity-100 group-hover:scale-100",
          side === "top" ? "bottom-full left-1/2 -translate-x-1/2 mb-1.5" : "top-full left-1/2 -translate-x-1/2 mt-1.5",
        )}
      >
        {label}
      </span>
    </span>
  );
}
