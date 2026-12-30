/**
 * TEKA UNIVERSE — appearance layer tests (Personalization Studio).
 * Covers the security-hotfix contract:
 *  - the preset registry holds exactly the 32 server-validated presets
 *  - unknown preset ids fall back to the mode default (client-side resilience)
 *  - presets are mode-scoped: a preset authored for the other mode never fights it
 *  - dark / light / system modes resolve correctly
 *  - density, font scale and motion domains match the server validation
 *  - prefers-reduced-motion is honored (standard → minimal)
 */

import { describe, test, expect, beforeEach, afterEach, vi } from "vitest";

import {
  THEME_PRESETS, THEME_FAMILIES, DEFAULT_PRESETS, getPreset, presetsForMode,
  hexToTriplet, sanitizePrefs, readStoredPrefs,
} from "@/design-system/themes";
import { applyAppearance, readStoredMode, resolvedTheme } from "@/design-system/tokens";

type MediaMatcher = { matches: boolean; addEventListener: () => void; removeEventListener: () => void };

function stubMatchMedia(map: Record<string, boolean>) {
  vi.stubGlobal("matchMedia", (query: string): MediaMatcher => ({
    matches: map[query] ?? false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("preset registry", () => {
  test("holds exactly 32 presets with unique server-safe ids", () => {
    expect(THEME_PRESETS).toHaveLength(32);
    const ids = THEME_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(32);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9][a-z0-9-]{1,39}$/);
  });

  test("20 dark presets and 12 light presets", () => {
    expect(presetsForMode("dark")).toHaveLength(20);
    expect(presetsForMode("light")).toHaveLength(12);
  });

  test("the mode defaults exist in the registry", () => {
    expect(getPreset(DEFAULT_PRESETS.dark)?.mode).toBe("dark");
    expect(getPreset(DEFAULT_PRESETS.light)?.mode).toBe("light");
  });

  test("unknown preset ids resolve to null (never a guessed theme)", () => {
    expect(getPreset("definitely-not-a-preset")).toBeNull();
    expect(getPreset(null)).toBeNull();
    expect(getPreset("")).toBeNull();
  });

  test("every preset defines all 21 token slots as hex/rgb strings", () => {
    for (const p of THEME_PRESETS) {
      for (const key of ["bg", "bg2", "surface", "surface2", "ink", "inkMuted", "primary", "primarySoft", "primaryDeep", "secondary", "secondarySoft", "secondaryDeep", "accent", "accentSoft", "accentDeep", "success", "warning", "danger"] as const) {
        expect(p[key], `${p.id}.${key}`).toMatch(/^#[0-9a-fA-F]{6}$/);
      }
      for (const key of ["line", "lineStrong"] as const) {
        expect(p[key], `${p.id}.${key}`).toMatch(/^\d+ \d+ \d+ \/ \d/);
      }
    }
  });

  test("theme families cover all presets without gaps", () => {
    const families = new Set(THEME_FAMILIES);
    for (const p of THEME_PRESETS) expect(families.has(p.family), p.family).toBe(true);
    expect(families.size).toBeGreaterThan(3);
  });
});

describe("UI prefs domains (server-aligned)", () => {
  test("sanitizePrefs accepts exactly the server's value domains", () => {
    expect(sanitizePrefs({ density: "compact", font_scale: 0.85, motion: "minimal" })).toEqual({ density: "compact", font_scale: 0.85, motion: "minimal" });
    expect(sanitizePrefs({ density: "spacious", font_scale: 1.35, motion: "vivid" })).toEqual({ density: "spacious", font_scale: 1.35, motion: "vivid" });
  });

  test("sanitizePrefs rejects out-of-domain values", () => {
    expect(sanitizePrefs({ density: "cozy" })).toEqual({});
    expect(sanitizePrefs({ motion: "hyperspeed" })).toEqual({});
    expect(sanitizePrefs({ font_scale: 0.84 })).toEqual({});
    expect(sanitizePrefs({ font_scale: 1.36 })).toEqual({});
    expect(sanitizePrefs({ font_scale: Number.NaN })).toEqual({});
    expect(sanitizePrefs(null)).toEqual({});
    expect(sanitizePrefs("garbage")).toEqual({});
  });

  test("partial input keeps only valid fields", () => {
    expect(sanitizePrefs({ density: "compact", nonsense: true })).toEqual({ density: "compact" });
  });

  test("readStoredPrefs survives garbage in localStorage", () => {
    window.localStorage.setItem("teka.uiPrefs", "{not json");
    expect(readStoredPrefs()).toEqual({});
    window.localStorage.setItem("teka.uiPrefs", JSON.stringify({ density: "compact", font_scale: 9 }));
    expect(readStoredPrefs()).toEqual({ density: "compact" });
  });
});

describe("applyAppearance runtime", () => {
  test("all 32 presets apply their full token set to the document", () => {
    for (const preset of THEME_PRESETS) {
      stubMatchMedia({});
      applyAppearance({ mode: preset.mode, presetId: preset.id }); // mode-scoped, like the UI gallery
      const style = document.documentElement.style;
      expect(style.getPropertyValue("--tk-primary").trim()).toBe(hexToTriplet(preset.primary));
      expect(style.getPropertyValue("--tk-bg").trim()).toBe(hexToTriplet(preset.bg));
      expect(document.documentElement.dataset.themePreset).toBe(preset.id);
      expect(document.documentElement.dataset.density).toBeTruthy();
      expect(document.documentElement.dataset.motion).toBeTruthy();
    }
  });

  test("unknown preset ids fall back to the mode default instead of breaking", () => {
    stubMatchMedia({});
    applyAppearance({ mode: "dark", presetId: "stale-unknown-id" });
    expect(document.documentElement.dataset.themePreset).toBe(DEFAULT_PRESETS.dark);
  });

  test("a preset authored for the other mode is replaced by the mode default", () => {
    stubMatchMedia({});
    applyAppearance({ mode: "light", presetId: "nebula" }); // dark preset in light mode
    expect(document.documentElement.dataset.themePreset).toBe(DEFAULT_PRESETS.light);
    applyAppearance({ mode: "dark", presetId: "porcelain" }); // light preset in dark mode
    expect(document.documentElement.dataset.themePreset).toBe(DEFAULT_PRESETS.dark);
  });

  test("dark / light / system modes resolve", () => {
    applyAppearance({ mode: "dark" });
    expect(resolvedTheme()).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(readStoredMode()).toBe("dark");

    applyAppearance({ mode: "light" });
    expect(resolvedTheme()).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    // system follows the (stubbed) OS preference
    stubMatchMedia({ "(prefers-color-scheme: light)": true });
    applyAppearance({ mode: "system" });
    expect(resolvedTheme()).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");

    stubMatchMedia({ "(prefers-color-scheme: light)": false });
    applyAppearance({ mode: "system" });
    expect(resolvedTheme()).toBe("dark");
    expect(readStoredMode()).toBe("system");
  });

  test("density and font scale persist through the runtime", () => {
    stubMatchMedia({});
    applyAppearance({ prefs: { density: "spacious", font_scale: 1.2, motion: "calm" } });
    expect(document.documentElement.dataset.density).toBe("spacious");
    expect(document.documentElement.dataset.motion).toBe("calm");
    expect(document.documentElement.style.getPropertyValue("--tk-font-scale").trim()).toBe("1.2");
    expect(JSON.parse(window.localStorage.getItem("teka.uiPrefs") ?? "{}")).toEqual({ density: "spacious", font_scale: 1.2, motion: "calm" });
  });

  test("prefers-reduced-motion forces minimal even when standard is chosen", () => {
    stubMatchMedia({ "(prefers-reduced-motion: reduce)": true });
    applyAppearance({ prefs: { motion: "standard" } });
    expect(document.documentElement.dataset.motion).toBe("minimal");
    // vivid stays vivid — explicit user intent outranks the OS hint
    applyAppearance({ prefs: { motion: "vivid" } });
    expect(document.documentElement.dataset.motion).toBe("vivid");
  });

  test("partial pref updates never lose stored values", () => {
    stubMatchMedia({});
    applyAppearance({ prefs: { density: "compact", font_scale: 0.9 } });
    applyAppearance({ prefs: { motion: "calm" } });
    const stored = JSON.parse(window.localStorage.getItem("teka.uiPrefs") ?? "{}");
    expect(stored).toEqual({ density: "compact", font_scale: 0.9, motion: "calm" });
  });
});
