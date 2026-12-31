/**
 * TEKA UNIVERSE — Design System tokens.
 * Single source of truth consumed by the app UI and the generation engine.
 */

export const palette = {
  obsidian: "#08090F",
  midnight: "#101321",
  violet: "#8657FF",
  violetSoft: "#A78BFF",
  violetDeep: "#5B34C4",
  cyber: "#4B9DFF",
  cyberSoft: "#7FB8FF",
  cyberDeep: "#1E66F5",
  ivory: "#F5F5FA",
  lavender: "#A7A2BC",
  gold: "#E6BC5F",
  goldSoft: "#F7DF9A",
  goldDeep: "#A87B24",
  success: "#2ECC8F",
  warning: "#F5C518",
  danger: "#E5486B",
} as const;

export const typography = {
  display: "Space Grotesk",
  body: "Inter",
  fa: "Vazirmatn",
  mono: "JetBrains Mono",
  scale: { xs: 12, sm: 13, base: 14.5, md: 16, lg: 18, xl: 20, "2xl": 24, "3xl": 30, "4xl": 38, "5xl": 48, "6xl": 60, "7xl": 76 },
} as const;

export const radius = { sm: 6, md: 10, lg: 14, xl: 20, "2xl": 28 } as const;

export const elevation = {
  e1: "0 1px 2px rgb(0 0 0 / 0.25)",
  e2: "0 4px 16px -2px rgb(0 0 0 / 0.35)",
  e3: "0 12px 40px -8px rgb(0 0 0 / 0.45)",
  e4: "0 24px 80px -12px rgb(0 0 0 / 0.55)",
  e5: "0 40px 120px -24px rgb(0 0 0 / 0.62)",
  /* soft, layered elevation — the "expensive" look: a tight contact shadow
     plus a wide ambient wash plus a 1px light catch on the top edge. */
  luxSm: "0 1px 2px rgb(0 0 0 / 0.18), 0 6px 20px -8px rgb(0 0 0 / 0.32)",
  luxMd: "0 2px 4px rgb(0 0 0 / 0.16), 0 18px 48px -16px rgb(0 0 0 / 0.42)",
  luxLg: "0 4px 8px rgb(0 0 0 / 0.14), 0 34px 90px -24px rgb(0 0 0 / 0.5)",
  glowViolet: "0 0 0 1px rgb(134 87 255 / 0.35), 0 8px 40px -6px rgb(134 87 255 / 0.45)",
  glowCyber: "0 0 0 1px rgb(75 157 255 / 0.35), 0 8px 40px -6px rgb(75 157 255 / 0.45)",
  glowGold: "0 0 0 1px rgb(230 188 95 / 0.40), 0 8px 44px -6px rgb(230 188 95 / 0.42)",
} as const;

/**
 * Motion vocabulary consumed by framer-motion. Every preset is tuned for the
 * same personality: quick to respond, never bouncy enough to feel playful in a
 * tool. `minimal` collapses to near-instant for reduced-motion users.
 */
export const motionPresets = {
  vivid: {
    spring: { type: "spring", stiffness: 320, damping: 28, mass: 0.85 },
    springSoft: { type: "spring", stiffness: 210, damping: 26, mass: 0.9 },
    duration: 0.42,
    stagger: 0.055,
  },
  standard: {
    spring: { type: "spring", stiffness: 280, damping: 30, mass: 0.9 },
    springSoft: { type: "spring", stiffness: 190, damping: 28, mass: 0.95 },
    duration: 0.34,
    stagger: 0.045,
  },
  calm: {
    spring: { type: "spring", stiffness: 200, damping: 34, mass: 1 },
    springSoft: { type: "spring", stiffness: 150, damping: 32, mass: 1 },
    duration: 0.26,
    stagger: 0.02,
  },
  minimal: {
    spring: { type: "tween", duration: 0.01, ease: "linear" },
    springSoft: { type: "tween", duration: 0.01, ease: "linear" },
    duration: 0.01,
    stagger: 0,
  },
} as const;

export type MotionPreset = keyof typeof motionPresets;

/** Studio chrome metrics — one place for the panel rhythm. */
export const studio = {
  panel: { leftWidth: 272, leftMin: 208, inspectorWidth: 328, inspectorMin: 248, canvasMin: 320 },
} as const;

export const motion = {
  duration: { instant: 0.12, fast: 0.2, base: 0.32, slow: 0.52, cinematic: 0.8 },
  easing: {
    standard: "cubic-bezier(0.2, 0.8, 0.2, 1)",
    entrance: "cubic-bezier(0.16, 1, 0.3, 1)",
    exit: "cubic-bezier(0.4, 0, 1, 1)",
    spring: "cubic-bezier(0.34, 1.56, 0.64, 1)",
  },
} as const;

export type ThemeMode = "dark" | "light" | "system";

import { DEFAULT_PRESETS, DEFAULT_UI_PREFS, getPreset, hexToTriplet, readStoredPrefs, sanitizePrefs, type MotionLevel, type UiPrefs } from "./themes";

export type { Density, MotionLevel, ThemePreset, UiPrefs } from "./themes";
export { DEFAULT_UI_PREFS, THEME_FAMILIES, THEME_PRESETS, presetsForMode, sanitizePrefs } from "./themes";

const PREFS_KEY = "teka.uiPrefs";
const PRESET_KEY = "teka.themePreset";

export function prefersReducedMotion(): boolean {
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function resolvedMode(mode: ThemeMode): "dark" | "light" {
  const prefersLight = typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: light)").matches;
  return mode === "system" ? (prefersLight ? "light" : "dark") : mode;
}

/**
 * v1.5 — the appearance runtime. One call applies the full personalization
 * state to the document: mode, color preset (via the token variables), UI
 * prefs (density / font scale / motion). Anything omitted falls back to what
 * is already stored locally, so partial updates never lose settings.
 */
export function applyAppearance(opts: { mode?: ThemeMode; presetId?: string | null; prefs?: UiPrefs | null } = {}): void {
  const root = document.documentElement;

  const mode = opts.mode ?? readStoredMode();
  const resolved = resolvedMode(mode);
  root.classList.toggle("dark", resolved === "dark");
  root.dataset.theme = resolved;
  try { localStorage.setItem("teka.theme", mode); } catch { /* private mode */ }

  const storedPreset = (() => {
    try { return localStorage.getItem(PRESET_KEY); } catch { return null; }
  })();
  const requestedId = opts.presetId !== undefined ? opts.presetId : storedPreset;
  let preset = getPreset(requestedId) ?? getPreset(DEFAULT_PRESETS[resolved]);
  // a preset authored for the other mode would fight the resolved mode
  if (!preset || preset.mode !== resolved) preset = getPreset(DEFAULT_PRESETS[resolved])!;
  try {
    if (requestedId) localStorage.setItem(PRESET_KEY, requestedId);
    else localStorage.removeItem(PRESET_KEY);
  } catch { /* ignore */ }

  const storedPrefs = readStoredPrefs();
  const clean = sanitizePrefs({ ...storedPrefs, ...(opts.prefs ?? {}) });
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(clean)); } catch { /* ignore */ }
  const prefs: Required<Omit<UiPrefs, "studio">> = { ...DEFAULT_UI_PREFS, ...clean };

  const v = root.style;
  v.setProperty("--tk-bg", hexToTriplet(preset.bg));
  v.setProperty("--tk-bg-2", hexToTriplet(preset.bg2));
  v.setProperty("--tk-surface", hexToTriplet(preset.surface));
  v.setProperty("--tk-surface-2", hexToTriplet(preset.surface2));
  v.setProperty("--tk-ink", hexToTriplet(preset.ink));
  v.setProperty("--tk-ink-muted", hexToTriplet(preset.inkMuted));
  v.setProperty("--tk-line", preset.line);
  v.setProperty("--tk-line-strong", preset.lineStrong);
  v.setProperty("--tk-primary", hexToTriplet(preset.primary));
  v.setProperty("--tk-primary-soft", hexToTriplet(preset.primarySoft));
  v.setProperty("--tk-primary-deep", hexToTriplet(preset.primaryDeep));
  v.setProperty("--tk-secondary", hexToTriplet(preset.secondary));
  v.setProperty("--tk-secondary-soft", hexToTriplet(preset.secondarySoft));
  v.setProperty("--tk-secondary-deep", hexToTriplet(preset.secondaryDeep));
  v.setProperty("--tk-accent", hexToTriplet(preset.accent));
  v.setProperty("--tk-accent-soft", hexToTriplet(preset.accentSoft));
  v.setProperty("--tk-accent-deep", hexToTriplet(preset.accentDeep));
  v.setProperty("--tk-success", hexToTriplet(preset.success));
  v.setProperty("--tk-warning", hexToTriplet(preset.warning));
  v.setProperty("--tk-danger", hexToTriplet(preset.danger));
  v.setProperty("--tk-font-scale", String(prefs.font_scale));

  root.dataset.themePreset = preset.id;
  root.dataset.density = prefs.density;
  const motion = prefs.motion === "standard" && prefersReducedMotion() ? "minimal" : prefs.motion;
  root.dataset.motion = motion;
  // Tell the framer-motion layer (design-system/motion.ts) that the level moved.
  document.dispatchEvent(new CustomEvent("teka:appearance"));
}

export function readStoredMode(): ThemeMode {
  try {
    const stored = localStorage.getItem("teka.theme");
    if (stored === "dark" || stored === "light" || stored === "system") return stored;
  } catch { /* ignore */ }
  return "dark";
}

export function readStoredPresetId(): string | null {
  try { return localStorage.getItem(PRESET_KEY); } catch { return null; }
}

/** Back-compat shim — the mode-only call sites keep working. */
export function applyTheme(mode: ThemeMode): void {
  applyAppearance({ mode });
}

export function resolvedTheme(): "dark" | "light" {
  return resolvedMode(readStoredMode());
}

/**
 * The motion level currently applied to the document. framer-motion call sites
 * read this instead of the OS query directly so the Personalization Studio
 * ("calm", "minimal"…) and prefers-reduced-motion stay in sync with one source.
 */
export function activeMotionLevel(): MotionLevel {
  const attr = typeof document !== "undefined" ? document.documentElement.dataset.motion : undefined;
  if (attr === "vivid" || attr === "standard" || attr === "calm" || attr === "minimal") return attr;
  const stored = readStoredPrefs().motion ?? DEFAULT_UI_PREFS.motion;
  return stored === "standard" && prefersReducedMotion() ? "minimal" : stored;
}
