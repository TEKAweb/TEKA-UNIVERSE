import { createBlock, DEFAULT_THEME, type Manifest } from "@/lib/manifest";
import { manifestToHtml, type MotionPreset } from "@/lib/manifestToHtml";

/** Motion parameters shared by the lab, the inspector and export. */
export interface AnimParams {
  duration: number;
  delay: number;
  distance: number;
  blur: number;
  easing: string;
  stagger: number;
}

export const EASING_OPTIONS: { label: string; value: string }[] = [
  { label: "Standard", value: "cubic-bezier(0.2,0.8,0.2,1)" },
  { label: "Entrance", value: "cubic-bezier(0.16,1,0.3,1)" },
  { label: "Exit", value: "cubic-bezier(0.4,0,1,1)" },
  { label: "Spring", value: "cubic-bezier(0.34,1.56,0.64,1)" },
  { label: "Linear", value: "linear" },
];

/** True when the current easing string is not one of the five selectable easings. */
export function isKnownEasing(value: string): boolean {
  return EASING_OPTIONS.some((o) => o.value === value);
}

/** Human-readable message from an unknown API failure. */
export function errText(err: unknown): string {
  if (err instanceof Error) return err.message;
  return typeof err === "string" ? err : "Unexpected error";
}

/* ────────────── keyframes + css builders (parity with manifestToHtml) ────────────── */

/** Interpolate the preset template with current params; optionally rename the @keyframes rule. */
export function presetKeyframes(preset: MotionPreset, params: AnimParams, renameTo?: string): string {
  const css = preset.css
    .replace(/\$\{dist\}/g, String(Math.round(params.distance)))
    .replace(/\$\{blur\}/g, String(Math.round(params.blur)))
    .replace(/\$\{glow\}/g, "0 0 32px rgb(134 87 255 / 0.5)");
  if (!renameTo) return css;
  return css.replace(/@keyframes\s+tk[A-Za-z]+/, `@keyframes ${renameTo}`);
}

/** The keyframes name embedded in a preset template (falls back safely). */
export function presetKeyframeName(preset: MotionPreset): string {
  const match = /@keyframes\s+(tk[A-Za-z0-9_]+)/.exec(preset.css);
  return match?.[1] ?? "tkMotion";
}

/** Standalone CSS snippet ready to paste into any project. */
export function buildExportCss(preset: MotionPreset, params: AnimParams): string {
  const name = presetKeyframeName(preset);
  const keyframes = presetKeyframes(preset, params);
  const staggerRows = [2, 3, 4, 5]
    .map((n) => `  .tk-motion-list > .tk-motion:nth-child(${n}) { animation-delay: ${Math.round(params.delay + params.stagger * (n - 1))}ms; }`)
    .join("\n");
  return `/* TEKA UNIVERSE — Motion Lab export
 * Preset: ${preset.label} (${preset.key}) · ${preset.labelFa}
 * duration ${Math.round(params.duration)}ms · delay ${Math.round(params.delay)}ms · stagger ${Math.round(params.stagger)}ms
 */
${keyframes}

.tk-motion {
  animation: ${name} ${Math.round(params.duration)}ms ${params.easing} ${Math.round(params.delay)}ms both;
}

/* Staggered siblings — wrap the animated children in .tk-motion-list */
${staggerRows}

/* Respect users who prefer reduced motion */
@media (prefers-reduced-motion: reduce) {
  .tk-motion { animation: none !important; opacity: 1 !important; filter: none !important; transform: none !important; }
}
`;
}

/* ────────────── demo manifest + parameter-accurate preview ────────────── */

const DEMO_BLOCK_ID = "bl_demo_hero";

/** One-page manifest with a single hero carrying the preset + params (same shape the Studio stores). */
export function demoMotionManifest(animationKey: string, params: AnimParams): Manifest {
  const hero = createBlock("hero");
  hero.id = DEMO_BLOCK_ID;
  hero.animation = animationKey;
  hero.props = { ...hero.props, _anim: { ...params } };
  return {
    version: 1,
    theme: { ...DEFAULT_THEME },
    pages: [{ id: "pg_demo", name: "Motion preview", path: "/", blocks: [hero] }],
    assets: [],
  };
}

/**
 * Preview document built with manifestToHtml (interactive mode → real bridge).
 * The v1 renderer bakes preset defaults into the animation rule, so the lab
 * appends an override style block that re-declares the keyframes and the
 * animation rule with the *current* parameters. Once the renderer consumes
 * _anim directly this override can be dropped without touching the UI.
 */
export function motionPreviewHtml(preset: MotionPreset, params: AnimParams): string {
  const manifest = demoMotionManifest(preset.key, params);
  const base = manifestToHtml(manifest, manifest.pages[0]!.id, { mode: "interactive" });
  const kfName = `tk_${DEMO_BLOCK_ID}`;
  const dur = Math.round(params.duration);
  const del = Math.round(params.delay);
  const stag = Math.round(params.stagger);
  const textSlots = ["eyebrow", "headline", "subline", "cta", "ctaSecondary"];
  const override = [
    presetKeyframes(preset, params, kfName),
    `[data-teka-id="${DEMO_BLOCK_ID}"].tk-in{animation:${kfName} ${dur}ms ${params.easing} ${del}ms both!important}`,
    // stagger: hero text slots inherit the block animation with incremental delays
    ...textSlots.map(
      (slot, i) => `[data-teka-id="${DEMO_BLOCK_ID}"] [data-teka-text="${slot}"]{animation:inherit;animation-delay:${del + stag * (i + 1)}ms}`,
    ),
  ].join("\n");
  return base.replace("</head>", `<style>\n${override}\n</style>\n</head>`);
}
