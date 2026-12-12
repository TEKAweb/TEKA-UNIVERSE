/**
 * Zero-dependency primitives shared across the bundle boundary.
 * The server bundles parts of frontend/src (shared-entry.ts) — this module
 * must stay free of frontend-only packages (clsx, tailwind-merge, …).
 */

/** Deterministic, collision-safe id for manifest entities. */
let idCounter = 0;
export function uid(prefix: string): string {
  idCounter = (idCounter + 1) % 1_000_000;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${idCounter.toString(36)}${rand}`;
}
