/**
 * TEKA UNIVERSE — project manifest model.
 * ONE representation drives visual editing, code editing, preview and export
 * (docs/ARCHITECTURE.md §4). Both the local engine and the backend produce it.
 */

import { uid } from "./utils";

export type BlockType =
  | "nav" | "hero" | "logos" | "features" | "stats" | "testimonials" | "cta"
  | "about" | "gallery" | "pricing" | "faq" | "team" | "bloglist" | "contact"
  | "video" | "footer";

export interface BlockProps {
  headline?: string;
  subline?: string;
  cta?: string;
  ctaSecondary?: string;
  eyebrow?: string;
  items?: BlockItem[];
  tiers?: PricingTier[];
  quote?: string;
  author?: string;
  role?: string;
  badge?: string;
  links?: { label: string; href: string }[];
  layout?: "grid" | "split" | "center" | "stack";
  [key: string]: unknown;
}

export interface BlockItem {
  title?: string;
  description?: string;
  icon?: string;
  value?: string;
  label?: string;
  image?: string;
  author?: string;
  role?: string;
  quote?: string;
  question?: string;
  answer?: string;
  category?: string;
}

export interface PricingTier {
  name: string;
  price: string;
  period?: string;
  features: string[];
  highlighted?: boolean;
  cta?: string;
}

export interface BlockStyles {
  paddingY?: number;
  maxWidth?: number;
  align?: "start" | "center" | "end";
  background?: string;
  [key: string]: number | string | undefined;
}

export interface Block {
  id: string;
  type: BlockType;
  props: BlockProps;
  styles: BlockStyles;
  animation?: string; // Motion Lab preset key
}

export interface Theme {
  direction: string; // Design Universe style key
  palette: { bg: string; surface: string; text: string; muted: string; accent: string; accent2: string; mode: "dark" | "light" };
  fonts: { display: string; body: string };
  radius: number;
  mode: "dark" | "light";
  dir?: "ltr" | "rtl";
}

export interface Page {
  id: string;
  name: string;
  path: string;
  blocks: Block[];
  sourceHtml?: string; // explicit code override (code view round-trip)
}

export interface Manifest {
  version: 1;
  theme: Theme;
  pages: Page[];
  assets: { id: string; name: string; dataUrl: string; kind: "image" | "other" }[];
}

export const BLOCK_LIBRARY: {
  type: BlockType;
  label: string;
  labelFa: string;
  defaultProps: () => BlockProps;
}[] = [
  { type: "nav", label: "Navigation", labelFa: "ناوبری", defaultProps: () => ({ headline: "Brand", links: [{ label: "Features", href: "#" }, { label: "Pricing", href: "#" }, { label: "Contact", href: "#" }], cta: "Get started" }) },
  { type: "hero", label: "Hero", labelFa: "هیرو", defaultProps: () => ({ eyebrow: "New", headline: "A headline worth remembering", subline: "One sentence that makes the promise concrete.", cta: "Start now", ctaSecondary: "Learn more" }) },
  { type: "logos", label: "Logo strip", labelFa: "نوار لوگوها", defaultProps: () => ({ headline: "Trusted by", items: [{ title: "Nova" }, { title: "Orbit" }, { title: "Kite" }, { title: "Atlas" }, { title: "Prism" }] }) },
  { type: "features", label: "Features", labelFa: "امکانات", defaultProps: () => ({ eyebrow: "Why us", headline: "Everything you need", items: [1, 2, 3].map((i) => ({ title: `Capability ${i}`, description: "A concrete benefit described in one clear sentence." })) }) },
  { type: "stats", label: "Stats", labelFa: "آمار", defaultProps: () => ({ items: [{ value: "12k+", label: "Users" }, { value: "98%", label: "Satisfaction" }, { value: "40+", label: "Countries" }] }) },
  { type: "testimonials", label: "Testimonials", labelFa: "نظرات", defaultProps: () => ({ headline: "Loved by teams", items: [{ quote: "This changed how we ship.", author: "A. Karimi", role: "CTO" }] }) },
  { type: "cta", label: "Call to action", labelFa: "دعوت به اقدام", defaultProps: () => ({ headline: "Ready when you are", subline: "Start in minutes. No setup required.", cta: "Get started" }) },
  { type: "about", label: "About", labelFa: "درباره ما", defaultProps: () => ({ eyebrow: "About", headline: "Our story", subline: "A short paragraph about the mission.", items: [{ title: "Mission", description: "What drives the work." }] }) },
  { type: "gallery", label: "Gallery", labelFa: "گالری", defaultProps: () => ({ headline: "Selected work", items: [{ title: "Project One", category: "Branding" }, { title: "Project Two", category: "Product" }, { title: "Project Three", category: "Web" }] }) },
  { type: "pricing", label: "Pricing", labelFa: "تعرفه‌ها", defaultProps: () => ({ headline: "Simple pricing", tiers: [{ name: "Starter", price: "$9", features: ["1 project", "Email support"] }, { name: "Pro", price: "$29", highlighted: true, features: ["10 projects", "Priority support", "Custom domain"] }, { name: "Team", price: "$79", features: ["Unlimited", "SSO", "Audit logs"] }] }) },
  { type: "faq", label: "FAQ", labelFa: "سوالات متداول", defaultProps: () => ({ headline: "Questions", items: [{ question: "How fast is setup?", answer: "Under five minutes." }] }) },
  { type: "team", label: "Team", labelFa: "تیم", defaultProps: () => ({ headline: "The people", items: [{ title: "Name", role: "Founder" }, { title: "Name", role: "Engineer" }, { title: "Name", role: "Designer" }] }) },
  { type: "bloglist", label: "Blog", labelFa: "وبلاگ", defaultProps: () => ({ headline: "Latest writing", items: [{ title: "Post one", category: "Notes" }, { title: "Post two", category: "Guide" }] }) },
  { type: "contact", label: "Contact", labelFa: "تماس", defaultProps: () => ({ headline: "Say hello", subline: "We answer within a day.", cta: "Send" }) },
  { type: "video", label: "Video", labelFa: "ویدیو", defaultProps: () => ({ headline: "See it in motion", subline: "A 90-second tour.", badge: "▶ Play" }) },
  { type: "footer", label: "Footer", labelFa: "پاورقی", defaultProps: () => ({ headline: "Brand", links: [{ label: "Privacy", href: "#" }, { label: "Terms", href: "#" }], subline: "© 2026 Brand. All rights reserved." }) },
];

export function blockMeta(type: BlockType) {
  return BLOCK_LIBRARY.find((b) => b.type === type);
}

export function createBlock(type: BlockType): Block {
  const meta = blockMeta(type);
  return { id: uid("bl"), type, props: meta ? meta.defaultProps() : {}, styles: { paddingY: type === "hero" ? 96 : 72 } };
}

export const DEFAULT_THEME: Theme = {
  direction: "futuristic",
  palette: { bg: "#08090F", surface: "#101321", text: "#F5F5FA", muted: "#A7A2BC", accent: "#8657FF", accent2: "#4B9DFF", mode: "dark" },
  fonts: { display: "Space Grotesk", body: "Inter" },
  radius: 16,
  mode: "dark",
  dir: "ltr",
};

export function createEmptyManifest(theme: Theme = DEFAULT_THEME): Manifest {
  return { version: 1, theme, pages: [createPage("Home", "/")], assets: [] };
}

export function createPage(name: string, path: string, withDefaultBlocks = false): Page {
  const blocks: Block[] = withDefaultBlocks
    ? [createBlock("nav"), createBlock("hero"), createBlock("features"), createBlock("cta"), createBlock("footer")]
    : [];
  return { id: `pg_${name.toLowerCase().replace(/[^a-z0-9]/g, "")}_${Math.random().toString(36).slice(2, 6)}`, name, path, blocks };
}

export function findPage(manifest: Manifest, pageId: string): Page | undefined {
  return manifest.pages.find((p) => p.id === pageId);
}

export function findBlock(manifest: Manifest, blockId: string): { page: Page; block: Block; index: number } | undefined {
  for (const page of manifest.pages) {
    const index = page.blocks.findIndex((b) => b.id === blockId);
    if (index >= 0) return { page, block: page.blocks[index]!, index };
  }
  return undefined;
}

export function pageCount(manifest: Manifest): number {
  return manifest.pages.length;
}

/** Structural validation used before save/restore and by the AI validator parity test. */
export function validateManifest(m: Manifest): string[] {
  const errors: string[] = [];
  if (!m || typeof m !== "object") return ["manifest is not an object"];
  if (m.version !== 1) errors.push("unsupported manifest version");
  if (!Array.isArray(m.pages) || m.pages.length === 0) errors.push("manifest must contain at least one page");
  const ids = new Set<string>();
  for (const page of m.pages) {
    if (!page.id || !page.name || !page.path) errors.push(`page missing id/name/path: ${JSON.stringify(page).slice(0, 60)}`);
    for (const block of page.blocks ?? []) {
      if (!block.id) errors.push("block missing id");
      else if (ids.has(block.id)) errors.push(`duplicate block id: ${block.id}`);
      else ids.add(block.id);
      if (!BLOCK_LIBRARY.some((b) => b.type === block.type)) errors.push(`unknown block type: ${String(block.type)}`);
    }
  }
  return errors;
}
