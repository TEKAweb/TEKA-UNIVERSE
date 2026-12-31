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
  | "whatsapp" | "telegram" | "contactForm" | "enamad"
  /* v5 · document-engine primitives (tree nodes) */
  | "container" | "heading" | "text" | "button" | "image"
  /* v5 · reusable component instance (see Manifest.components) */
  | "component";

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
export const BREAKPOINTS = ["laptop", "tablet", "mobile"] as const;
export type Breakpoint = (typeof BREAKPOINTS)[number];
export type BreakpointOrDesktop = "desktop" | Breakpoint;
/** Upper bounds (max-width media queries), widest first. Each breakpoint
 *  inherits everything it does not override from the wider ones
 *  (mobile ← tablet ← laptop ← desktop), exactly as the media queries cascade. */
export const BREAKPOINT_MAX_WIDTH: Record<Breakpoint, number> = { laptop: 1365, tablet: 1023, mobile: 767 };

/** Every property here is rendered by manifestToHtml (CSS custom properties
 *  on the block wrapper) — nothing in this list is a display-only control. */
/** Numeric style keys also accept a token reference ("$space.md"), resolved by the renderer. */
export type NumValue = number | string;

export interface BlockStyles {
  /* ── v5 · layout (flex / grid containers) ── */
  direction?: "row" | "column" | "row-reverse" | "column-reverse";
  justify?: "start" | "center" | "end" | "space-between" | "space-around" | "space-evenly";
  alignItems?: "start" | "center" | "end" | "stretch" | "baseline";
  wrap?: "wrap" | "nowrap";
  gap?: number | string;
  columns?: number; // grid column count (2–12); 0/undefined = flex
  /* ── v5 · size ── */
  width?: number | string;
  height?: number | string;
  /* ── v5 · typography ── */
  fontFamily?: string; // font name or $font.<token>
  fontSize?: number | string; // px
  fontWeight?: number | string;
  lineHeight?: number | string; // multiplier
  letterSpacing?: number | string; // em
  paddingY?: number | string;
  paddingX?: number | string;
  maxWidth?: number | string;
  minHeight?: number | string;
  marginTop?: number | string;
  marginBottom?: number | string;
  opacity?: number; // 0–1
  radius?: number | string; // px
  border?: string; // CSS border shorthand, e.g. "1px solid #333"
  shadow?: string; // CSS box-shadow value, e.g. "0 8px 24px rgba(0,0,0,.25)"
  background?: string; // color, gradient or url(...)
  textColor?: string;
  align?: "start" | "center" | "end";
  textAlign?: "start" | "center" | "end";
  [key: string]: number | string | undefined;
}

export interface Block {
  id: string;
  type: BlockType;
  props: BlockProps;
  styles: BlockStyles;
  /** v5 · nested child nodes, in document order. Absent/empty = leaf. */
  children?: Block[];
  /** v5 · this node is an instance of `Manifest.components[ref]`. */
  ref?: string;
  /** v5 · per-instance overrides keyed by the definition node id they target. */
  overrides?: Record<string, { props?: BlockProps; styles?: BlockStyles; responsive?: Partial<Record<Breakpoint, BlockStyles>> }>;
  /** v5 · selected variant option (name) for the component's variant property. */
  variant?: string;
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

/* ── v5 · design tokens ─────────────────────────────────────────────────────
   Global, named values that node styles can reference as "$group.name"
   (e.g. "$color.primary"). The renderer resolves references at render time, so
   changing a token updates every element that uses it; a reference to a token
   that no longer exists falls back to the inherited default and is reported by
   validateManifest — it never crashes a render. */
export const TOKEN_GROUPS = ["color", "font", "fontSize", "fontWeight", "space", "radius", "shadow", "container"] as const;
export type TokenGroup = (typeof TOKEN_GROUPS)[number];
export type DesignTokens = Partial<Record<TokenGroup, Record<string, string | number>>>;

export interface Theme {
  direction: string; // Design Universe style key
  palette: { bg: string; surface: string; text: string; muted: string; accent: string; accent2: string; mode: "dark" | "light" };
  fonts: { display: string; body: string };
  radius: number;
  mode: "dark" | "light";
  dir?: "ltr" | "rtl";
  /** v5 · global design tokens (see TOKEN_GROUPS). */
  tokens?: DesignTokens;
}

export interface Page {
  id: string;
  name: string;
  path: string;
  /** Root nodes of the page tree, in document order. Nodes nest through `children`. */
  blocks: Block[];
  sourceHtml?: string; // explicit code override (code view round-trip)
  /** v5 · page-level token overrides, merged over the manifest tokens for this page only. */
  tokens?: DesignTokens;
}

/* ── v5 · reusable components ────────────────────────────────────────────── */
export interface ComponentProp {
  key: string;
  label: string;
  defaultValue?: string;
}
export interface ComponentVariantOption {
  name: string;
  /** Styles applied on top of the root node's styles when this option is chosen. */
  styles?: BlockStyles;
}
export interface ComponentDef {
  id: string;
  name: string;
  /** The definition tree. Its node ids are stable; instances reference them in `overrides`. */
  root: Block;
  /** Exposed text properties; `{{key}}` inside the definition text is replaced per instance. */
  props?: ComponentProp[];
  /** Optional variant property: the instance picks one option. */
  variantProperty?: string;
  variants?: ComponentVariantOption[];
  /** Component-level token overrides applied to the whole instance subtree. */
  tokens?: DesignTokens;
}

export interface Manifest {
  version: 1;
  theme: Theme;
  pages: Page[];
  assets: { id: string; name: string; dataUrl: string; kind: "image" | "other" }[];
  /** v5 · reusable component definitions. */
  components?: ComponentDef[];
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
  /* ── v5 · document-engine primitives (can be nested anywhere) ───────────── */
  { type: "container", label: "Container", labelFa: "کانتینر", defaultProps: () => ({}) },
  { type: "heading", label: "Heading", labelFa: "تیتر", defaultProps: (lang = "en") => ({ headline: lang === "fa" ? "یک تیتر شفاف" : "A clear heading", level: "2" }) },
  { type: "text", label: "Text", labelFa: "متن", defaultProps: (lang = "en") => ({ subline: lang === "fa" ? "یک پاراگراف کوتاه و دقیق." : "A short, precise paragraph." }) },
  { type: "button", label: "Button", labelFa: "دکمه", defaultProps: (lang = "en") => ({ cta: lang === "fa" ? "شروع کنید" : "Get started" }) },
  { type: "image", label: "Image", labelFa: "تصویر", defaultProps: () => ({ imageUrl: "", headline: "" }) },
];

/** Node types that accept children through a drop/canvas "into" gesture. */
export const CONTAINER_TYPES: readonly BlockType[] = ["container"];
/** Inline content nodes: no section rhythm, no wrapper padding. */
export const PRIMITIVE_TYPES: readonly BlockType[] = ["container", "heading", "text", "button", "image"];

export function blockMeta(type: BlockType) {
  return BLOCK_LIBRARY.find((b) => b.type === type);
}

export function createBlock(type: BlockType, lang: "en" | "fa" = "en"): Block {
  const meta = blockMeta(type);
  const props = meta ? meta.defaultProps(lang) : {};
  /* floating actions and the trust badge have no vertical rhythm of their own */
  const rhythmless = type === "whatsapp" || type === "telegram" || type === "enamad";
  /* v5 primitives are inline content: no section rhythm, no wrapper padding */
  if (PRIMITIVE_TYPES.includes(type)) {
    if (type === "container") return { id: uid("bl"), type, props, styles: { direction: "column", gap: 16 } };
    return { id: uid("bl"), type, props, styles: {} };
  }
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

export interface BlockLocation {
  page: Page;
  block: Block;
  /** Position inside `siblings`. */
  index: number;
  /** The list the node lives in (page roots or a parent's children). */
  siblings: Block[];
  parent: Block | null;
  /** Ancestors from the root down to the direct parent. */
  ancestors: Block[];
}

/** Tree-aware lookup: finds a node anywhere in the page tree (nested children included). */
export function findBlock(manifest: Manifest, blockId: string): BlockLocation | undefined {
  for (const page of manifest.pages) {
    const hit = findInList(page.blocks, blockId, page, []);
    if (hit) return hit;
  }
  // component definitions are addressable too (editing a definition in place);
  // their root plays the role of the page
  for (const comp of manifest.components ?? []) {
    if (!comp?.root) continue;
    const pseudo: Page = { id: `component:${comp.id}`, name: comp.name, path: "", blocks: [comp.root] };
    const hit = findInList(pseudo.blocks, blockId, pseudo, []);
    if (hit) return hit;
  }
  return undefined;
}

function findInList(list: Block[], id: string, page: Page, ancestors: Block[]): BlockLocation | undefined {
  for (let index = 0; index < list.length; index += 1) {
    const block = list[index]!;
    if (block.id === id) return { page, block, index, siblings: list, parent: ancestors[ancestors.length - 1] ?? null, ancestors };
    if (Array.isArray(block.children)) {
      const hit = findInList(block.children, id, page, [...ancestors, block]);
      if (hit) return hit;
    }
  }
  return undefined;
}

/** Every node of a page in document order (pre-order). */
export function flattenPage(page: Pick<Page, "blocks">): Block[] {
  const out: Block[] = [];
  const walk = (list: Block[]) => { for (const b of list) { out.push(b); if (Array.isArray(b.children)) walk(b.children); } };
  walk(page.blocks ?? []);
  return out;
}

export function pageCount(manifest: Manifest): number {
  return manifest.pages.length;
}

/** Structural validation used before save/restore and by the AI validator parity test.
 *  v5: tree-aware — every nested node, component definition and token reference
 *  is checked with the same rules as root nodes. */
export function validateManifest(m: Manifest): string[] {
  const errors: string[] = [];
  if (!m || typeof m !== "object") return ["manifest is not an object"];
  if (m.version !== 1) errors.push("unsupported manifest version");
  if (!Array.isArray(m.pages) || m.pages.length === 0) errors.push("manifest must contain at least one page");
  const ids = new Set<string>();
  // tokens are collected defensively: an invalid manifest must produce errors, never throw
  const tokens = collectTokens(m);
  const checkList = (list: unknown, depth: number, where: string) => {
    if (!Array.isArray(list)) { errors.push(`${where}: children must be an array`); return; }
    if (depth > MAX_TREE_DEPTH) { errors.push(`${where}: nesting deeper than ${MAX_TREE_DEPTH} levels`); return; }
    for (const block of list as Block[]) {
      if (!block || typeof block !== "object") { errors.push(`${where}: node is not an object`); continue; }
      if (!block.id) errors.push(`${where}: block missing id`);
      else if (ids.has(block.id)) errors.push(`duplicate block id: ${block.id}`);
      else ids.add(block.id);
      // "component" nodes are instances, never library blocks — validated through their ref below
      if (block.type !== "component" && !BLOCK_LIBRARY.some((b) => b.type === block.type)) errors.push(`unknown block type: ${String(block.type)}`);
      if (block.type === "component") {
        if (!block.ref) errors.push(`component instance ${block.id} has no ref`);
        else if (!m.components?.some((c) => c.id === block.ref)) errors.push(`component instance ${block.id} references missing component ${block.ref}`);
      }
      for (const ref of tokenRefsInNode(block)) if (!hasToken(tokens, ref)) errors.push(`unknown token: $${ref.group}.${ref.name}`);
      if (block.children) checkList(block.children, depth + 1, `node ${block.id}`);
    }
  };
  for (const page of m.pages) {
    if (!page || !page.id || !page.name || !page.path) errors.push(`page missing id/name/path: ${JSON.stringify(page).slice(0, 60)}`);
    if (page) checkList(page.blocks ?? [], 1, `page ${page.id}`);
  }
  if (m.components !== undefined && !Array.isArray(m.components)) errors.push("components must be an array");
  for (const comp of m.components ?? []) {
    if (!comp.id || !comp.name) errors.push("component missing id/name");
    if (!comp.root) errors.push(`component ${comp.id} has no root node`);
    else checkList([comp.root], 1, `component ${comp.id}`);
  }
  return errors;
}

export const MAX_TREE_DEPTH = 32;

/* ── v5 · normalization (the migration) ──────────────────────────────────────
   Documents written by older versions are flat: every node is a page root with
   no `children`. That shape is already a valid tree of depth 1, so the
   migration is a lossless, idempotent normalization pass — nothing is renamed,
   re-typed or dropped:
     • guarantees `pages[].blocks`, `children`, `components` and `tokens` shapes;
     • assigns an id to any node that lost one and re-issues ids for duplicates
       (a duplicate would make selection ambiguous) while keeping the node;
     • prunes empty override/visibility objects.
   It runs on the server before a manifest is stored and in the editor on open. */
export function normalizeManifest<T extends Manifest>(m: T): T {
  if (!m || typeof m !== "object") return m;
  if (!Array.isArray(m.pages)) m.pages = [];
  const seen = new Set<string>();
  const fixList = (list: Block[]) => {
    for (const node of list) {
      if (!node || typeof node !== "object") continue;
      if (typeof node.id !== "string" || !node.id || seen.has(node.id)) node.id = uid("bl");
      seen.add(node.id);
      if (!node.props || typeof node.props !== "object") node.props = {};
      if (!node.styles || typeof node.styles !== "object") node.styles = {};
      if (node.children !== undefined) {
        if (!Array.isArray(node.children)) node.children = [];
        fixList(node.children);
        if (node.children.length === 0) delete node.children;
      }
      if (node.responsive) {
        for (const k of Object.keys(node.responsive) as Breakpoint[]) { const o = node.responsive[k]; if (!o || !Object.keys(o).length) delete node.responsive[k]; }
        if (!Object.keys(node.responsive).length) delete node.responsive;
      }
      if (node.hiddenOn && !node.hiddenOn.length) delete node.hiddenOn;
      if (node.overrides && !Object.keys(node.overrides).length) delete node.overrides;
    }
  };
  for (const page of m.pages) {
    if (!page || typeof page !== "object") continue;
    if (!Array.isArray(page.blocks)) page.blocks = [];
    fixList(page.blocks);
  }
  if (m.components === undefined) m.components = [];
  else if (Array.isArray(m.components)) for (const c of m.components) { if (c?.root) fixList([c.root]); }
  if (!m.theme || typeof m.theme !== "object") m.theme = { ...DEFAULT_THEME };
  if (!m.theme.tokens || typeof m.theme.tokens !== "object") m.theme.tokens = defaultTokens(m.theme);
  if (!Array.isArray(m.assets)) m.assets = [];
  return m;
}

/* ── v5 · tokens ─────────────────────────────────────────────────────────── */
export const TOKEN_REF = /^\$([a-zA-Z]+)\.(\w+)$/;

/** Token set in effect for a page (manifest tokens overlaid by page tokens, then any component tokens). */
export function tokensFor(manifest: Manifest, page?: Page | null, extra?: DesignTokens): DesignTokens {
  return mergeTokens(manifest.theme?.tokens, page?.tokens, extra);
}

export function mergeTokens(...sources: (DesignTokens | undefined)[]): DesignTokens {
  const out: DesignTokens = {};
  for (const src of sources) {
    if (!src) continue;
    for (const group of Object.keys(src) as TokenGroup[]) {
      const entries = src[group];
      if (!entries || typeof entries !== "object") continue;
      out[group] = { ...(out[group] ?? {}), ...entries };
    }
  }
  return out;
}

export function parseTokenRef(value: unknown): { group: string; name: string } | null {
  if (typeof value !== "string") return null;
  const m = TOKEN_REF.exec(value);
  return m ? { group: m[1]!, name: m[2]! } : null;
}

export function hasToken(tokens: DesignTokens, ref: { group: string; name: string }): boolean {
  const g = tokens[ref.group as TokenGroup] as Record<string, unknown> | undefined;
  return !!g && Object.prototype.hasOwnProperty.call(g, ref.name);
}

/** Resolves a style value: token references become their current value, everything else passes through. */
export function resolveToken(value: string | number | undefined, tokens: DesignTokens): string | number | undefined {
  const ref = parseTokenRef(value);
  if (!ref) return value;
  const g = tokens[ref.group as TokenGroup] as Record<string, string | number> | undefined;
  if (g && Object.prototype.hasOwnProperty.call(g, ref.name)) return g[ref.name];
  return undefined; // dangling reference → renderer falls back to the inherited default
}

export function defaultTokens(theme: Theme): DesignTokens {
  return {
    color: { bg: theme.palette.bg, surface: theme.palette.surface, text: theme.palette.text, muted: theme.palette.muted, primary: theme.palette.accent, secondary: theme.palette.accent2 },
    font: { display: theme.fonts.display, body: theme.fonts.body },
    fontSize: { xs: 12, sm: 14, md: 16, lg: 20, xl: 28, "2xl": 40, "3xl": 56 },
    fontWeight: { regular: 400, medium: 500, semibold: 600, bold: 700 },
    space: { xs: 4, sm: 8, md: 16, lg: 24, xl: 40, "2xl": 64, "3xl": 96 },
    radius: { sm: 6, md: theme.radius, lg: 24, full: 999 },
    shadow: { sm: "0 2px 8px rgba(0,0,0,.12)", md: "0 8px 24px rgba(0,0,0,.18)", lg: "0 20px 48px rgba(0,0,0,.28)" },
    container: { sm: 720, md: 1120, lg: 1320 },
  };
}

function tokenRefsInNode(node: Block): { group: string; name: string }[] {
  const refs: { group: string; name: string }[] = [];
  const scan = (styles: Partial<BlockStyles> | undefined) => {
    if (!styles) return;
    for (const v of Object.values(styles)) { const r = parseTokenRef(v); if (r) refs.push(r); }
  };
  scan(node.styles);
  for (const o of Object.values(node.responsive ?? {})) scan(o);
  for (const o of Object.values(node.overrides ?? {})) { scan(o.styles); for (const r of Object.values(o.responsive ?? {})) scan(r); }
  return refs;
}

function collectTokens(m: Manifest): DesignTokens {
  const pages = Array.isArray(m.pages) ? m.pages : [];
  const components = Array.isArray(m.components) ? m.components : [];
  return mergeTokens(m?.theme?.tokens, ...pages.map((p) => p?.tokens), ...components.map((c) => c?.tokens));
}
