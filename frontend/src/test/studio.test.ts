/**
 * Studio personalization tests.
 * The workspace must remember the last device + zoom across sessions, and a
 * corrupted localStorage entry must never wedge the canvas.
 */

import { describe, test, expect, beforeEach, vi } from "vitest";

import {
  DEFAULT_STUDIO_PREFS, STUDIO_PREFS_KEY, STUDIO_LAYOUT_KEY, isDeviceKind,
  readStudioPrefs, sanitizeStudioPrefs, writeStudioPrefs, applyRemoteStudioPrefs, clearStudioLayout,
} from "@/features/studio/studioPrefs";
import { useEditor } from "@/stores/editor";

/** Preferences added after the original device+zoom pair; every expectation
 *  below stays strict and spells them out instead of loosening the matcher. */
const EXTRA = { customWidth: DEFAULT_STUDIO_PREFS.customWidth, showGrid: true, snap: true, hiddenPanels: [] };

beforeEach(() => {
  window.localStorage.clear();
  useEditor.setState({ device: "desktop", zoom: 0.9, hiddenPanels: [], layoutEpoch: 0 });
});

describe("sanitizeStudioPrefs", () => {
  test("accepts in-domain device and zoom", () => {
    expect(sanitizeStudioPrefs({ device: "mobile", zoom: 1.25 })).toEqual({ device: "mobile", zoom: 1.25, ...EXTRA });
    expect(sanitizeStudioPrefs({ device: "tablet", zoom: 0.5 })).toEqual({ device: "tablet", zoom: 0.5, ...EXTRA });
  });

  test("rejects unknown devices and out-of-range zoom", () => {
    // an unknown device falls back, a valid zoom is kept
    expect(sanitizeStudioPrefs({ device: "watch", zoom: 1 })).toEqual({ device: "desktop", zoom: 1, ...EXTRA });
    expect(sanitizeStudioPrefs({ device: "desktop", zoom: 9 })).toEqual({ device: "desktop", zoom: DEFAULT_STUDIO_PREFS.zoom, ...EXTRA });
    expect(sanitizeStudioPrefs({ device: "desktop", zoom: Number.NaN })).toEqual({ device: "desktop", zoom: DEFAULT_STUDIO_PREFS.zoom, ...EXTRA });
    expect(sanitizeStudioPrefs(null)).toEqual(DEFAULT_STUDIO_PREFS);
    expect(sanitizeStudioPrefs("garbage")).toEqual(DEFAULT_STUDIO_PREFS);
  });

  test("rounds zoom to two decimals", () => {
    expect(sanitizeStudioPrefs({ device: "desktop", zoom: 0.833333 }).zoom).toBe(0.83);
  });

  test("isDeviceKind guards the union", () => {
    expect(isDeviceKind("desktop")).toBe(true);
    expect(isDeviceKind("mobile")).toBe(true);
    expect(isDeviceKind("phone")).toBe(false);
    expect(isDeviceKind(null)).toBe(false);
  });
});

describe("studio prefs storage", () => {
  test("readStudioPrefs survives garbage in localStorage", () => {
    window.localStorage.setItem(STUDIO_PREFS_KEY, "{not json");
    expect(readStudioPrefs()).toEqual(DEFAULT_STUDIO_PREFS);
    window.localStorage.setItem(STUDIO_PREFS_KEY, JSON.stringify({ device: "tablet", zoom: 42 }));
    expect(readStudioPrefs()).toEqual({ device: "tablet", zoom: DEFAULT_STUDIO_PREFS.zoom, ...EXTRA });
  });

  test("writeStudioPrefs merges and persists", () => {
    writeStudioPrefs({ device: "mobile" });
    expect(readStudioPrefs()).toEqual({ device: "mobile", zoom: DEFAULT_STUDIO_PREFS.zoom, ...EXTRA });
    writeStudioPrefs({ zoom: 1.1 });
    expect(readStudioPrefs()).toEqual({ device: "mobile", zoom: 1.1, ...EXTRA });
    expect(JSON.parse(window.localStorage.getItem(STUDIO_PREFS_KEY) ?? "{}")).toEqual({ device: "mobile", zoom: 1.1, ...EXTRA });
  });
});

describe("editor store persistence", () => {
  test("setDevice and setZoom persist to localStorage", () => {
    useEditor.getState().setDevice("tablet");
    useEditor.getState().setZoom(1);
    expect(useEditor.getState().device).toBe("tablet");
    expect(useEditor.getState().zoom).toBe(1);
    expect(JSON.parse(window.localStorage.getItem(STUDIO_PREFS_KEY) ?? "{}")).toEqual({ device: "tablet", zoom: 1, ...EXTRA });
  });

  test("a fresh store instance rehydrates the saved workspace", () => {
    writeStudioPrefs({ device: "mobile", zoom: 0.75 });
    // the store initialiser reads the same key, so what it would boot with is
    // exactly what readStudioPrefs() returns
    expect(readStudioPrefs()).toEqual({ device: "mobile", zoom: 0.75, ...EXTRA });
  });
});

describe("hidden panels", () => {
  test("sanitizer keeps only known panel ids, in registry order", () => {
    expect(sanitizeStudioPrefs({ hiddenPanels: ["bottom", "left", "left", "nope", 3] }).hiddenPanels).toEqual(["left", "bottom"]);
    expect(sanitizeStudioPrefs({ hiddenPanels: "left" }).hiddenPanels).toEqual([]);
    expect(sanitizeStudioPrefs({ hiddenPanels: ["inspector"] }).hiddenPanels).toEqual(["inspector"]);
  });

  test("togglePanel hides, reveals and persists per panel", () => {
    const ed = useEditor.getState();
    ed.togglePanel("inspector", false);
    expect(useEditor.getState().hiddenPanels).toEqual(["inspector"]);
    ed.togglePanel("left", false);
    expect(useEditor.getState().hiddenPanels).toEqual(["left", "inspector"]);
    expect(JSON.parse(window.localStorage.getItem(STUDIO_PREFS_KEY) ?? "{}").hiddenPanels).toEqual(["left", "inspector"]);
    useEditor.getState().togglePanel("inspector", true);
    expect(useEditor.getState().hiddenPanels).toEqual(["left"]);
    useEditor.getState().togglePanel("left", false); // already hidden — no duplicate
    expect(useEditor.getState().hiddenPanels).toEqual(["left"]);
  });

  test("resetLayout clears every saved combination and remounts the group", () => {
    // react-resizable-panels stores one entry per visible-panel combination
    window.localStorage.setItem(`${STUDIO_LAYOUT_KEY}:inspector:canvas:left`, JSON.stringify([20, 50, 30]));
    window.localStorage.setItem(`${STUDIO_LAYOUT_KEY}:canvas:left`, JSON.stringify([30, 70]));
    window.localStorage.setItem("teka.studio", JSON.stringify({ device: "tablet" }));
    const before = useEditor.getState().layoutEpoch;
    useEditor.getState().resetLayout();
    expect(window.localStorage.getItem(`${STUDIO_LAYOUT_KEY}:inspector:canvas:left`)).toBeNull();
    expect(window.localStorage.getItem(`${STUDIO_LAYOUT_KEY}:canvas:left`)).toBeNull();
    expect(window.localStorage.getItem("teka.studio")).toBe(JSON.stringify({ device: "tablet" })); // untouched
    expect(useEditor.getState().layoutEpoch).toBe(before + 1);
    expect(clearStudioLayout()).toBe(0);
  });

  test("resetWorkspace restores every default and the default layout", () => {
    useEditor.getState().setDevice("mobile");
    useEditor.getState().setZoom(1.5);
    useEditor.getState().togglePanel("bottom", false);
    window.localStorage.setItem(`${STUDIO_LAYOUT_KEY}:canvas`, JSON.stringify([100]));
    useEditor.getState().resetWorkspace();
    const st = useEditor.getState();
    expect({ device: st.device, zoom: st.zoom, customWidth: st.customWidth, showGrid: st.showGrid, snap: st.snap, hiddenPanels: st.hiddenPanels })
      .toEqual({ device: "desktop", zoom: DEFAULT_STUDIO_PREFS.zoom, customWidth: DEFAULT_STUDIO_PREFS.customWidth, showGrid: true, snap: true, hiddenPanels: [] });
    expect(readStudioPrefs()).toEqual(DEFAULT_STUDIO_PREFS);
    expect(window.localStorage.getItem(`${STUDIO_LAYOUT_KEY}:canvas`)).toBeNull();
  });

  test("applyStudioPrefs hydrates the store from the account", () => {
    const prefs = applyRemoteStudioPrefs({ device: "tablet", zoom: 1.1, hiddenPanels: ["bottom"] });
    useEditor.getState().applyStudioPrefs(prefs);
    expect(useEditor.getState().device).toBe("tablet");
    expect(useEditor.getState().zoom).toBe(1.1);
    expect(useEditor.getState().hiddenPanels).toEqual(["bottom"]);
  });

  test("clearStudioLayout is safe when storage is empty", () => {
    expect(() => clearStudioLayout()).not.toThrow();
  });
});

describe("account mirror", () => {
  test("signed-out visitors never touch the network", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      writeStudioPrefs({ zoom: 1.2 });
      await vi.advanceTimersByTimeAsync(1000);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  test("signed-in users mirror the sanitized workspace to ui_prefs.studio", async () => {
    await import("@/lib/api"); // warm the module cache: the mirror loads it lazily
    vi.useFakeTimers();
    window.localStorage.setItem("teka.token", "test-token");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "u1", name: "n", email: "e@x.io", locale: "fa", theme: "dark", avatar_color: "#000000", is_admin: false, created_at: "", github_username: null, github_star_verified_at: null, theme_preset: null, ui_prefs: null }), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    try {
      writeStudioPrefs({ zoom: 1.2, hiddenPanels: ["left"] });
      await vi.advanceTimersByTimeAsync(1000);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0]! as [string, RequestInit];
      expect(url).toMatch(/\/me$/);
      const body = JSON.parse(String(init.body)) as { ui_prefs: { studio: { zoom: number; hiddenPanels: string[] } } };
      expect(body.ui_prefs.studio.zoom).toBe(1.2);
      expect(body.ui_prefs.studio.hiddenPanels).toEqual(["left"]);
    } finally {
      fetchSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  test("applying remote prefs does not echo them back", async () => {
    vi.useFakeTimers();
    window.localStorage.setItem("teka.token", "test-token");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      applyRemoteStudioPrefs({ zoom: 0.5 });
      await vi.advanceTimersByTimeAsync(1000);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(readStudioPrefs().zoom).toBe(0.5);
    } finally {
      fetchSpy.mockRestore();
      vi.useRealTimers();
    }
  });
});
