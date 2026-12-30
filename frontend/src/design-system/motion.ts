/**
 * TEKA UNIVERSE — motion vocabulary for framer-motion.
 *
 * The Personalization Studio owns *how much* the product moves (vivid /
 * standard / calm / minimal) and the OS owns *whether it may* move at all
 * (prefers-reduced-motion). This module is the single bridge: components ask
 * `useMotion()` and receive the spring, duration and variants that match the
 * level currently applied to the document, so no screen can drift out of tune.
 *
 * RTL note: every variant here animates opacity / scale / Y only — never X —
 * so Persian layouts never slide the wrong way.
 */

import { useSyncExternalStore } from "react";
import type { Transition, Variants } from "framer-motion";
import { activeMotionLevel, motionPresets, type MotionLevel, type MotionPreset } from "./tokens";

const APPEARANCE_EVENT = "teka:appearance";

function subscribe(onChange: () => void): () => void {
  document.addEventListener(APPEARANCE_EVENT, onChange);
  return () => document.removeEventListener(APPEARANCE_EVENT, onChange);
}

function getSnapshot(): MotionLevel {
  return activeMotionLevel();
}

/** Reactive motion level — re-renders when the user changes it in Settings. */
export function useMotionLevel(): MotionLevel {
  return useSyncExternalStore(subscribe, getSnapshot, () => "standard");
}

export interface MotionKit {
  level: MotionLevel;
  preset: (typeof motionPresets)[MotionPreset];
  /** Reduced-motion is forced (OS) or chosen (minimal). Skip flourishes. */
  still: boolean;
  spring: Transition;
  springSoft: Transition;
  duration: number;
  stagger: number;
  variants: {
    rise: Variants;
    fade: Variants;
    scale: Variants;
    stagger: Variants;
  };
}

const RISE: Variants = {
  hidden: { opacity: 0, y: 16, filter: "blur(6px)" },
  show: { opacity: 1, y: 0, filter: "blur(0px)" },
};

const FADE: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1 },
};

const SCALE: Variants = {
  hidden: { opacity: 0, scale: 0.965 },
  show: { opacity: 1, scale: 1 },
};

/** Soft, non-scaling entrance for panels that must never feel like a popup. */
export function useMotion(): MotionKit {
  const level = useMotionLevel();
  const preset = motionPresets[level] ?? motionPresets.standard;
  const still = level === "minimal";
  const duration = preset.duration;
  const stagger = preset.stagger;
  return {
    level,
    preset,
    still,
    spring: { ...preset.spring },
    springSoft: { ...preset.springSoft },
    duration,
    stagger,
    variants: {
      rise: RISE,
      fade: FADE,
      scale: SCALE,
      stagger: {
        hidden: {},
        show: { transition: { staggerChildren: stagger, delayChildren: stagger * 0.5 } },
      },
    },
  };
}

/** Standard easing curves as framer-friendly tuples. */
export const curves = {
  entrance: [0.16, 1, 0.3, 1] as const,
  standard: [0.2, 0.8, 0.2, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
  spring: [0.34, 1.56, 0.64, 1] as const,
};

/** Tween transition for opacity-only micro interactions (tabs, toasts). */
export function tween(duration: number, ease: readonly [number, number, number, number] = curves.standard): Transition {
  return { duration, ease: [...ease] };
}
