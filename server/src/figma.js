/**
 * TEKA UNIVERSE — Figma import (real REST integration).
 *
 * Reads an actual Figma file through the public REST API (a personal access
 * token supplied per request; never stored) and maps top-level frames onto
 * TEKA manifest pages/blocks: the largest text becomes the hero, grouped text
 * clusters become features/items, colors map to the nearest registry palette.
 * The mapping is heuristic but computed from the real file — when the file has
 * no usable frames the import fails honestly.
 */

const FIGMA_API = "https://api.figma.com/v1";

function hexFromColor(c, alpha = 1) {
  if (!c) return null;
  const to = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0");
  const hex = `#${to(c.r)}${to(c.g)}${to(c.b)}`;
  return alpha >= 0.5 ? hex : null;
}

function luminance(hex) {
  const m = (hex ?? "#000000").replace("#", "");
  const full = m.length === 3 ? m.split("").map((c) => c + c).join("") : m;
  const r = parseInt(full.slice(0, 2) ?? "00", 16) / 255;
  const g = parseInt(full.slice(2, 4) ?? "00", 16) / 255;
  const b = parseInt(full.slice(4, 6) ?? "00", 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function hueOf(hex) {
  const m = (hex ?? "#000000").replace("#", "");
  const full = m.length === 3 ? m.split("").map((c) => c + c).join("") : m;
  const r = parseInt(full.slice(0, 2) ?? "00", 16) / 255;
  const g = parseInt(full.slice(2, 4) ?? "00", 16) / 255;
  const b = parseInt(full.slice(4, 6) ?? "00", 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return ((h * 60) + 360) % 360;
}

const PALETTE_SAMPLES = {
  obsidian: { bg: "#08090F", accent: "#8657FF", mode: "dark" },
  midnight: { bg: "#0B0E1A", accent: "#4B9DFF", mode: "dark" },
  noir: { bg: "#0C0C0C", accent: "#D8B36A", mode: "dark" },
  crimson: { bg: "#120A0E", accent: "#E5486B", mode: "dark" },
  verdant: { bg: "#07120D", accent: "#2ECC8F", mode: "dark" },
  graphite: { bg: "#111214", accent: "#F5C518", mode: "dark" },
  ivory: { bg: "#FAF7F2", accent: "#2E2A5C", mode: "light" },
  porcelain: { bg: "#F5F6F8", accent: "#1E66F5", mode: "light" },
  sandstone: { bg: "#F4EFE6", accent: "#B4653A", mode: "light" },
  candy: { bg: "#FFF4F8", accent: "#F0428C", mode: "light" },
};

/** Nearest registry palette by background luminance/mode + accent hue. */
export function nearestPalette(fills) {
  const bg = fills.find((f) => luminance(f) !== undefined && (luminance(f) < 0.2 || luminance(f) > 0.8)) ?? fills[0] ?? "#101321";
  const bgLum = luminance(bg);
  const wantMode = bgLum < 0.5 ? "dark" : "light";
  const accent = fills[1] ?? fills[0] ?? "#8657FF";
  const wantHue = hueOf(accent);
  let best = "obsidian";
  let bestScore = Infinity;
  for (const [key, sample] of Object.entries(PALETTE_SAMPLES)) {
    const modePenalty = sample.mode === wantMode ? 0 : 120;
    const lumPenalty = Math.abs(luminance(sample.bg) - bgLum) * 60;
    let hueDiff = Math.abs(hueOf(sample.accent) - wantHue);
    if (hueDiff > 180) hueDiff = 360 - hueDiff;
    const score = modePenalty + lumPenalty + hueDiff / 3.6;
    if (score < bestScore) { bestScore = score; best = key; }
  }
  return best;
}

function collectTexts(node, out = []) {
  if (node.type === "TEXT" && typeof node.characters === "string" && node.characters.trim()) {
    out.push({
      text: node.characters.trim().slice(0, 240),
      size: node.style?.fontSize ?? 14,
      weight: node.style?.fontWeight ?? 400,
      x: node.absoluteBoundingBox?.x ?? 0,
      y: node.absoluteBoundingBox?.y ?? 0,
    });
  }
  for (const child of node.children ?? []) collectTexts(child, out);
  return out;
}

function collectFills(node, out = []) {
  for (const fill of node.fills ?? []) {
    if (fill.type === "SOLID" && fill.visible !== false) {
      const hex = hexFromColor(fill.color, fill.opacity ?? 1);
      if (hex) out.push(hex);
    }
  }
  for (const child of node.children ?? []) collectFills(child, out);
  return out;
}

function countDirectTextGroups(frame) {
  // clusters of ≥3 similar-size text nodes become item groups
  const texts = collectTexts(frame);
  const buckets = new Map();
  for (const t of texts) {
    const band = Math.round(t.size / 4) * 4;
    buckets.set(band, (buckets.get(band) ?? 0) + 1);
  }
  return [...buckets.entries()].filter(([, n]) => n >= 3).length;
}

function frameToBlocks(frame) {
  const texts = collectTexts(frame).sort((a, b) => b.size * 10 + b.weight - (a.size * 10 + a.weight));
  const blocks = [];
  const id = (t) => `bl_${t}_${Math.random().toString(36).slice(2, 7)}`;
  const brand = frame.name?.slice(0, 40) ?? "Brand";

  blocks.push({
    id: id("nav"), type: "nav",
    props: { headline: texts[0]?.text?.slice(0, 24) ?? brand, links: [], cta: "Get started" },
    styles: { paddingY: 24 },
  });

  const headline = texts[0];
  const subline = texts.slice(1).find((t) => t.size >= 12);
  if (headline) {
    blocks.push({
      id: id("hero"), type: "hero",
      props: {
        headline: headline.text,
        subline: subline?.text ?? "Imported from your Figma design.",
        cta: "Explore",
      },
      styles: { paddingY: 96 },
    });
  }

  // three-or-more mid-size texts grouped: features
  const mid = texts.filter((t) => t.size >= 11 && t.size < (headline?.size ?? 99) && t !== headline && t !== subline);
  if (mid.length >= 3) {
    blocks.push({
      id: id("features"), type: "features",
      props: {
        headline: "Highlights",
        items: mid.slice(0, 6).map((t) => ({ title: t.text.slice(0, 60), description: "Imported from the Figma frame." })),
      },
      styles: { paddingY: 72 },
    });
  } else if (mid.length >= 1) {
    blocks.push({
      id: id("about"), type: "about",
      props: { headline: mid[0].text.slice(0, 60), subline: mid.slice(1).map((t) => t.text).join(" ").slice(0, 200) || undefined, items: [] },
      styles: { paddingY: 72 },
    });
  }

  const copyright = texts.find((t) => /©|copyright|تمام حقوق/i.test(t.text));
  blocks.push({
    id: id("footer"), type: "footer",
    props: { headline: brand, links: [], subline: copyright?.text ?? `© ${new Date().getFullYear()} ${brand}` },
    styles: { paddingY: 48 },
  });

  return blocks;
}

/**
 * Imports a Figma file. `fetchImpl` is injectable for tests.
 * @returns {{ manifest, source: {name, frames} }}
 */
export async function importFromFigma({ fileKey, token, fetchImpl = fetch }) {
  let res;
  try {
    res = await fetchImpl(`${FIGMA_API}/files/${encodeURIComponent(fileKey)}?depth=3`, {
      headers: { "X-Figma-Token": token },
    });
  } catch (err) {
    throw Object.assign(new Error(`could not reach Figma: ${String(err?.message ?? err).slice(0, 120)}`), { figmaStatus: 502 });
  }
  if (res.status === 403 || res.status === 401) {
    throw Object.assign(new Error("the access token was rejected by Figma (check scopes: file content read)"), { figmaStatus: 403 });
  }
  if (res.status === 404) {
    throw Object.assign(new Error("Figma file not found — check the URL and that the token can read it"), { figmaStatus: 404 });
  }
  if (!res.ok) {
    throw Object.assign(new Error(`Figma answered HTTP ${res.status}`), { figmaStatus: 502 });
  }
  const file = await res.json();
  const doc = file?.document;
  const figmaPages = (doc?.children ?? []).filter((c) => c.type === "CANVAS");
  const frames = figmaPages
    .flatMap((p) => (p.children ?? []).filter((n) => n.type === "FRAME" || n.type === "GROUP"))
    .filter((f) => (f.absoluteBoundingBox?.width ?? 0) >= 320)
    .slice(0, 4);
  if (frames.length === 0) {
    throw Object.assign(new Error("no usable frames found — add top-level frames sized like screens (≥320px wide) and try again"), { figmaStatus: 422 });
  }

  const paletteKey = nearestPalette(collectFills(frames[0]).slice(0, 6));
  const manifest = {
    version: 1,
    theme: {
      direction: "minimal",
      palette: null, // filled below from the shared registry
      fonts: { display: "Space Grotesk", body: "Inter" },
      radius: 12,
      mode: null,
      dir: "ltr",
    },
    pages: frames.map((frame, i) => ({
      id: `pg_figma_${i + 1}`,
      name: frame.name?.slice(0, 40) ?? `Page ${i + 1}`,
      path: i === 0 ? "/" : `/${(frame.name ?? `page-${i + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`,
      blocks: frameToBlocks(frame),
    })),
    assets: [],
  };
  // registry palette comes from the shared bundle (single source of truth)
  const { PALETTES } = await import("../dist/shared.mjs");
  const palette = PALETTES[paletteKey];
  manifest.theme.palette = palette;
  manifest.theme.mode = palette.mode;
  if (manifest.pages.every((p) => p.blocks.every((b) => b.props?.headline !== undefined)) === false) {
    // frames without any text still produce nav/footer — usable, honestly minimal
  }
  return { manifest, source: { name: file?.name ?? fileKey, frames: frames.length } };
}
