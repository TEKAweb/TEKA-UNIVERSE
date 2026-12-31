/**
 * TEKA UNIVERSE — Personalization Studio: color theme registry (v1.5).
 *
 * Extends the Design Token registry with an app-chrome layer: every preset
 * drives the SAME CSS variables the token system already publishes
 * (--tk-bg, --tk-surface, --tk-primary …), so themes recolor the whole
 * product without forking the token architecture. The canonical `palette`
 * in tokens.ts stays the source of truth for the generation engine —
 * personalization here never leaks into generated websites.
 *
 * Values are hex for legibility; applyAppearance() converts them to the
 * "r g b" triplets the Tailwind semantic tokens consume. A preset declares
 * its natural mode; when the resolved mode (dark/light/system) disagrees,
 * the nearest default preset for that mode is used instead.
 */

export type PresetMode = "dark" | "light";

export interface ThemePreset {
  id: string; // server-validated: ^[a-z0-9][a-z0-9-]{1,39}$
  name: string;
  family: string;
  mode: PresetMode;
  /* semantic surfaces */
  bg: string;
  bg2: string;
  surface: string;
  surface2: string;
  ink: string;
  inkMuted: string;
  line: string; // rgb() with alpha
  lineStrong: string;
  /* brand triad */
  primary: string; // the "violet" role
  primarySoft: string;
  primaryDeep: string;
  secondary: string; // the "cyber" role
  secondarySoft: string;
  secondaryDeep: string;
  accent: string; // the "gold" role
  accentSoft: string;
  accentDeep: string;
  /* status */
  success: string;
  warning: string;
  danger: string;
}

/** The default preset id per resolved mode. */
export const DEFAULT_PRESETS: Record<PresetMode, string> = {
  dark: "nebula",
  light: "porcelain",
};

/* ── helpers keep the 32 presets readable ── */
const dark = (t: Omit<ThemePreset, "mode">): ThemePreset => ({ ...t, mode: "dark" });
const light = (t: Omit<ThemePreset, "mode">): ThemePreset => ({ ...t, mode: "light" });
/** rgba(hex, a) → "r g b / a" for the hairline tokens. */
const ln = (hex: string, alpha: number): string => {
  const n = hex.replace("#", "");
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  return `${r} ${g} ${b} / ${alpha}`;
};

export const THEME_PRESETS: readonly ThemePreset[] = [
  /* ════════ DARK — 20 presets ════════ */
  dark({
    id: "nebula", name: "Nebula Violet", family: "Signature",
    bg: "#08090F", bg2: "#0B0D16", surface: "#101321", surface2: "#161A2B",
    ink: "#F5F5FA", inkMuted: "#A7A2BC", line: ln("#A7A2BC", 0.14), lineStrong: ln("#A7A2BC", 0.30),
    primary: "#8657FF", primarySoft: "#A78BFF", primaryDeep: "#5B34C4",
    secondary: "#4B9DFF", secondarySoft: "#7FB8FF", secondaryDeep: "#1E66F5",
    accent: "#E6BC5F", accentSoft: "#F7DF9A", accentDeep: "#A87B24",
    success: "#2ECC8F", warning: "#F5C518", danger: "#E5486B",
  }),
  dark({
    id: "obsidian-gold", name: "Obsidian & Gold", family: "Signature",
    bg: "#0A0A0C", bg2: "#0E0E12", surface: "#141419", surface2: "#1B1B22",
    ink: "#F4F1E8", inkMuted: "#9C9787", line: ln("#C9B37E", 0.14), lineStrong: ln("#C9B37E", 0.32),
    primary: "#D4A853", primarySoft: "#EBCF8E", primaryDeep: "#8F6B22",
    secondary: "#8FA3B8", secondarySoft: "#B9C8D6", secondaryDeep: "#5A7189",
    accent: "#F2C744", accentSoft: "#F9E19A", accentDeep: "#A87E1B",
    success: "#3ECF8E", warning: "#F5C518", danger: "#E5486B",
  }),
  dark({
    id: "cyber-pulse", name: "Cyber Pulse", family: "Neon",
    bg: "#050914", bg2: "#070D1C", surface: "#0B1426", surface2: "#101C33",
    ink: "#EAF2FF", inkMuted: "#7E93B4", line: ln("#7FB8FF", 0.15), lineStrong: ln("#7FB8FF", 0.34),
    primary: "#2E7CF6", primarySoft: "#6FA5FF", primaryDeep: "#154FA8",
    secondary: "#00D4FF", secondarySoft: "#5EE7FF", secondaryDeep: "#0090B0",
    accent: "#FFD166", accentSoft: "#FFE3A1", accentDeep: "#B08A2E",
    success: "#00E5A0", warning: "#FFC53D", danger: "#FF5C7A",
  }),
  dark({
    id: "ultraviolet", name: "Ultraviolet", family: "Neon",
    bg: "#0A0511", bg2: "#0E0819", surface: "#150C22", surface2: "#1C1230",
    ink: "#F3EBFF", inkMuted: "#A48FC4", line: ln("#C77DFF", 0.16), lineStrong: ln("#C77DFF", 0.35),
    primary: "#C77DFF", primarySoft: "#DCA9FF", primaryDeep: "#8A3ED1",
    secondary: "#FF4FD8", secondarySoft: "#FF8AE7", secondaryDeep: "#C22AA4",
    accent: "#9DFFDD", accentSoft: "#C8FFEC", accentDeep: "#3FBF94",
    success: "#48E5A0", warning: "#FFD166", danger: "#FF5C8A",
  }),
  dark({
    id: "inferno", name: "Inferno Ember", family: "Neon",
    bg: "#0C0605", bg2: "#130A08", surface: "#1A0E0B", surface2: "#221410",
    ink: "#FFF1EA", inkMuted: "#C09B8C", line: ln("#FF7A45", 0.16), lineStrong: ln("#FF7A45", 0.34),
    primary: "#FF6B35", primarySoft: "#FF9668", primaryDeep: "#C23F14",
    secondary: "#FFB347", secondarySoft: "#FFCF85", secondaryDeep: "#CC7A1F",
    accent: "#FFD93D", accentSoft: "#FFEA8C", accentDeep: "#BF9A1F",
    success: "#43D9A3", warning: "#FFC53D", danger: "#F0426B",
  }),
  dark({
    id: "aurora", name: "Aurora Borealis", family: "Nature",
    bg: "#050B10", bg2: "#08121A", surface: "#0C1A24", surface2: "#112431",
    ink: "#EAFCF7", inkMuted: "#83A9A5", line: ln("#3EE6C1", 0.15), lineStrong: ln("#3EE6C1", 0.33),
    primary: "#3EE6C1", primarySoft: "#7FF0D9", primaryDeep: "#18A184",
    secondary: "#7B61FF", secondarySoft: "#A392FF", secondaryDeep: "#5138C9",
    accent: "#B3F0FF", accentSoft: "#D9F8FF", accentDeep: "#5FB8CF",
    success: "#3EE6C1", warning: "#FFD166", danger: "#FF6B8A",
  }),
  dark({
    id: "verdant-night", name: "Verdant Night", family: "Nature",
    bg: "#070B08", bg2: "#0A120D", surface: "#0F1A13", surface2: "#152420",
    ink: "#EFF7EF", inkMuted: "#8CA88F", line: ln("#6BCB77", 0.15), lineStrong: ln("#6BCB77", 0.32),
    primary: "#6BCB77", primarySoft: "#96DE9F", primaryDeep: "#3D9448",
    secondary: "#4D96A9", secondarySoft: "#7FB6C6", secondaryDeep: "#2F6B7C",
    accent: "#D9B36C", accentSoft: "#EAD0A0", accentDeep: "#A87F3C",
    success: "#6BCB77", warning: "#E9C46A", danger: "#E76F51",
  }),
  dark({
    id: "deep-ocean", name: "Deep Ocean", family: "Nature",
    bg: "#04101A", bg2: "#061727", surface: "#0A1F33", surface2: "#0F2B44",
    ink: "#E8F4FB", inkMuted: "#7C9FB8", line: ln("#48CAE4", 0.15), lineStrong: ln("#48CAE4", 0.33),
    primary: "#48CAE4", primarySoft: "#7FDCF0", primaryDeep: "#1F93B4",
    secondary: "#0096C7", secondarySoft: "#4FBCDE", secondaryDeep: "#006A90",
    accent: "#F4D58D", accentSoft: "#F9E7B4", accentDeep: "#B99442",
    success: "#2EC4B6", warning: "#F4D58D", danger: "#E5646E",
  }),
  dark({
    id: "midnight-sakura", name: "Midnight Sakura", family: "Botanical",
    bg: "#0B0912", bg2: "#100D1A", surface: "#171224", surface2: "#1F1830",
    ink: "#FBEFF5", inkMuted: "#B29AB0", line: ln("#FF9ECD", 0.15), lineStrong: ln("#FF9ECD", 0.32),
    primary: "#FF9ECD", primarySoft: "#FFC0DE", primaryDeep: "#D1569A",
    secondary: "#B49CFF", secondarySoft: "#D0BFFF", secondaryDeep: "#7C5CD9",
    accent: "#FFE3A9", accentSoft: "#FFF1D2", accentDeep: "#D9B36C",
    success: "#5AD8A6", warning: "#FFD166", danger: "#FF6B8A",
  }),
  dark({
    id: "rose-noir", name: "Rose Noir", family: "Botanical",
    bg: "#0D0A0B", bg2: "#130F10", surface: "#1B1415", surface2: "#241A1C",
    ink: "#FBEFF2", inkMuted: "#B2989E", line: ln("#E0A9B4", 0.16), lineStrong: ln("#E0A9B4", 0.34),
    primary: "#E77C92", primarySoft: "#F2A6B6", primaryDeep: "#B44B60",
    secondary: "#C9A96A", secondarySoft: "#DFC796", secondaryDeep: "#96783C",
    accent: "#F5D0A9", accentSoft: "#FAE3CB", accentDeep: "#C89A62",
    success: "#68C3A0", warning: "#EFB366", danger: "#E5486B",
  }),
  dark({
    id: "crimson-noir", name: "Crimson Noir", family: "Noir",
    bg: "#0B0507", bg2: "#120A0D", surface: "#1A0D12", surface2: "#231319",
    ink: "#FDEFF2", inkMuted: "#B4939D", line: ln("#FF4D6D", 0.16), lineStrong: ln("#FF4D6D", 0.35),
    primary: "#FF4D6D", primarySoft: "#FF8098", primaryDeep: "#C91F44",
    secondary: "#9E7BFF", secondarySoft: "#C0A6FF", secondaryDeep: "#6C44D9",
    accent: "#FFC9A3", accentSoft: "#FFE0CB", accentDeep: "#D99B6C",
    success: "#3FC9A0", warning: "#FFD166", danger: "#FF4D6D",
  }),
  dark({
    id: "carbon-mono", name: "Carbon Mono", family: "Noir",
    bg: "#0A0A0B", bg2: "#0F0F11", surface: "#161617", surface2: "#1F1F21",
    ink: "#F2F2F3", inkMuted: "#9A9AA2", line: ln("#C8C8D0", 0.13), lineStrong: ln("#C8C8D0", 0.30),
    primary: "#E8E8EC", primarySoft: "#F6F6F8", primaryDeep: "#9C9CA8",
    secondary: "#8D8D98", secondarySoft: "#B4B4BE", secondaryDeep: "#5C5C66",
    accent: "#D9D9E0", accentSoft: "#EFEFF2", accentDeep: "#8F8F9A",
    success: "#7BDB95", warning: "#E6C97B", danger: "#E57373",
  }),
  dark({
    id: "deep-space", name: "Deep Space", family: "Cosmos",
    bg: "#030614", bg2: "#050A1E", surface: "#0A1128", surface2: "#101A38",
    ink: "#EEF1FF", inkMuted: "#8890B8", line: ln("#8FA6FF", 0.15), lineStrong: ln("#8FA6FF", 0.33),
    primary: "#6C7BFF", primarySoft: "#9AA6FF", primaryDeep: "#3F4BD9",
    secondary: "#B44DFF", secondarySoft: "#D08AFF", secondaryDeep: "#7C1FD1",
    accent: "#F0C75E", accentSoft: "#F8E09C", accentDeep: "#C29434",
    success: "#41D9A3", warning: "#F0C75E", danger: "#FF5C7E",
  }),
  dark({
    id: "indigo-drift", name: "Indigo Drift", family: "Cosmos",
    bg: "#070915", bg2: "#0B0E20", surface: "#11142B", surface2: "#181C3A",
    ink: "#EFF0FF", inkMuted: "#9298C4", line: ln("#9FA8FF", 0.15), lineStrong: ln("#9FA8FF", 0.33),
    primary: "#7986F5", primarySoft: "#A3ABFF", primaryDeep: "#4854CC",
    secondary: "#5BC0EB", secondarySoft: "#8FD8F3", secondaryDeep: "#2E93C0",
    accent: "#E9C46A", accentSoft: "#F4DBA0", accentDeep: "#BD9A3E",
    success: "#4FD1A5", warning: "#E9C46A", danger: "#EF6F6C",
  }),
  dark({
    id: "graphene-teal", name: "Graphene Teal", family: "Nature",
    bg: "#060B0B", bg2: "#0A1212", surface: "#0F1B1B", surface2: "#152525",
    ink: "#EDF6F5", inkMuted: "#8AA7A5", line: ln("#4FD1C5", 0.15), lineStrong: ln("#4FD1C5", 0.33),
    primary: "#4FD1C5", primarySoft: "#81E3DA", primaryDeep: "#2A9E94",
    secondary: "#63B3ED", secondarySoft: "#93CCF5", secondaryDeep: "#3182CE",
    accent: "#F6AD55", accentSoft: "#FBC98D", accentDeep: "#C97E2C",
    success: "#4FD1C5", warning: "#F6AD55", danger: "#FC8181",
  }),
  dark({
    id: "arctic-frost", name: "Arctic Frost", family: "Cosmos",
    bg: "#070C12", bg2: "#0B121B", surface: "#101B27", surface2: "#162432",
    ink: "#F0F7FC", inkMuted: "#93AABE", line: ln("#A8D0E6", 0.15), lineStrong: ln("#A8D0E6", 0.32),
    primary: "#7FB3D5", primarySoft: "#A8CEE8", primaryDeep: "#4F84AC",
    secondary: "#5E8BC4", secondarySoft: "#8DB0D8", secondaryDeep: "#3A63A0",
    accent: "#E7EFF3", accentSoft: "#F6FAFC", accentDeep: "#9DB4C0",
    success: "#66BFA6", warning: "#E3C47C", danger: "#D97785",
  }),
  dark({
    id: "solar-flare", name: "Solar Flare", family: "Neon",
    bg: "#0D0803", bg2: "#140D05", surface: "#1C1207", surface2: "#251A0C",
    ink: "#FFF6E8", inkMuted: "#C4A886", line: ln("#FFB627", 0.16), lineStrong: ln("#FFB627", 0.35),
    primary: "#FFB627", primarySoft: "#FFD074", primaryDeep: "#D18E0F",
    secondary: "#FF7B54", secondarySoft: "#FFA382", secondaryDeep: "#D14E28",
    accent: "#FFF3B0", accentSoft: "#FFF9DB", accentDeep: "#C9B870",
    success: "#53C97B", warning: "#FFB627", danger: "#F2545B",
  }),
  dark({
    id: "citrus-dusk", name: "Citrus Dusk", family: "Botanical",
    bg: "#0A0C07", bg2: "#0F120A", surface: "#151A0F", surface2: "#1D2415",
    ink: "#F7FAEA", inkMuted: "#A8B48C", line: ln("#C0E063", 0.15), lineStrong: ln("#C0E063", 0.32),
    primary: "#C0E063", primarySoft: "#D6EF94", primaryDeep: "#8FB02E",
    secondary: "#FF9F1C", secondarySoft: "#FFBD5C", secondaryDeep: "#D97F0A",
    accent: "#F4F1DE", accentSoft: "#FAF8EC", accentDeep: "#B8B49A",
    success: "#8AC926", warning: "#FFCA3A", danger: "#FF6B6B",
  }),
  dark({
    id: "royal-amethyst", name: "Royal Amethyst", family: "Signature",
    bg: "#08061B", bg2: "#0C0925", surface: "#120E33", surface2: "#191443",
    ink: "#F1EEFF", inkMuted: "#9E97C9", line: ln("#B9A5FF", 0.16), lineStrong: ln("#B9A5FF", 0.35),
    primary: "#9146FF", primarySoft: "#B17DFF", primaryDeep: "#5C22C4",
    secondary: "#FF9E44", secondarySoft: "#FFBC7D", secondaryDeep: "#D96F1A",
    accent: "#F2C94C", accentSoft: "#F9E19A", accentDeep: "#C99B22",
    success: "#27C48D", warning: "#F2C94C", danger: "#E5486B",
  }),
  dark({
    id: "velvet-wine", name: "Velvet Wine", family: "Noir",
    bg: "#0B0409", bg2: "#110810", surface: "#1A0C18", surface2: "#241221",
    ink: "#FBEDF4", inkMuted: "#B18FA5", line: ln("#D46A9E", 0.16), lineStrong: ln("#D46A9E", 0.34),
    primary: "#D46A9E", primarySoft: "#E599BD", primaryDeep: "#A93A70",
    secondary: "#8A4FFF", secondarySoft: "#B28AFF", secondaryDeep: "#5C26D9",
    accent: "#E8B4BC", accentSoft: "#F4D6DB", accentDeep: "#B87B85",
    success: "#59B98C", warning: "#E8B45A", danger: "#E5486B",
  }),

  /* ════════ LIGHT — 12 presets ════════ */
  light({
    id: "porcelain", name: "Porcelain Blue", family: "Studio",
    bg: "#F5F6F8", bg2: "#EFF1F4", surface: "#FFFFFF", surface2: "#F7F8FA",
    ink: "#101321", inkMuted: "#5C6273", line: ln("#101321", 0.10), lineStrong: ln("#101321", 0.24),
    primary: "#6B3FE6", primarySoft: "#9C7FFF", primaryDeep: "#4A24B8",
    secondary: "#2E7CD6", secondarySoft: "#6BA7EA", secondaryDeep: "#1A5AA0",
    accent: "#C99A2E", accentSoft: "#E8C25C", accentDeep: "#96711B",
    success: "#1FA97A", warning: "#D9A406", danger: "#D64560",
  }),
  light({
    id: "ivory-gold", name: "Ivory & Gold", family: "Signature",
    bg: "#FAF7F0", bg2: "#F4F0E5", surface: "#FFFFFF", surface2: "#FAF7EF",
    ink: "#1C1913", inkMuted: "#6E675A", line: ln("#8F6B22", 0.14), lineStrong: ln("#8F6B22", 0.30),
    primary: "#A87E1B", primarySoft: "#C9A343", primaryDeep: "#7C5C10",
    secondary: "#5A7189", secondarySoft: "#8CA2B8", secondaryDeep: "#3D5164",
    accent: "#D4A853", accentSoft: "#EBCE8C", accentDeep: "#A87B24",
    success: "#2E9E6B", warning: "#D9A406", danger: "#C94560",
  }),
  light({
    id: "sky-studio", name: "Sky Studio", family: "Studio",
    bg: "#F2F7FC", bg2: "#E9F1F9", surface: "#FFFFFF", surface2: "#F5F9FD",
    ink: "#0E1B2A", inkMuted: "#55677B", line: ln("#0E1B2A", 0.10), lineStrong: ln("#0E1B2A", 0.24),
    primary: "#1E66F5", primarySoft: "#6B9AF8", primaryDeep: "#0F47B8",
    secondary: "#00A6C0", secondarySoft: "#53C7D8", secondaryDeep: "#007A8E",
    accent: "#D99B2B", accentSoft: "#EFC077", accentDeep: "#A8741A",
    success: "#1FA97A", warning: "#D9A406", danger: "#D64560",
  }),
  light({
    id: "mint-studio", name: "Mint Studio", family: "Studio",
    bg: "#F1F8F4", bg2: "#E7F2EB", surface: "#FFFFFF", surface2: "#F4FAF6",
    ink: "#0F2018", inkMuted: "#527263", line: ln("#0F2018", 0.10), lineStrong: ln("#0F2018", 0.24),
    primary: "#0E9E6E", primarySoft: "#5BC49E", primaryDeep: "#0A7451",
    secondary: "#2E8C96", secondarySoft: "#6FB4BC", secondaryDeep: "#1A6870",
    accent: "#D0A23F", accentSoft: "#E6C477", accentDeep: "#9E7822",
    success: "#0E9E6E", warning: "#D9A406", danger: "#D64560",
  }),
  light({
    id: "rose-quartz", name: "Rose Quartz", family: "Studio",
    bg: "#FBF3F5", bg2: "#F6E9ED", surface: "#FFFFFF", surface2: "#FAF1F3",
    ink: "#23121A", inkMuted: "#6F5460", line: ln("#23121A", 0.10), lineStrong: ln("#23121A", 0.24),
    primary: "#C2487B", primarySoft: "#DE7FA6", primaryDeep: "#942E58",
    secondary: "#8A5AC4", secondarySoft: "#B08ADD", secondaryDeep: "#63389B",
    accent: "#C98A3E", accentSoft: "#E2B276", accentDeep: "#9A6524",
    success: "#2E9E6B", warning: "#D9A406", danger: "#C94560",
  }),
  light({
    id: "paper-mono", name: "Paper Mono", family: "Noir",
    bg: "#F7F7F7", bg2: "#F0F0F0", surface: "#FFFFFF", surface2: "#F9F9F9",
    ink: "#141414", inkMuted: "#5E5E5E", line: ln("#141414", 0.12), lineStrong: ln("#141414", 0.26),
    primary: "#2B2B2E", primarySoft: "#56565C", primaryDeep: "#0F0F12",
    secondary: "#6E6E76", secondarySoft: "#97979F", secondaryDeep: "#4A4A52",
    accent: "#3A3A40", accentSoft: "#63636B", accentDeep: "#1F1F24",
    success: "#3E9E6E", warning: "#C99A2E", danger: "#C44550",
  }),
  light({
    id: "sunrise", name: "Sunrise", family: "Warm",
    bg: "#FDF6EF", bg2: "#F9EDE1", surface: "#FFFFFF", surface2: "#FDF4EA",
    ink: "#251405", inkMuted: "#75604B", line: ln("#251405", 0.10), lineStrong: ln("#251405", 0.24),
    primary: "#E85D26", primarySoft: "#F2875F", primaryDeep: "#B8400F",
    secondary: "#D9A406", secondarySoft: "#EABE45", secondaryDeep: "#A87B04",
    accent: "#3FA8C9", accentSoft: "#7BC4DB", accentDeep: "#27809D",
    success: "#3E9E6E", warning: "#D9A406", danger: "#C94560",
  }),
  light({
    id: "lagoon", name: "Lagoon", family: "Nature",
    bg: "#EFF7F6", bg2: "#E5F1EF", surface: "#FFFFFF", surface2: "#F3FAF8",
    ink: "#0A1F1D", inkMuted: "#4E6D6A", line: ln("#0A1F1D", 0.10), lineStrong: ln("#0A1F1D", 0.24),
    primary: "#0D9488", primarySoft: "#4FBCB0", primaryDeep: "#0A6D64",
    secondary: "#2C7DA0", secondarySoft: "#61A0C0", secondaryDeep: "#1A5877",
    accent: "#CB9A2E", accentSoft: "#E3BE6B", accentDeep: "#9C711B",
    success: "#0D9488", warning: "#D9A406", danger: "#D64560",
  }),
  light({
    id: "lavender-mist", name: "Lavender Mist", family: "Botanical",
    bg: "#F6F4FB", bg2: "#EFECF7", surface: "#FFFFFF", surface2: "#F9F7FD",
    ink: "#1B1430", inkMuted: "#5F5878", line: ln("#1B1430", 0.10), lineStrong: ln("#1B1430", 0.24),
    primary: "#7C5CD9", primarySoft: "#A78BEB", primaryDeep: "#5B3BB3",
    secondary: "#4E8DD9", secondarySoft: "#83B2E8", secondaryDeep: "#2E68AB",
    accent: "#C9992E", accentSoft: "#E0BC6B", accentDeep: "#9C711B",
    success: "#2E9E6B", warning: "#D9A406", danger: "#C94560",
  }),
  light({
    id: "peach-blossom", name: "Peach Blossom", family: "Warm",
    bg: "#FCF3EE", bg2: "#F8E9E1", surface: "#FFFFFF", surface2: "#FDF6F1",
    ink: "#2A1512", inkMuted: "#7B5D53", line: ln("#2A1512", 0.10), lineStrong: ln("#2A1512", 0.24),
    primary: "#D96C4F", primarySoft: "#E9927C", primaryDeep: "#AC4A2E",
    secondary: "#B05AAA", secondarySoft: "#CD8AC7", secondaryDeep: "#863B80",
    accent: "#3E8FB0", accentSoft: "#74B4CC", accentDeep: "#2A6B85",
    success: "#3E9E6E", warning: "#D9A406", danger: "#C94560",
  }),
  light({
    id: "sandstone", name: "Sandstone", family: "Warm",
    bg: "#F8F4EE", bg2: "#F1EAE0", surface: "#FFFFFF", surface2: "#FAF6F0",
    ink: "#221B12", inkMuted: "#6B6152", line: ln("#221B12", 0.10), lineStrong: ln("#221B12", 0.24),
    primary: "#A8763E", primarySoft: "#C69A6B", primaryDeep: "#7E5527",
    secondary: "#4E7A78", secondarySoft: "#7BA3A1", secondaryDeep: "#335856",
    accent: "#C99A2E", accentSoft: "#E3C06B", accentDeep: "#9C711B",
    success: "#4E8B4E", warning: "#C99A2E", danger: "#BC4B3E",
  }),
  light({
    id: "frost-light", name: "Frost Light", family: "Cosmos",
    bg: "#F3F6FA", bg2: "#EAEFF6", surface: "#FFFFFF", surface2: "#F6F9FC",
    ink: "#111C28", inkMuted: "#54677A", line: ln("#111C28", 0.10), lineStrong: ln("#111C28", 0.24),
    primary: "#3E7CB1", primarySoft: "#74A6CF", primaryDeep: "#2A5A87",
    secondary: "#5B7FC7", secondarySoft: "#8AA6DB", secondaryDeep: "#3A5AA0",
    accent: "#6B7F94", accentSoft: "#96A6B8", accentDeep: "#485A6B",
    success: "#2E9E6B", warning: "#D9A406", danger: "#D64560",
  }),
];

const PRESET_MAP = new Map(THEME_PRESETS.map((p) => [p.id, p]));

export function getPreset(id: string | null | undefined): ThemePreset | null {
  return id ? PRESET_MAP.get(id) ?? null : null;
}

export function presetsForMode(mode: PresetMode): readonly ThemePreset[] {
  return THEME_PRESETS.filter((p) => p.mode === mode);
}

export const THEME_FAMILIES: readonly string[] = [...new Set(THEME_PRESETS.map((p) => p.family))];

/** "#8657FF" → "134 87 255" — the triplet format the token layer consumes. */
export function hexToTriplet(hex: string): string {
  const n = hex.replace("#", "");
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

/* ── persisted UI prefs (server-validated domains: density/font_scale/motion) ── */

export type Density = "compact" | "comfortable" | "spacious";
export type MotionLevel = "vivid" | "standard" | "calm" | "minimal";

/** Studio workspace preferences mirrored to the account (validated on the server too). */
export interface StudioPrefsPayload {
  device?: string;
  zoom?: number;
  customWidth?: number;
  showGrid?: boolean;
  snap?: boolean;
  hiddenPanels?: string[];
}

export interface UiPrefs {
  density?: Density;
  font_scale?: number;
  motion?: MotionLevel;
  /** TEKA Studio workspace — applied by the Studio, ignored by the shell. */
  studio?: StudioPrefsPayload;
}

export const DEFAULT_UI_PREFS: Required<Omit<UiPrefs, "studio">> = {
  density: "comfortable",
  font_scale: 1,
  motion: "standard",
};

export function sanitizePrefs(input: unknown): UiPrefs {
  const src = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const out: UiPrefs = {};
  if (src.density && ["compact", "comfortable", "spacious"].includes(src.density as string)) out.density = src.density as Density;
  if (typeof src.font_scale === "number" && src.font_scale >= 0.85 && src.font_scale <= 1.35) out.font_scale = src.font_scale;
  if (src.motion && ["vivid", "standard", "calm", "minimal"].includes(src.motion as string)) out.motion = src.motion as MotionLevel;
  return out;
}

export function readStoredPrefs(): UiPrefs {
  try {
    const raw = localStorage.getItem("teka.uiPrefs");
    return raw ? sanitizePrefs(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}
