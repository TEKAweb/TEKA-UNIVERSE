import type { DeviceKind } from "@/stores/editor";
import { ApiError } from "@/lib/api";
import { localizedError, t } from "@/i18n";

/** Severity of a console line in the bottom panel. */
export type LogKind = "info" | "success" | "warn" | "error";

export interface StudioLogEntry {
  id: number;
  at: string;
  text: string;
  kind: LogKind;
}

export type PushLog = (text: string, kind?: LogKind) => void;

let logSeq = 0;

export function makeLog(text: string, kind: LogKind = "info"): StudioLogEntry {
  logSeq += 1;
  const at = new Date().toLocaleTimeString("en-GB", { hour12: false });
  return { id: logSeq, at, text, kind };
}

/** Human-readable, localized message from an unknown API failure (live ApiError). */
export function errText(err: unknown): string {
  if (err instanceof ApiError) return localizedError(err);
  if (err instanceof Error) return err.message;
  return typeof err === "string" ? err : t("errors.server_error");
}

/** Frame widths per device preset (desktop is additionally capped by the canvas container). */
export const DEVICE_WIDTH: Record<DeviceKind, number> = { desktop: 1280, tablet: 768, mobile: 390 };

export const ZOOM_STEPS = [0.5, 0.6, 0.75, 0.9, 1, 1.25] as const;

/** Short, human-tolerable rendering of a manifest entity id. */
export function shortId(id: string): string {
  return id.length > 14 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}
