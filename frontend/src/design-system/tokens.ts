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
  glowViolet: "0 0 0 1px rgb(134 87 255 / 0.35), 0 8px 40px -6px rgb(134 87 255 / 0.45)",
  glowCyber: "0 0 0 1px rgb(75 157 255 / 0.35), 0 8px 40px -6px rgb(75 157 255 / 0.45)",
  glowGold: "0 0 0 1px rgb(230 188 95 / 0.40), 0 8px 44px -6px rgb(230 188 95 / 0.42)",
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

export function applyTheme(mode: ThemeMode): void {
  const prefersLight = typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: light)").matches;
  const resolved = mode === "system" ? (prefersLight ? "light" : "dark") : mode;
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.dataset.theme = resolved;
  try {
    localStorage.setItem("teka.theme", mode);
  } catch {
    /* private mode — ignore */
  }
}

export function resolvedTheme(): "dark" | "light" {
  const prefersLight = typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: light)").matches;
  const stored = (typeof localStorage !== "undefined" && localStorage.getItem("teka.theme")) as ThemeMode | null;
  const mode = stored && stored !== "system" ? stored : prefersLight ? "light" : "dark";
  return mode === "light" ? "light" : "dark";
}
