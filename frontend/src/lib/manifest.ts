/**
 * TEKA UNIVERSE — project manifest model.
 * ONE representation drives visual editing, code editing, preview and export
 * (docs/ARCHITECTURE.md §4). Both the local engine and the backend produce it.
 */

import { uid } from "./id";

export type BlockType =
  | "nav" | "hero" | "logos" | "features" | "stats" | "testimonials" | "cta"
  | "about" | "gallery" | "pricing" | "faq" | "team" | "bloglist" | "contact"
  | "video" | "footer"
  /* v4 · Iran-native blocks */
  | "whatsapp" | "telegram" | "contactForm" | "enamad";

export interface BlockProps {
  headline?: string;
  /* v4 · Iran-native block fields */
  phone?: string;
  username?: string;
  message?: string;
  position?: "bottom-right" | "bottom-left";
  color?: string;
  channel?: "none" | "telegram" | "whatsapp";
  channelId?: string;
  imageUrl?: string;
  code?: string;
  script?: string;
  submitLabel?: string;
  successMessage?: string;
  namePlaceholder?: string;
  phonePlaceholder?: string;
  messagePlaceholder?: string;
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

/** Breakpoints with their own style overrides. Desktop is the base style; a
 *  narrower breakpoint only overrides what was explicitly set for it, so a
 *  mobile edit can never overwrite the desktop styling. */
export const BREAKPOINTS = ["tablet", "mobile"] as const;
export type Breakpoint = (typeof BREAKPOINTS)[number];
/** Upper bounds (max-width media queries) matching the viewport presets. */
export const BREAKPOINT_MAX_WIDTH: Record<Breakpoint, number> = { tablet: 1023, mobile: 767 };

/** Every property here is rendered by manifestToHtml (CSS custom properties
 *  on the block wrapper) — nothing in this list is a display-only control. */
export interface BlockStyles {
  paddingY?: number;
  paddingX?: number;
  maxWidth?: number;
  minHeight?: number;
  marginTop?: number;
  marginBottom?: number;
  opacity?: number; // 0–1
  radius?: number; // px
  border?: string; // CSS border shorthand, e.g. "1px solid #333"
  shadow?: string; // CSS box-shadow value, e.g. "0 8px 24px rgba(0,0,0,.25)"
  background?: string; // color, gradient or url(...)
  textColor?: string;
  align?: "start" | "center" | "end";
  textAlign?: "start" | "center" | "end";
  fontSize?: number; // percentage scale of the block text, 50–200
  [key: string]: number | string | undefined;
}

export interface Block {
  id: string;
  type: BlockType;
  props: BlockProps;
  styles: BlockStyles;
  animation?: string; // Motion Lab preset key
  /** Author-facing layer name (defaults to the block type label). */
  name?: string;
  /** Hidden blocks are not rendered on canvas or in the published site. */
  hidden?: boolean;
  /** Locked blocks cannot be selected, moved or deleted on the canvas. */
  locked?: boolean;
  /** Per-breakpoint style overrides (desktop stays the base). */
  responsive?: Partial<Record<Breakpoint, BlockStyles>>;
  /** Responsive visibility: the block is not rendered at these breakpoints. */
  hiddenOn?: Breakpoint[];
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
  /** `lang` lets a block ship Persian copy into a Persian project. */
  defaultProps: (lang?: "en" | "fa") => BlockProps;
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
  /* ── v4 · Iran-native blocks ─────────────────────────────────────────── */
  {
    type: "whatsapp",
    label: "Floating WhatsApp",
    labelFa: "واتساپ شناور",
    defaultProps: (lang = "en") => ({
      phone: "989120000000",
      message: lang === "fa" ? "سلام، از طریق سایت با شما تماس می‌گیرم." : "Hello, I found you through your website.",
      position: "bottom-right",
      color: "#25D366",
      cta: lang === "fa" ? "چت در واتساپ" : "Chat on WhatsApp",
    }),
  },
  {
    type: "telegram",
    label: "Floating Telegram",
    labelFa: "تلگرام شناور",
    defaultProps: (lang = "en") => ({
      username: "teka",
      message: lang === "fa" ? "سلام، راهنمایی می‌خواهم." : "Hi, I have a question.",
      position: "bottom-left",
      color: "#0088CC",
      cta: lang === "fa" ? "پیام در تلگرام" : "Message on Telegram",
    }),
  },
  {
    type: "contactForm",
    label: "Smart Contact Form",
    labelFa: "فرم هوشمند تماس",
    defaultProps: (lang = "en") => ({
      headline: lang === "fa" ? "پیام بگذارید" : "Leave a message",
      subline: lang === "fa" ? "در کمتر از یک روز پاسخ می‌دهیم." : "We answer within a day.",
      channel: "whatsapp",
      phone: "989120000000",
      submitLabel: lang === "fa" ? "ارسال پیام" : "Send message",
      successMessage: lang === "fa" ? "پیام شما ارسال شد. به‌زودی با شما تماس می‌گیریم." : "Your message was sent. We will be in touch shortly.",
      namePlaceholder: lang === "fa" ? "نام و نام خانوادگی" : "Full name",
      phonePlaceholder: lang === "fa" ? "شماره تماس" : "Phone number",
      messagePlaceholder: lang === "fa" ? "پیام شما…" : "Your message…",
    }),
  },
  {
    type: "enamad",
    label: "Enamad Badge",
    labelFa: "نماد اعتماد الکترونیکی",
    defaultProps: () => ({
      headline: "نماد اعتماد الکترونیکی",
      code: "",
      imageUrl: "",
      script: "",
      subline: "پیشنهاد می‌شود این نشان در پاورقی و کنار اطلاعات تماس قرار بگیرد.",
    }),
  },
];

export function blockMeta(type: BlockType) {
  return BLOCK_LIBRARY.find((b) => b.type === type);
}

export function createBlock(type: BlockType, lang: "en" | "fa" = "en"): Block {
  const meta = blockMeta(type);
  const props = meta ? meta.defaultProps(lang) : {};
  /* floating actions and the trust badge have no vertical rhythm of their own */
  const rhythmless = type === "whatsapp" || type === "telegram" || type === "enamad";
  return { id: uid("bl"), type, props, styles: rhythmless ? { paddingY: 0 } : { paddingY: type === "hero" ? 96 : 72 } };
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
