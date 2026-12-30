/**
 * Studio personalization — the "my workspace" memory.
 *
 * The panel layout is persisted by react-resizable-panels (its own storage
 * key). Everything else the user tunes while working lives here: the last
 * preview device and the last zoom level. Values are validated on read so a
 * hand-edited or stale localStorage entry can never wedge the canvas.
 */

import type { DeviceKind } from "@/stores/editor";

export const STUDIO_PREFS_KEY = "teka.studio";

export interface StudioPrefs {
  device: DeviceKind;
  zoom: number;
}

export const DEFAULT_STUDIO_PREFS: StudioPrefs = {
  device: "desktop",
  zoom: 0.9,
};

const DEVICES: readonly DeviceKind[] = ["desktop", "tablet", "mobile"];
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 2;

export function isDeviceKind(value: unknown): value is DeviceKind {
  return typeof value === "string" && (DEVICES as readonly string[]).includes(value);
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
  return { device, zoom };
}

export function readStudioPrefs(): StudioPrefs {
  try {
    const raw = localStorage.getItem(STUDIO_PREFS_KEY);
    return raw ? sanitizeStudioPrefs(JSON.parse(raw)) : { ...DEFAULT_STUDIO_PREFS };
  } catch {
    return { ...DEFAULT_STUDIO_PREFS };
  }
}

export function writeStudioPrefs(patch: Partial<StudioPrefs>): StudioPrefs {
  const next = sanitizeStudioPrefs({ ...readStudioPrefs(), ...patch });
  try {
    localStorage.setItem(STUDIO_PREFS_KEY, JSON.stringify(next));
  } catch {
    /* private mode — the preference simply lives for this session */
  }
  return next;
}
