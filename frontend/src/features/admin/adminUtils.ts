/**
 * Admin panel pure helpers (docs/ADMIN.md). Kept dependency-free so the
 * analytics rendering can be unit-tested without a DOM (mirrors the repo's
 * engine-test pattern).
 */

export type AdminTabId = "overview" | "analytics" | "users" | "logins" | "purchases" | "external";

export type LoginEvent = "register" | "login" | "login_failed" | "logout";
export type LedgerKind = "grant" | "spend" | "refund";

/** Normalize a metric series into 0–100 bar heights. Non-zero values get a
 *  3% floor so single events stay visible; an all-zero series stays flat at 0. */
export function barHeights(values: number[]): number[] {
  const max = Math.max(0, ...values);
  if (max <= 0) return values.map(() => 0);
  return values.map((v) => {
    if (v <= 0) return 0;
    return Math.max(3, Math.round((v / max) * 100));
  });
}

/** Compact counter for stat tiles: 0→"0", 999→"999", 1234→"1.2k", 12500→"12.5k", 1200000→"1.2m". */
export function compact(n: number): string {
  if (!Number.isFinite(n)) return "0";
  if (Math.abs(n) >= 1_000_000) return trim1(n / 1_000_000) + "m";
  if (Math.abs(n) >= 1_000) return trim1(n / 1_000) + "k";
  return String(n);
}

function trim1(v: number): string {
  const rounded = Math.round(v * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

const EVENT_TONES: Record<LoginEvent, "success" | "cyber" | "danger" | "neutral"> = {
  register: "cyber",
  login: "success",
  login_failed: "danger",
  logout: "neutral",
};

export function eventTone(event: string): "success" | "cyber" | "danger" | "neutral" {
  return EVENT_TONES[event as LoginEvent] ?? "neutral";
}

const KIND_TONES: Record<LedgerKind, "success" | "danger" | "violet"> = {
  grant: "success",
  spend: "danger",
  refund: "violet",
};

export function kindTone(kind: string): "success" | "danger" | "violet" {
  return KIND_TONES[kind as LedgerKind] ?? "violet";
}

/** Hard-truncate long user agents / URLs for table cells. Result length ≤ max. */
export function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, Math.max(0, max - 1)) + "…";
}

/** The analytics metrics the chart can render, with display labels. */
export const METRICS = [
  { key: "signups", label: "Signups" },
  { key: "logins", label: "Logins" },
  { key: "failed_logins", label: "Failed logins" },
  { key: "generations", label: "Generations" },
  { key: "credits_granted", label: "Credits granted" },
] as const;

export type MetricKey = (typeof METRICS)[number]["key"];

export function metricLabel(key: string): string {
  return METRICS.find((m) => m.key === key)?.label ?? key;
}
