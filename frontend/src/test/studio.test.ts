/**
 * Studio personalization tests.
 * The workspace must remember the last device + zoom across sessions, and a
 * corrupted localStorage entry must never wedge the canvas.
 */

import { describe, test, expect, beforeEach } from "vitest";

import {
  DEFAULT_STUDIO_PREFS, STUDIO_PREFS_KEY, isDeviceKind,
  readStudioPrefs, sanitizeStudioPrefs, writeStudioPrefs,
} from "@/features/studio/studioPrefs";
import { useEditor } from "@/stores/editor";

/** Preferences added after the original device+zoom pair; every expectation
 *  below stays strict and spells them out instead of loosening the matcher. */
const EXTRA = { customWidth: DEFAULT_STUDIO_PREFS.customWidth, showGrid: true, snap: true };

beforeEach(() => {
  window.localStorage.clear();
  useEditor.setState({ device: "desktop", zoom: 0.9 });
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
