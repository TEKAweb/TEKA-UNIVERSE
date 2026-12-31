/**
 * TEKA UNIVERSE — central internationalization (Persian-first).
 *
 * One locale store, one dictionary per language, one writer of
 * `<html lang dir>`. Every user-facing string in the workspace chrome routes
 * through `t()` / `useT()`; server error codes are mapped to localized
 * messages by `localizedError()`, so an English API message never leaks into a
 * Persian screen.
 *
 * Resolution order for the active locale: the guest choice stored under
 * `teka.lang` → the signed-in account's `user.locale` (applied by the auth
 * store) → the product default, Persian.
 */
import { useCallback } from "react";
import { create } from "zustand";
import { fa, type MessageKey } from "./fa";

export type { MessageKey } from "./fa";
import { en } from "./en";

export type Locale = "fa" | "en";
export const DEFAULT_LOCALE: Locale = "fa";
export const LOCALE_KEY = "teka.lang";

const DICT: Record<Locale, Record<MessageKey, string>> = { fa, en };

function readStoredLocale(): Locale | null {
  try {
    const stored = localStorage.getItem(LOCALE_KEY);
    return stored === "fa" || stored === "en" ? stored : null;
  } catch {
    return null;
  }
}

/** The single writer of document direction and language. */
export function applyDocumentLocale(locale: Locale): void {
  if (typeof document === "undefined") return;
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === "fa" ? "rtl" : "ltr";
}

interface LocaleState {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

export const useLocaleStore = create<LocaleState>((set) => ({
  locale: readStoredLocale() ?? DEFAULT_LOCALE,
  setLocale: (locale) => {
    try { localStorage.setItem(LOCALE_KEY, locale); } catch { /* storage unavailable */ }
    applyDocumentLocale(locale);
    set({ locale });
  },
}));

/* the document is RTL from the very first frame — before React renders */
applyDocumentLocale(useLocaleStore.getState().locale);

export function getLocale(): Locale {
  return useLocaleStore.getState().locale;
}

export function setLocale(locale: Locale): void {
  useLocaleStore.getState().setLocale(locale);
}

export function isRtl(locale: Locale = getLocale()): boolean {
  return locale === "fa";
}

/** Reactive locale for components. */
export function useLocale(): Locale {
  return useLocaleStore((s) => s.locale);
}

function interpolate(text: string, vars?: Record<string, string | number>): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match));
}

export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  const text = DICT[locale]?.[key] ?? fa[key] ?? key;
  return interpolate(text, vars);
}

/** Non-reactive lookup — for event handlers, toasts and modules outside React. */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  return translate(getLocale(), key, vars);
}

/** Reactive lookup — re-renders when the language changes. */
export function useT() {
  const locale = useLocale();
  return useCallback((key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars), [locale]);
}

/* ── enums that leak into the UI ───────────────────────────────────────── */

const CATEGORY_KEYS = ["website", "landing", "portfolio", "shop", "dashboard", "blog", "other"] as const;
const STATUS_KEYS = ["draft", "published", "archived"] as const;

/** Localized label for a project category; unknown values pass through. */
export function categoryLabel(category: string, locale: Locale = getLocale()): string {
  return (CATEGORY_KEYS as readonly string[]).includes(category) ? translate(locale, `category.${category}` as MessageKey) : category;
}

/** Localized label for a project status; unknown values pass through. */
export function statusLabel(status: string, locale: Locale = getLocale()): string {
  return (STATUS_KEYS as readonly string[]).includes(status) ? translate(locale, `status.${status}` as MessageKey) : status;
}

/* ── numbers and dates ─────────────────────────────────────────────────── */

export function formatNumber(value: number, locale: Locale = getLocale(), options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(locale === "fa" ? "fa-IR" : "en-US", options).format(value);
}

export function formatDate(input: string | Date | null | undefined, locale: Locale = getLocale()): string {
  if (!input) return "—";
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(locale === "fa" ? "fa-IR" : "en-US", { year: "numeric", month: "short", day: "numeric" }).format(d);
}

/* ── API errors ────────────────────────────────────────────────────────── */

interface ErrorLike {
  status?: number;
  code?: string;
  message?: string;
  errors?: Record<string, string[]>;
}

const CODE_KEYS: Record<string, MessageKey> = {
  network_unreachable: "errors.network_unreachable",
  database_not_configured: "errors.database_not_configured",
  store_unavailable: "errors.store_unavailable",
  database_unavailable: "errors.database_unavailable",
  rate_limited: "errors.rate_limited",
  unauthenticated: "errors.unauthenticated",
  token_invalid: "errors.token_invalid",
  invalid_credentials: "errors.invalid_credentials",
  email_taken: "errors.email_taken",
  validation_failed: "errors.validation_failed",
  quota_exceeded: "errors.quota_exceeded",
  insufficient_credits: "errors.insufficient_credits",
  not_found: "errors.not_found",
  forbidden: "errors.forbidden",
  server_error: "errors.server_error",
  bad_request: "errors.bad_request",
  payments_pending_integration: "errors.payments_pending_integration",
  payments_not_configured: "errors.payments_not_configured",
  build_failed: "errors.build_failed",
  invalid_manifest: "errors.invalid_manifest",
  star_locked: "errors.star_locked",
};

/** Translates the server's validation detail for one field when its message
 *  is one of the known English phrases; unknown text is kept verbatim. */
function fieldMessage(messages: string[] | undefined, locale: Locale): string | null {
  if (!messages?.length) return null;
  const raw = messages.join(" · ");
  const lower = raw.toLowerCase();
  const known: Array<[RegExp, MessageKey]> = [
    [/valid email/, "errors.field.email"],
    [/already (taken|registered)/, "errors.email_taken"],
    [/password/i, "errors.field.password"],
    [/2-60 characters|must be 1-120/, "errors.field.name"],
  ];
  for (const [re, key] of known) if (re.test(lower)) return translate(locale, key);
  return raw;
}

/** Localized, human message for any thrown API error. Field-level validation
 *  detail wins over the generic code message; unknown text is kept verbatim. */
export function localizedError(err: unknown, locale: Locale = getLocale()): string {
  const e = (err ?? {}) as ErrorLike;
  if (e.errors) {
    const parts = Object.values(e.errors)
      .map((messages) => fieldMessage(messages, locale))
      .filter((v): v is string => Boolean(v));
    if (parts.length) return parts.join(" · ");
  }
  const key = CODE_KEYS[e.code ?? ""];
  if (key) return translate(locale, key);
  if (e.status === 0) return translate(locale, "errors.network_unreachable");
  if (e.status === 401) return translate(locale, "errors.unauthenticated");
  if (e.status === 403) return translate(locale, "errors.forbidden");
  if (e.status === 404) return translate(locale, "errors.not_found");
  if (e.status === 429) return translate(locale, "errors.rate_limited");
  if (e.status === 503) return translate(locale, "errors.database_unavailable");
  if (e.status && e.status >= 500) return translate(locale, "errors.server_error");
  return e.message?.trim() || translate(locale, "errors.server_error");
}
