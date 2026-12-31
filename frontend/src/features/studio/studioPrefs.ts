/**
 * Studio personalization — the "my workspace" memory.
 *
 * The panel layout is persisted by react-resizable-panels (its own storage
 * key). Everything else the user tunes while working lives here: the last
 * preview device, zoom, grid/snap, and which panels are visible. Values are
 * validated on read so a hand-edited or stale localStorage entry can never
 * wedge the canvas. When the user is signed in the same object is mirrored to
 * the profile (`ui_prefs.studio`) so the workspace follows them across devices.
 */

import type { DeviceKind } from "@/stores/editor";

export const STUDIO_PREFS_KEY = "teka.studio";

/** Side panels the user can hide; the canvas is always present. */
export const STUDIO_PANEL_IDS = ["left", "inspector", "bottom"] as const;
export type StudioPanelId = (typeof STUDIO_PANEL_IDS)[number];

export interface StudioPrefs {
  device: DeviceKind;
  zoom: number;
  /** Frame width for the custom viewport (px). */
  customWidth: number;
  /** Canvas grid overlay. */
  showGrid: boolean;
  /** Resize handles snap to an 8 px grid. */
  snap: boolean;
  /** Panels the user hid through the workspace menu (stored sorted). */
  hiddenPanels: StudioPanelId[];
}

export const CUSTOM_WIDTH_MIN = 320;
export const CUSTOM_WIDTH_MAX = 1920;

export const DEFAULT_STUDIO_PREFS: StudioPrefs = {
  device: "desktop",
  zoom: 0.9,
  customWidth: 1100,
  showGrid: true,
  snap: true,
  hiddenPanels: [],
};

/** Storage key prefix react-resizable-panels uses for the Studio group. The
 *  library stores one entry per visible-panel combination, e.g.
 *  `react-resizable-panels:teka-studio-layout:inspector:canvas:left`. */
export const STUDIO_LAYOUT_KEY = "react-resizable-panels:teka-studio-layout";

const DEVICES: readonly DeviceKind[] = ["desktop", "laptop", "tablet", "mobile", "custom"];
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 2;

export function isDeviceKind(value: unknown): value is DeviceKind {
  return typeof value === "string" && (DEVICES as readonly string[]).includes(value);
}

export function isStudioPanelId(value: unknown): value is StudioPanelId {
  return typeof value === "string" && (STUDIO_PANEL_IDS as readonly string[]).includes(value);
}

function sanitizeHiddenPanels(input: unknown): StudioPanelId[] {
  if (!Array.isArray(input)) return [];
  const ids = new Set<StudioPanelId>();
  for (const v of input) if (isStudioPanelId(v)) ids.add(v);
  // canonical order (the registry order) so equal sets compare equal
  return STUDIO_PANEL_IDS.filter((id) => ids.has(id));
}

/** Accepts anything, returns only in-domain values (mirrors the server's philosophy). */
export function sanitizeStudioPrefs(input: unknown): StudioPrefs {
  const src = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const device = isDeviceKind(src.device) ? src.device : DEFAULT_STUDIO_PREFS.device;
  const zoomRaw = typeof src.zoom === "number" ? src.zoom : Number(src.zoom);
  const zoom =
    Number.isFinite(zoomRaw) && zoomRaw >= ZOOM_MIN && zoomRaw <= ZOOM_MAX
      ? Math.round(zoomRaw * 100) / 100
      : DEFAULT_STUDIO_PREFS.zoom;
  const cwRaw = typeof src.customWidth === "number" ? src.customWidth : Number(src.customWidth);
  const customWidth = Number.isFinite(cwRaw) && cwRaw >= CUSTOM_WIDTH_MIN && cwRaw <= CUSTOM_WIDTH_MAX
    ? Math.round(cwRaw)
    : DEFAULT_STUDIO_PREFS.customWidth;
  return {
    device,
    zoom,
    customWidth,
    showGrid: typeof src.showGrid === "boolean" ? src.showGrid : DEFAULT_STUDIO_PREFS.showGrid,
    snap: typeof src.snap === "boolean" ? src.snap : DEFAULT_STUDIO_PREFS.snap,
    hiddenPanels: sanitizeHiddenPanels(src.hiddenPanels),
  };
}

export function readStudioPrefs(): StudioPrefs {
  try {
    const raw = localStorage.getItem(STUDIO_PREFS_KEY);
    return raw ? sanitizeStudioPrefs(JSON.parse(raw)) : { ...DEFAULT_STUDIO_PREFS, hiddenPanels: [] };
  } catch {
    return { ...DEFAULT_STUDIO_PREFS, hiddenPanels: [] };
  }
}

/* ── account mirror ─────────────────────────────────────────────────────
   Local writes are debounced onto the profile so another device boots with
   the same workspace. Signed-out visitors (and unit tests without a token)
   never touch the network; a failed mirror is silent — the local copy is
   still authoritative for this session. */
let mirrorTimer: number | null = null;
let mirrorMuted = false;

function scheduleStudioMirror(prefs: StudioPrefs) {
  if (mirrorMuted || typeof window === "undefined") return;
  try {
    if (!localStorage.getItem("teka.token")) return;
  } catch {
    return;
  }
  if (mirrorTimer !== null) window.clearTimeout(mirrorTimer);
  mirrorTimer = window.setTimeout(() => {
    mirrorTimer = null;
    void import("@/lib/api")
      .then(({ api }) => api.updateProfile({ ui_prefs: { studio: prefs } }))
      .catch(() => { /* keep the local copy; the next change retries */ });
  }, 800);
}

export function writeStudioPrefs(patch: Partial<StudioPrefs>): StudioPrefs {
  const next = sanitizeStudioPrefs({ ...readStudioPrefs(), ...patch });
  try {
    localStorage.setItem(STUDIO_PREFS_KEY, JSON.stringify(next));
  } catch {
    /* private mode — the preference simply lives for this session */
  }
  scheduleStudioMirror(next);
  return next;
}

/** Applies the workspace saved on the account (login / bootstrap) without
 *  echoing it straight back to the server. */
export function applyRemoteStudioPrefs(input: unknown): StudioPrefs {
  const next = sanitizeStudioPrefs(input);
  mirrorMuted = true;
  try {
    writeStudioPrefs(next);
  } finally {
    mirrorMuted = false;
  }
  return next;
}

/** Forgets every saved panel size; the next mount uses the default layout. */
export function clearStudioLayout(): number {
  let removed = 0;
  try {
    const doomed: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && (key === STUDIO_LAYOUT_KEY || key.startsWith(`${STUDIO_LAYOUT_KEY}:`))) doomed.push(key);
    }
    doomed.forEach((key) => localStorage.removeItem(key));
    removed = doomed.length;
  } catch {
    /* storage unavailable — nothing to clear */
  }
  return removed;
}
