/**
 * Deterministic card thumbnail palette — maps a project's theme direction to
 * real colors from the Design Universe registry (no random, no fabricated art).
 */
import { PALETTES, STYLE_TO_PALETTE, type Palette, type StyleDirection } from "@/lib/engine/registry";
import { DEFAULT_THEME } from "@/lib/manifest";

export interface ThumbPalette {
  from: string;
  to: string;
  text: string;
  surface: string;
}

const FALLBACK = DEFAULT_THEME.direction as StyleDirection;

function directionKey(direction: string | null): StyleDirection {
  return direction && direction in STYLE_TO_PALETTE ? (direction as StyleDirection) : FALLBACK;
}

/** Two accent colors used for the gradient wash behind the card thumbnail. */
export function paletteForDirection(direction: string | null): ThumbPalette {
  const names = STYLE_TO_PALETTE[directionKey(direction)];
  const a = PALETTES[names[0]] ?? PALETTES.obsidian;
  const b = PALETTES[names[1]] ?? a;
  return { from: a.accent, to: b.accent2, text: a.text, surface: a.surface };
}

/** Full registry palette for a direction — used when presetting a new project theme. */
export function themePaletteFor(direction: string | null): Palette {
  const names = STYLE_TO_PALETTE[directionKey(direction)];
  return PALETTES[names[0]] ?? PALETTES.obsidian;
}

/** Deterministic pseudo-random bar heights from the project name. */
export function thumbBars(name: string): number[] {
  let h = 7;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 9973;
  return [0, 1, 2, 3].map((i) => 36 + ((h >> (i * 2)) % 60));
}
