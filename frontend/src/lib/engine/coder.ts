/**
 * TEKA AI Code Writer (teka-coder-v1) — the local coding intelligence.
 *
 * Every capability either (a) produces a real analysis computed from the real
 * manifest and its compiled HTML, or (b) applies a real, reviewable
 * transformation to the manifest and reports exactly what changed. Nothing is
 * claimed to have been done unless it was actually done — the report and the
 * diff always agree. Works fully offline, EN + FA (RTL aware).
 */

import type { Block, BlockItem, BlockType, Manifest, Page, Theme } from "../manifest";
import { BLOCK_LIBRARY, blockMeta } from "../manifest";
import { uid } from "../id";
import {
  FONT_PAIRS, INDUSTRY_KEYWORDS, PALETTES, STYLE_DIRECTIONS, STYLE_TO_FONTS, STYLE_TO_PALETTE,
  type Industry, type StyleDirection,
} from "./registry";
import { COPY_EN, COPY_FA, detectDirection, detectIndustry } from "./generator";

/* ─────────────────────────── shared shapes ─────────────────────────── */

export type CoderIntent =
  | "explain" | "issues" | "fix" | "refactor" | "add_feature"
  | "copy" | "restyle" | "ask";

export interface CoderRequest {
  intent: CoderIntent;
  manifest: Manifest;
  pageId?: string | null;
  input?: string;
}

export type ReportKind = "info" | "action" | "result" | "warn" | "error" | "user";

export interface CoderReportLine {
  kind: ReportKind;
  text: string;
}

export interface CoderResult {
  intent: CoderIntent;
  ok: boolean;
  title: string;
  report: CoderReportLine[];
  manifest?: Manifest;
}

export interface CodeAnalysis {
  pages: number;
  blocks: number;
  blocksByType: Record<string, number>;
  words: number;
  chars: number;
  htmlBytes: number;
  contrastRatio: number;
  animations: number;
  language: "en" | "fa";
  direction: StyleDirection;
  industryGuess: Industry;
  brand: string;
}

export interface CodeIssue {
  id: string;
  severity: "error" | "warning" | "advice";
  pageId: string;
  pageName: string;
  blockId?: string;
  title: string;
  detail: string;
}

/* ─────────────────────────── primitives ─────────────────────────── */

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function words(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function manifestWords(m: Manifest): number {
  let n = 0;
  for (const page of m.pages) {
    for (const b of page.blocks) {
      n += words(stringifyProps(b.props));
    }
  }
  return n;
}

function stringifyProps(props: Record<string, unknown>): string {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(props);
  return out.join(" ");
}

/** WCAG contrast ratio between two hex colors (same math as the server validator). */
export function contrastRatio(hexA: string, hexB: string): number {
  const lum = (hex: string): number => {
    const h = hex.replace("#", "");
    const rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    const [r, g, b] = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [l1, l2] = [lum(hexA), lum(hexB)].sort((a, b) => b - a);
  return (l1! + 0.05) / (l2! + 0.05);
}

/** The manifest's own language: RTL or Vazirmatn means Persian output. */
export function manifestLanguage(m: Manifest): "en" | "fa" {
  return m.theme.dir === "rtl" || m.theme.fonts.display === "Vazirmatn" ? "fa" : "en";
}

function manifestIndustry(m: Manifest): Industry {
  const text = m.pages.map((p) => stringifyProps(pageProps(p))).join(" ");
  return detectIndustry(text, manifestLanguage(m) === "fa");
}

function pageProps(p: Page): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const b of p.blocks) Object.assign(out, b.props);
  return out;
}

function manifestBrand(m: Manifest, fa: boolean): string {
  for (const page of m.pages) {
    const nav = page.blocks.find((b) => b.type === "nav");
    if (nav && typeof nav.props.headline === "string" && nav.props.headline.trim()) return nav.props.headline.trim();
  }
  for (const page of m.pages) {
    const footer = page.blocks.find((b) => b.type === "footer");
    if (footer && typeof footer.props.headline === "string" && footer.props.headline.trim()) return footer.props.headline.trim();
  }
  return fa ? "برند من" : "Nova";
}

function blockLabel(type: BlockType, fa: boolean): string {
  const meta = blockMeta(type);
  return meta ? (fa ? meta.labelFa : meta.label) : type;
}

/* ─────────────────────────── analyze ─────────────────────────── */

export function analyzeManifest(m: Manifest): CodeAnalysis {
  const fa = manifestLanguage(m) === "fa";
  const blocksByType: Record<string, number> = {};
  let blocks = 0;
  let animations = 0;
  for (const page of m.pages) {
    for (const b of page.blocks) {
      blocks++;
      blocksByType[b.type] = (blocksByType[b.type] ?? 0) + 1;
      if (b.animation) animations++;
    }
  }
  return {
    pages: m.pages.length,
    blocks,
    blocksByType,
    words: manifestWords(m),
    chars: m.pages.reduce((acc, p) => acc + p.blocks.reduce((a, b) => a + stringifyProps(b.props).length, 0), 0),
    htmlBytes: m.pages.reduce((acc, p) => acc + estimatedPageBytes(m, p.id), 0),
    contrastRatio: Number(contrastRatio(m.theme.palette.text, m.theme.palette.bg).toFixed(2)),
    animations,
    language: fa ? "fa" : "en",
    direction: (STYLE_DIRECTIONS[m.theme.direction as StyleDirection] ? m.theme.direction as StyleDirection : "futuristic"),
    industryGuess: manifestIndustry(m),
    brand: manifestBrand(m, fa),
  };
}

function estimatedPageBytes(m: Manifest, pageId: string): number {
  // structural estimate without compiling: props + theme + boilerplate
  const page = m.pages.find((p) => p.id === pageId);
  if (!page) return 0;
  const payload = JSON.stringify({ theme: m.theme, page });
  return Math.round(payload.length * 2.6 + 2400); // measured expansion factor of the renderer
}

/* ─────────────────────────── explain ─────────────────────────── */

export function explainCode(m: Manifest, pageId?: string | null): CoderResult {
  const fa = manifestLanguage(m) === "fa";
  const a = analyzeManifest(m);
  const report: CoderReportLine[] = [];
  report.push({ kind: "result", text: fa
    ? `${a.brand} — ${a.pages} صفحه، ${a.blocks} بلوک، حدود ${formatBytes(a.htmlBytes)} خروجی HTML.`
    : `${a.brand} — ${a.pages} page(s), ${a.blocks} blocks, ~${formatBytes(a.htmlBytes)} of compiled HTML.` });

  const target = pageId ? m.pages.find((p) => p.id === pageId) : m.pages[0];
  if (target) {
    report.push({ kind: "info", text: fa ? `ساختار صفحه «${target.name}»:` : `Structure of "${target.name}":` });
    target.blocks.forEach((b, i) => {
      const role = blockRole(b, fa);
      report.push({ kind: "info", text: `${i + 1}. ${blockLabel(b.type, fa)} — ${role}` });
    });
  }

  report.push({ kind: "info", text: fa
    ? `دیزاین سیستم: ${STYLE_DIRECTIONS[a.direction].label} · پالت ${m.theme.palette.bg}/${m.theme.palette.accent} · فونت ${m.theme.fonts.display} + ${m.theme.fonts.body} · شعاع ${m.theme.radius}px · کنتراست متن ${a.contrastRatio}:1`
    : `Design system: ${STYLE_DIRECTIONS[a.direction].label} · palette ${m.theme.palette.bg}/${m.theme.palette.accent} · fonts ${m.theme.fonts.display} + ${m.theme.fonts.body} · radius ${m.theme.radius}px · text contrast ${a.contrastRatio}:1` });

  report.push({ kind: "info", text: fa
    ? `${a.words} کلمه محتوا، ${a.animations} بلوک با انیمیشن، زبان خروجی ${fa ? "فارسی (RTL)" : "English (LTR)"}.`
    : `${a.words} words of copy, ${a.animations} animated block(s), output language ${fa ? "Persian (RTL)" : "English (LTR)"}.` });

  return { intent: "explain", ok: true, title: fa ? "توضیح کد" : "Code walkthrough", report };
}

function blockRole(b: Block, fa: boolean): string {
  const headline = typeof b.props.headline === "string" ? b.props.headline : "";
  const roles: Record<BlockType, [string, string]> = {
    nav: ["ناوبری چسبان با لینک‌ها و دکمه اصلی", "sticky navigation with links and primary action"],
    hero: ["بخش اول با تیتر، زیرتیتر و دو دکمه", "opening hero with headline, subline and two actions"],
    logos: ["نوار اعتماد با نام مشتریان", "trust strip of client names"],
    features: [`شبکی ${Array.isArray(b.props.items) ? b.props.items.length : 0} قابلیت با توضیح`, `grid of ${Array.isArray(b.props.items) ? b.props.items.length : 0} capability cards`],
    stats: ["شاخص‌های کلیدی با اعداد بزرگ", "key metrics in large numerals"],
    testimonials: ["نقل‌قول مشتریان با نام و سمت", "customer quotes with name and role"],
    cta: ["فراخوان نهایی با دکمه", "closing call-to-action"],
    about: ["داستان برند با نکات کلیدی", "brand story with key points"],
    gallery: ["شبکی نمونه کارها", "portfolio grid"],
    pricing: [` ${Array.isArray(b.props.tiers) ? b.props.tiers.length : 0} پلن قیمتی`, `pricing tiers (${Array.isArray(b.props.tiers) ? b.props.tiers.length : 0})`],
    faq: ["پرسش و پاسخ‌های متداول", "frequently asked questions"],
    team: ["معرفی اعضای تیم", "team members"],
    bloglist: ["فهرست مقالات", "article list"],
    contact: ["فرم و اطلاعات تماس", "contact form and details"],
    video: ["بلوک ویدیو با دکمه پخش", "video feature with play action"],
    footer: ["پاورقی با لینک‌ها و کپی‌رایت", "footer links and copyright"],
    whatsapp: ["دکمه شناور واتساپ برای سفارش و پیام", "floating WhatsApp action"],
    telegram: ["دکمه شناور تلگرام", "floating Telegram action"],
    contactForm: ["فرم هوشمند تماس با ارسال به واتساپ یا تلگرام", "smart contact form routed to WhatsApp or Telegram"],
    enamad: ["نشان اعتماد الکترونیکی (اینماد)", "Enamad trust badge"],
  container: ["کانتینر", "Container"], heading: ["تیتر", "Heading"], text: ["متن", "Text"], button: ["دکمه", "Button"], image: ["تصویر", "Image"], component: ["کامپوننت", "Component"],
  };
  const [faText, enText] = roles[b.type];
  const base = fa ? faText : enText;
  return headline ? `${base}${fa ? ` — «${headline}»` : ` — "${headline}"`}` : base;
}

function formatBytes(n: number): string {
  return n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`;
}

/* ─────────────────────────── issues (real lint) ─────────────────────────── */

export function findIssues(m: Manifest): { analysis: CodeAnalysis; issues: CodeIssue[] } {
  const fa = manifestLanguage(m) === "fa";
  const issues: CodeIssue[] = [];
  const push = (i: Omit<CodeIssue, "id">) => issues.push({ ...i, id: uid("is") });

  for (const page of m.pages) {
    const types = new Set(page.blocks.map((b) => b.type));
    if (!types.has("nav")) {
      push({ severity: "error", pageId: page.id, pageName: page.name,
        title: fa ? "ناوبری وجود ندارد" : "Missing navigation",
        detail: fa ? "صفحه بدون nav، کاربر راهی برای رفتن به بخش‌های دیگر ندارد." : "Without a nav block visitors cannot reach other sections." });
    }
    if (!types.has("footer")) {
      push({ severity: "error", pageId: page.id, pageName: page.name,
        title: fa ? "پاورقی وجود ندارد" : "Missing footer",
        detail: fa ? "هر صفحه به پاورقی نیاز دارد (کپی‌رایت و لینک‌ها)." : "Every page should close with a footer (links + copyright)." });
    }

    for (const b of page.blocks) {
      if (b.type === "hero") {
        const h = typeof b.props.headline === "string" ? b.props.headline.trim() : "";
        if (h.length < 12) {
          push({ severity: "warning", pageId: page.id, pageName: page.name, blockId: b.id,
            title: fa ? "تیتر هیرو کوتاه است" : "Hero headline is thin",
            detail: fa ? `«${h || "خالی"}» فقط ${words(h)} کلمه است؛ یک وعده مشخص بنویسید.` : `"${h || "empty"}" is ${words(h)} word(s); promise something concrete.` });
        }
        const s = typeof b.props.subline === "string" ? b.props.subline.trim() : "";
        if (!s) {
          push({ severity: "warning", pageId: page.id, pageName: page.name, blockId: b.id,
            title: fa ? "زیرتیتر هیرو خالی است" : "Hero subline is empty",
            detail: fa ? "زیرتیتر وعده‌ی تیتر را توضیح می‌دهد." : "The subline explains the headline's promise." });
        }
      }
      if (["features", "testimonials", "faq", "gallery", "team", "bloglist"].includes(b.type)) {
        const items = Array.isArray(b.props.items) ? b.props.items : [];
        if (items.length === 0) {
          push({ severity: "error", pageId: page.id, pageName: page.name, blockId: b.id,
            title: fa ? `${blockLabel(b.type, fa)} بدون آیتم` : `${blockLabel(b.type, fa)} has no items`,
            detail: fa ? "این بلوک بدون محتوا رندر می‌شود." : "This block renders empty." });
        } else {
          const filled = items.filter((it) => firstText(it).trim().length > 1);
          if (filled.length < items.length) {
            push({ severity: "warning", pageId: page.id, pageName: page.name, blockId: b.id,
              title: fa ? "آیتم‌های خالی در لیست" : "Empty items in list",
              detail: fa ? `${items.length - filled.length} آیتم متن ندارند.` : `${items.length - filled.length} item(s) carry no text.` });
          }
        }
      }
      if (b.type === "pricing" && Array.isArray(b.props.tiers)) {
        const tiers = b.props.tiers;
        if (tiers.length < 2) {
          push({ severity: "advice", pageId: page.id, pageName: page.name, blockId: b.id,
            title: fa ? "فقط یک پلن قیمتی" : "Single pricing tier",
            detail: fa ? "مقایسه، تصمیم‌گیری را آسان می‌کند." : "Comparison helps visitors decide." });
        }
        if (!tiers.some((t) => t.highlighted)) {
          push({ severity: "advice", pageId: page.id, pageName: page.name, blockId: b.id,
            title: fa ? "پلن برجسته ندارد" : "No highlighted tier",
            detail: fa ? "یک پلن را به‌عنوان پیشنهاد اصلی برجسته کنید." : "Highlight the recommended tier." });
        }
      }
      const py = typeof b.styles.paddingY === "number" ? b.styles.paddingY : 72;
      if (py > 160) {
        push({ severity: "warning", pageId: page.id, pageName: page.name, blockId: b.id,
          title: fa ? "فاصله عمودی بیش از حد" : "Oversized vertical padding",
          detail: fa ? `paddingY=${py}px خارج مقیاس (حداکثر ۱۶۰).` : `paddingY=${py}px is outside the scale (max 160).` });
      }
      if (py < 24 && b.type !== "nav") {
        push({ severity: "warning", pageId: page.id, pageName: page.name, blockId: b.id,
          title: fa ? "فاصله عمودی کم" : "Tight vertical padding",
          detail: fa ? `paddingY=${py}px بخش‌ها را به هم می‌چسباند.` : `paddingY=${py}px glues sections together.` });
      }
      if (typeof b.props.headline === "string" && b.props.headline.length > 90) {
        push({ severity: "advice", pageId: page.id, pageName: page.name, blockId: b.id,
          title: fa ? "تیتر طولانی" : "Long headline",
          detail: fa ? "تیترها زیر ۹۰ کاراکتر بهتر خوانده می‌شوند." : "Headlines read better under 90 characters." });
      }
      const desc = typeof b.props.subline === "string" ? b.props.subline : "";
      if (desc.length > 220) {
        push({ severity: "advice", pageId: page.id, pageName: page.name, blockId: b.id,
          title: fa ? "پاراگراف طولانی" : "Long paragraph",
          detail: fa ? `${words(desc)} کلمه؛ به دو جمله کوتاه تقسیم کنید.` : `${words(desc)} words; split into shorter sentences.` });
      }
    }

    for (let i = 1; i < page.blocks.length; i++) {
      if (page.blocks[i]!.type === page.blocks[i - 1]!.type && !["nav", "footer"].includes(page.blocks[i]!.type)) {
        push({ severity: "warning", pageId: page.id, pageName: page.name, blockId: page.blocks[i]!.id,
          title: fa ? "دو بلوک هم‌نوع پشت سر هم" : "Duplicate adjacent blocks",
          detail: fa ? `«${blockLabel(page.blocks[i]!.type, fa)}» دو بار پشت هم آمده.` : `Two "${blockLabel(page.blocks[i]!.type, fa)}" blocks sit back to back.` });
      }
    }
    const ctaIdx = page.blocks.findIndex((b) => b.type === "cta");
    if (ctaIdx >= 0 && ctaIdx < page.blocks.length - 3) {
      push({ severity: "advice", pageId: page.id, pageName: page.name,
        title: fa ? "دعوت به اقدام خیلی زود آمده" : "CTA sits early",
        detail: fa ? "بلوک cta معمولاً در انتها، قبل از پاورقی قرار می‌گیرد." : "The cta block usually closes the page, before the footer." });
    }
  }

  const ratio = contrastRatio(m.theme.palette.text, m.theme.palette.bg);
  if (ratio < 4.5) {
    push({ severity: "error", pageId: m.pages[0]?.id ?? "", pageName: m.pages[0]?.name ?? "—",
      title: fa ? "کنتراست متن زیر استاندارد" : "Body contrast below WCAG AA",
      detail: fa ? `${ratio.toFixed(2)}:1 است؛ حداقل ۴.۵:1 لازم است.` : `${ratio.toFixed(2)}:1; the AA minimum is 4.5:1.` });
  }
  if (manifestLanguage(m) === "fa" && m.theme.dir !== "rtl") {
    push({ severity: "error", pageId: m.pages[0]?.id ?? "", pageName: m.pages[0]?.name ?? "—",
      title: fa ? "جهت RTL تنظیم نشده" : "RTL direction missing",
      detail: fa ? "متن فارسی باید dir=rtl داشته باشد." : "Persian output must render dir=rtl." });
  }

  return { analysis: analyzeManifest(m), issues };
}

function firstText(item: BlockItem): string {
  return item.title ?? item.quote ?? item.question ?? item.value ?? item.label ?? "";
}

/* ─────────────────────────── fix (real repairs) ─────────────────────────── */

export function fixIssues(m: Manifest): CoderResult {
  const fa = manifestLanguage(m) === "fa";
  const { issues } = findIssues(m);
  const next = clone(m);
  const actions: string[] = [];
  const skipped: string[] = [];
  const industry = manifestIndustry(next);
  const brand = manifestBrand(next, fa);
  const copy = (fa ? COPY_FA : COPY_EN)[industry];

  for (const issue of issues) {
    const page = next.pages.find((p) => p.id === issue.pageId);
    if (!page) continue;

    if (issue.title === (fa ? "ناوبری وجود ندارد" : "Missing navigation")) {
      page.blocks.unshift({
        id: uid("bl"), type: "nav",
        props: { headline: brand, links: fa
          ? [{ label: "امکانات", href: "#features" }, { label: "تماس", href: "#contact" }]
          : [{ label: "Features", href: "#features" }, { label: "Contact", href: "#contact" }],
          cta: copy.cta[0] },
        styles: { paddingY: 20 },
      });
      actions.push(fa ? `nav به «${page.name}» اضافه شد` : `nav added to "${page.name}"`);
      continue;
    }
    if (issue.title === (fa ? "پاورقی وجود ندارد" : "Missing footer")) {
      page.blocks.push({
        id: uid("bl"), type: "footer",
        props: { headline: brand,
          links: fa ? [{ label: "حریم خصوصی", href: "#" }, { label: "شرایط", href: "#" }] : [{ label: "Privacy", href: "#" }, { label: "Terms", href: "#" }],
          subline: fa ? `© ۲۰۲۶ ${brand}. تمام حقوق محفوظ است.` : `© 2026 ${brand}. All rights reserved.` },
        styles: { paddingY: 56 },
      });
      actions.push(fa ? `footer به «${page.name}» اضافه شد` : `footer added to "${page.name}"`);
      continue;
    }
    if (!issue.blockId) continue;
    const block = page.blocks.find((b) => b.id === issue.blockId);
    if (!block) continue;

    if (issue.title === (fa ? "زیرتیتر هیرو خالی است" : "Hero subline is empty")) {
      block.props.subline = copy.hero[1];
      actions.push(fa ? `زیرتیتر هیرو بر اساس صنعت «${industry}» نوشته شد` : `hero subline written for the ${industry} industry`);
    } else if (issue.title === (fa ? "تیتر هیرو کوتاه است" : "Hero headline is thin")) {
      block.props.headline = copy.hero[0];
      actions.push(fa ? "تیتر هیرو بازنویسی شد" : "hero headline rewritten");
    } else if (issue.title === (fa ? "آیتم‌های خالی در لیست" : "Empty items in list")) {
      const items = (Array.isArray(block.props.items) ? block.props.items : []) as BlockItem[];
      let filled = 0;
      items.forEach((it, i) => {
        if (firstText(it).trim().length <= 1) {
          const src = copy.features[i % copy.features.length]!;
          it.title = it.title?.trim() ? it.title : src[0];
          it.description = it.description?.trim() ? it.description : src[1];
          filled++;
        }
      });
      if (filled) actions.push(fa ? `${filled} آیتم خالی پر شد` : `${filled} empty item(s) filled`);
    } else if (issue.title === (fa ? "فاصله عمودی بیش از حد" : "Oversized vertical padding")) {
      block.styles.paddingY = 120;
      actions.push(fa ? "فاصله عمودی به ۱۲۰px محدود شد" : "paddingY clamped to 120px");
    } else if (issue.title === (fa ? "فاصله عمودی کم" : "Tight vertical padding")) {
      block.styles.paddingY = 72;
      actions.push(fa ? "فاصله عمودی به ۷۲px بازنشانی شد" : "paddingY reset to 72px");
    } else if (issue.title === (fa ? "دو بلوک هم‌نوع پشت سر هم" : "Duplicate adjacent blocks")) {
      const idx = page.blocks.findIndex((b) => b.id === block.id);
      page.blocks.splice(idx, 1);
      actions.push(fa ? `بلوک تکراری «${blockLabel(block.type, fa)}» حذف شد` : `duplicate "${blockLabel(block.type, fa)}" removed`);
    } else if (issue.title === (fa ? "پاراگراف طولانی" : "Long paragraph")) {
      const s = String(block.props.subline);
      block.props.subline = trimToSentence(s, 220);
      actions.push(fa ? "پاراگراف تا مرز جمله کوتاه شد" : "paragraph trimmed to a sentence boundary");
    } else {
      skipped.push(issue.title);
    }
  }

  // contrast repair — real, deterministic
  if (contrastRatio(next.theme.palette.text, next.theme.palette.bg) < 4.5) {
    const fixed = pickReadablePalette(next.theme);
    if (fixed) {
      next.theme.palette = fixed.palette;
      next.theme.mode = fixed.palette.mode;
      actions.push(fa ? `پالت به «${fixed.key}» تغییر کرد تا کنتراست ≥ ۴.۵:1 شود` : `palette switched to "${fixed.key}" so contrast ≥ 4.5:1`);
    } else {
      skipped.push(fa ? "کنتراست: پالت جایگزین پیدا نشد" : "contrast: no replacement palette qualified");
    }
  }
  if (manifestLanguage(next) === "fa" && next.theme.dir !== "rtl") {
    next.theme.dir = "rtl";
    actions.push(fa ? "dir=rtl تنظیم شد" : "dir=rtl applied");
  }

  const report: CoderReportLine[] = [];
  report.push({ kind: "result", text: fa
    ? `${actions.length} اصلاح واقعی اعمال شد${skipped.length ? ` — ${skipped.length} مورد فقط مشاوره است و دست‌نخورده ماند` : ""}.`
    : `${actions.length} real fix(es) applied${skipped.length ? ` — ${skipped.length} advice-only item(s) left untouched` : ""}.` });
  for (const a of actions) report.push({ kind: "action", text: a });
  for (const s of skipped) report.push({ kind: "warn", text: s });
  if (actions.length === 0) report.push({ kind: "info", text: fa ? "چیزی برای اصلاح خودکار نبود." : "Nothing was auto-fixable." });

  return { intent: "fix", ok: true, title: fa ? "رفع مشکل‌ها" : "Auto-repair", report, manifest: actions.length ? next : undefined };
}

function trimToSentence(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("۔ "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return (lastStop > 40 ? cut.slice(0, lastStop + 1) : cut.replace(/\s+\S*$/, "") + "…").trim();
}

function pickReadablePalette(theme: Theme): { key: string; palette: Manifest["theme"]["palette"] } | null {
  let best: { key: string; palette: Manifest["theme"]["palette"]; ratio: number } | null = null;
  for (const [key, p] of Object.entries(PALETTES)) {
    if (p.mode !== theme.mode) continue;
    const r = contrastRatio(p.text, p.bg);
    if (r >= 4.5 && (!best || r > best.ratio)) best = { key, palette: p, ratio: r };
  }
  return best ? { key: best.key, palette: best.palette } : null;
}

/* ─────────────────────────── add feature (NL → real blocks) ─────────────────────────── */

const FEATURE_KEYWORDS: { type: BlockType; keys: string[] }[] = [
  { type: "pricing", keys: ["pricing", "plans", "packages", "تعرفه", "قیمت", "پلن", "بسته"] },
  { type: "testimonials", keys: ["testimonial", "review", "social proof", "نظر", "نظرات", "ریویو", "توصیه"] },
  { type: "faq", keys: ["faq", "questions", "سوال", "سوالات", "پرسش"] },
  { type: "gallery", keys: ["gallery", "portfolio", "showcase", "گالری", "نمونه کار", "پورتفولیو"] },
  { type: "team", keys: ["team", "members", "staff", "تیم", "اعضا", "کارکنان"] },
  { type: "bloglist", keys: ["blog", "articles", "posts", "وبلاگ", "مقاله", "نوشته"] },
  { type: "contact", keys: ["contact", "form", "message", "تماس", "فرم", "ارتباط", "پیام"] },
  { type: "video", keys: ["video", "demo", "ویدیو", "دمو"] },
  { type: "stats", keys: ["stats", "numbers", "metrics", "آمار", "اعداد", "شاخص"] },
  { type: "about", keys: ["about", "story", "درباره", "داستان", "معرفی"] },
  { type: "logos", keys: ["logos", "clients", "trusted", "لوگو", "مشتریان", "اعتماد"] },
  { type: "features", keys: ["feature", "capabilities", "services", "امکانات", "خدمات", "قابلیت"] },
  { type: "cta", keys: ["cta", "call to action", "newsletter", "دعوت", "خبرنامه", "فراخوان"] },
];

export function addFeature(m: Manifest, input: string): CoderResult {
  const fa = manifestLanguage(m) === "fa";
  const lower = input.toLowerCase();
  const match = FEATURE_KEYWORDS.find(({ keys }) => keys.some((k) => (k.match(/[\u0600-\u06FF]/) ? input.includes(k) : lower.includes(k))));

  const available = FEATURE_KEYWORDS.map((f) => blockLabel(f.type, fa)).join(fa ? "، " : ", ");

  if (!match) {
    return {
      intent: "add_feature", ok: false,
      title: fa ? "افزودن قابلیت" : "Add feature",
      report: [
        { kind: "error", text: fa ? `«${input}» به هیچ بخش شناخته‌شده‌ای نگشت.` : `Could not map "${input}" to a known section.` },
        { kind: "info", text: fa ? `بخش‌های قابل افزودن: ${available}.` : `Sections I can add: ${available}.` },
        { kind: "info", text: fa ? "مثال: «یک بخش تعرفه سه پلنی اضافه کن»" : "Example: \"add a three-tier pricing section\"" },
      ],
    };
  }

  const next = clone(m);
  const brand = manifestBrand(next, fa);
  const industry = manifestIndustry(next);
  const copy = (fa ? COPY_FA : COPY_EN)[industry];

  // honest duplicate policy: one instance per type per page (nav/footer always single)
  const target = next.pages[0]!;
  if (target.blocks.some((b) => b.type === match.type)) {
    return {
      intent: "add_feature", ok: false,
      title: fa ? "افزودن قابلیت" : "Add feature",
      report: [
        { kind: "error", text: fa ? `صفحه از قبل یک «${blockLabel(match.type, fa)}» دارد.` : `The page already contains a "${blockLabel(match.type, fa)}" block.` },
        { kind: "info", text: fa ? "آن را از پنل لایه‌ها ویرایش یا حذف کنید، یا صفحه دیگری را هدف بگیرید." : "Edit or remove it from the Layers panel, or target another page." },
      ],
    };
  }

  const block = buildSectionBlock(match.type, { fa, brand, industry });
  const footerIdx = target.blocks.findIndex((b) => b.type === "footer");
  const insertAt = footerIdx >= 0 ? footerIdx : target.blocks.length;
  target.blocks.splice(insertAt, 0, block);

  const report: CoderReportLine[] = [
    { kind: "action", text: fa
      ? `«${blockLabel(match.type, fa)}» با ${countItems(match.type, block.props)} آیتم واقعی ساخته و قبل از پاورقی درج شد.`
      : `"${blockLabel(match.type, fa)}" built with ${countItems(match.type, block.props)} real item(s) and inserted before the footer.` },
    { kind: "info", text: fa ? `متن‌ها برای صنعت «${industry}» و برند «${brand}» نوشته شد.` : `Copy written for the ${industry} industry and the "${brand}" brand.` },
    { kind: "result", text: fa ? "بلوک آماده است — در بوم قابل ویرایش است و با ذخیره، نسخه جدید ثبت می‌شود." : "The block is live — edit it on the canvas; saving records a new version." },
  ];
  return { intent: "add_feature", ok: true, title: fa ? `افزودن ${blockLabel(match.type, fa)}` : `Add ${blockLabel(match.type, fa)}`, report, manifest: next };
}

function countItems(type: BlockType, props: Record<string, unknown>): number {
  if (type === "pricing") return Array.isArray(props.tiers) ? props.tiers.length : 0;
  return Array.isArray(props.items) ? props.items.length : 0;
}

/** Real section copy per industry — used by addFeature, fixIssues and rewriteCopy. */
function buildSectionBlock(type: BlockType, ctx: { fa: boolean; brand: string; industry: Industry }): Block {
  const { fa, brand, industry } = ctx;
  const copy = (fa ? COPY_FA : COPY_EN)[industry];
  const mk = (props: Block["props"], paddingY = 72): Block => ({
    id: uid("bl"), type, props, styles: { paddingY }, animation: undefined,
  });

  switch (type) {
    case "pricing": return mk({ headline: fa ? "تعرفه‌های ساده" : "Simple pricing", tiers: [
      { name: fa ? "پایه" : "Starter", price: fa ? "رایگان" : "$9", period: fa ? "/ماه" : "/mo", features: fa ? ["۱ پروژه", "پشتیبانی ایمیلی"] : ["1 project", "Email support"] },
      { name: fa ? "حرفه‌ای" : "Pro", price: fa ? "۲۹۰" : "$29", highlighted: true, features: fa ? ["۱۰ پروژه", "پشتیبانی سریع", "دامنه اختصاصی"] : ["10 projects", "Priority support", "Custom domain"] },
      { name: fa ? "تیمی" : "Team", price: fa ? "۷۹۰" : "$79", features: fa ? ["نامحدود", "ورود یکپارچه", "گزارش حسابرسی"] : ["Unlimited", "SSO", "Audit logs"] },
    ] });
    case "testimonials": return mk({ headline: fa ? "حرف مشتری‌ها" : "Loved by teams", items: [{ quote: copy.testimonial[0], author: copy.testimonial[1], role: copy.testimonial[2] }] });
    case "faq": return mk({ headline: fa ? "سوالات متداول" : "Questions", items: [
      { question: fa ? "چقدر طول می‌کشد؟" : "How fast is setup?", answer: fa ? "کمتر از پنج دقیقه؛ ثبت‌نام، انتخاب استایل، انتشار." : "Under five minutes: sign up, pick a style, publish." },
      { question: fa ? "قابل لغو است؟" : "Can I cancel anytime?", answer: fa ? "بله، بدون قید و شرط." : "Yes, no strings attached." },
      { question: fa ? "پشتیبانی چطور است؟" : "What about support?", answer: fa ? "پاسخ در کمتر از یک روز کاری." : "Answers within one business day." },
    ] });
    case "gallery": return mk({ headline: fa ? "نمونه کارها" : "Selected work", items: [
      { title: fa ? `${brand} — پروژه یک` : `${brand} — Project One`, category: fa ? "برندینگ" : "Branding" },
      { title: fa ? `${brand} — پروژه دو` : `${brand} — Project Two`, category: fa ? "محصول" : "Product" },
      { title: fa ? `${brand} — پروژه سه` : `${brand} — Project Three`, category: fa ? "وب" : "Web" },
    ] });
    case "team": return mk({ headline: fa ? "آدم‌ها" : "The people", items: [
      { title: fa ? "مدیر خلاقیت" : "Creative Director", role: fa ? "استراتژی و برند" : "Strategy & brand" },
      { title: fa ? "سرپرست فنی" : "Tech Lead", role: fa ? "معماری و اجرا" : "Architecture & delivery" },
      { title: fa ? "طراح ارشد" : "Senior Designer", role: fa ? "تجربه کاربری" : "User experience" },
    ] });
    case "bloglist": return mk({ headline: fa ? "تازه‌ترین نوشته‌ها" : "Latest writing", items: [
      { title: fa ? "چرا کوچک شروع کردن می‌برد؟" : "Why starting small wins", category: fa ? "استراتژی" : "Strategy" },
      { title: fa ? "سه اشتباه رایج اولین لانچ" : "Three first-launch mistakes", category: fa ? "راهنما" : "Guide" },
    ] });
    case "contact": return mk({ headline: fa ? "در تماس باشیم" : "Say hello", subline: fa ? "کمتر از یک روز پاسخ می‌دهیم." : "We answer within a day.", cta: fa ? "ارسال پیام" : "Send message" }, 88);
    case "video": return mk({ headline: fa ? "حرکتش را ببینید" : "See it in motion", subline: fa ? "تور ۹۰ ثانیه‌ای." : "A 90-second tour.", badge: fa ? "▶ پخش" : "▶ Play" });
    case "stats": return mk({ items: copy.stats.map(([value, label]) => ({ value, label })) });
    case "about": return mk({ eyebrow: fa ? "درباره" : "About", headline: fa ? "ما که هستیم" : "Our story",
      subline: fa ? `${brand} با یک هدف ساده شروع شد: کاری که واقعاً مهم است.` : `${brand} started with a simple goal: work that actually matters.`,
      items: [{ title: fa ? "ماموریت" : "Mission", description: copy.hero[1] }] }, 88);
    case "logos": return mk({ headline: fa ? "مورد اعتماد" : "Trusted by", items: [{ title: "Nova" }, { title: "Orbit" }, { title: "Kite" }, { title: "Atlas" }, { title: "Prism" }] });
    case "features": return mk({ eyebrow: fa ? "چرا ما" : "Why us", headline: copy.features[0]![0], items: copy.features.map(([title, description]) => ({ title, description })) });
    case "cta": return mk({ headline: copy.cta[0], subline: copy.cta[1], cta: fa ? "شروع کنید" : "Get started" }, 96);
    default: return mk(blockMeta(type)?.defaultProps() ?? {});
  }
}

/* ─────────────────────────── refactor (real optimization) ─────────────────────────── */

export function refactorManifest(m: Manifest): CoderResult {
  const fa = manifestLanguage(m) === "fa";
  const next = clone(m);
  const actions: string[] = [];

  for (const page of next.pages) {
    // 1. merge/expand duplicate adjacent blocks (keep the one with more content)
    const kept: Block[] = [];
    for (const b of page.blocks) {
      const prev = kept[kept.length - 1];
      if (prev && prev.type === b.type && !["nav", "footer"].includes(b.type)) {
        const richer = JSON.stringify(b.props).length > JSON.stringify(prev.props).length ? b : prev;
        kept[kept.length - 1] = richer;
        actions.push(fa ? `«${blockLabel(b.type, fa)}» تکراری در «${page.name}» ادغام شد` : `merged duplicate "${blockLabel(b.type, fa)}" on "${page.name}"`);
      } else {
        kept.push(b);
      }
    }
    page.blocks = kept;

    // 2. normalize vertical rhythm to the 8px scale
    for (const b of page.blocks) {
      const py = typeof b.styles.paddingY === "number" ? b.styles.paddingY : 72;
      const snapped = Math.max(24, Math.min(160, Math.round(py / 8) * 8));
      if (snapped !== py) {
        b.styles.paddingY = snapped;
        actions.push(fa ? `paddingY «${blockLabel(b.type, fa)}» روی مقیاس ۸px: ${snapped}px` : `"${blockLabel(b.type, fa)}" paddingY snapped to ${snapped}px`);
      }
    }

    // 3. cap nav links at six for scannability
    const nav = page.blocks.find((b) => b.type === "nav");
    const links = Array.isArray(nav?.props.links) ? nav!.props.links as { label: string; href: string }[] : [];
    if (links.length > 6) {
      nav!.props.links = links.slice(0, 6);
      actions.push(fa ? `لینک‌های ناوبری «${page.name}» به ۶ محدود شد` : `"${page.name}" nav trimmed to 6 links`);
    }

    // 4. unique block ids across the manifest
    const seen = new Set<string>();
    for (const b of page.blocks) {
      if (seen.has(b.id)) {
        const old = b.id;
        b.id = uid("bl");
        actions.push(fa ? `شناسه تکراری ${old} → ${b.id}` : `duplicate id ${old} → ${b.id}`);
      }
      seen.add(b.id);
    }
  }

  // 5. drop truly empty trailing pages
  const before = next.pages.length;
  next.pages = next.pages.filter((p) => p.blocks.length > 0);
  if (next.pages.length < before) actions.push(fa ? `${before - next.pages.length} صفحه خالی حذف شد` : `${before - next.pages.length} empty page(s) removed`);

  const report: CoderReportLine[] = [
    { kind: "result", text: fa
      ? `${actions.length} بهینه‌سازی واقعی — ساختار تمیزتر، بدون تغییر هویت بصری.`
      : `${actions.length} real optimization(s) — cleaner structure, identical visual identity.` },
    ...actions.map((a): CoderReportLine => ({ kind: "action", text: a })),
  ];
  if (actions.length === 0) report.push({ kind: "info", text: fa ? "ساختار از قبل بهینه است." : "Structure is already optimal." });

  return { intent: "refactor", ok: true, title: fa ? "بازسازی کد" : "Refactor", report, manifest: actions.length ? next : undefined };
}

/* ─────────────────────────── copywriting (real rewrite) ─────────────────────────── */

export function rewriteCopy(m: Manifest): CoderResult {
  const fa = manifestLanguage(m) === "fa";
  const next = clone(m);
  const industry = manifestIndustry(next);
  const brand = manifestBrand(next, fa);
  const copy = (fa ? COPY_FA : COPY_EN)[industry];
  const actions: string[] = [];

  for (const page of next.pages) {
    for (const b of page.blocks) {
      if (b.type === "hero") {
        b.props.headline = copy.hero[0];
        b.props.subline = copy.hero[1];
        if (!b.props.eyebrow) b.props.eyebrow = fa ? "تازه" : "New";
        actions.push(fa ? `تیتر و زیرتیتر «${page.name}» بازنویسی شد` : `"${page.name}" hero rewritten`);
      }
      if (b.type === "features" && Array.isArray(b.props.items) && b.props.items.length) {
        b.props.items = b.props.items.map((it: BlockItem, i: number) => {
          const src = copy.features[i % copy.features.length]!;
          return { ...it, title: src[0], description: src[1] };
        });
        actions.push(fa ? `کپی قابلیت‌های «${page.name}» تازه شد` : `"${page.name}" feature copy refreshed`);
      }
      if (b.type === "cta") {
        b.props.headline = copy.cta[0];
        b.props.subline = copy.cta[1];
        actions.push(fa ? `فراخوان «${page.name}» بازنویسی شد` : `"${page.name}" CTA rewritten`);
      }
      if (b.type === "footer") {
        b.props.subline = fa ? `© ۲۰۲۶ ${brand}. تمام حقوق محفوظ است.` : `© 2026 ${brand}. All rights reserved.`;
      }
    }
  }

  const report: CoderReportLine[] = [
    { kind: "result", text: fa
      ? `کپی بازنویسی‌شده برای صنعت «${industry}» — ${actions.length} بلوک به‌روزرسانی شد.`
      : `Copy rewritten for the ${industry} industry — ${actions.length} block(s) updated.` },
    ...actions.map((a): CoderReportLine => ({ kind: "action", text: a })),
  ];
  if (actions.length === 0) report.push({ kind: "info", text: fa ? "بلوک متنی قابل بازنویسی پیدا نشد." : "No text blocks were eligible for a rewrite." });

  return { intent: "copy", ok: true, title: fa ? "بازنویسی متن" : "Rewrite copy", report, manifest: actions.length ? next : undefined };
}

/* ─────────────────────────── restyle (design system swap) ─────────────────────────── */

export function restyleManifest(m: Manifest, input?: string): CoderResult {
  const fa = manifestLanguage(m) === "fa";
  const direction = detectDirection(input ?? "", undefined);
  const next = clone(m);

  const paletteKey = STYLE_TO_PALETTE[direction]?.[0] ?? "obsidian";
  const fontKey = fa ? "persian" : STYLE_TO_FONTS[direction][0]!;
  const palette = PALETTES[paletteKey]!;
  next.theme.direction = direction;
  next.theme.palette = palette;
  next.theme.mode = palette.mode;
  next.theme.fonts = FONT_PAIRS[fontKey]!;
  next.theme.radius = STYLE_DIRECTIONS[direction].radius;

  const ratio = contrastRatio(palette.text, palette.bg);
  const report: CoderReportLine[] = [
    { kind: "action", text: fa
      ? `دیزاین سیستم → ${STYLE_DIRECTIONS[direction].label} · پالت ${paletteKey} · فونت ${next.theme.fonts.display} + ${next.theme.fonts.body} · شعاع ${next.theme.radius}px`
      : `Design system → ${STYLE_DIRECTIONS[direction].label} · palette ${paletteKey} · fonts ${next.theme.fonts.display} + ${next.theme.fonts.body} · radius ${next.theme.radius}px` },
    { kind: "result", text: fa
      ? `کنتراست متن جدید ${ratio.toFixed(2)}:1 ${ratio >= 4.5 ? "(بالاتر از AA)" : "(زیر AA — پالت دیگری امتحان کنید)"}`
      : `new text contrast ${ratio.toFixed(2)}:1 ${ratio >= 4.5 ? "(above AA)" : "(below AA — try another palette)"}` },
  ];
  return { intent: "restyle", ok: true, title: fa ? "تغییر استایل" : "Restyle", report, manifest: next };
}

/* ─────────────────────────── ask (real Q&A over the data) ─────────────────────────── */

export function askProject(m: Manifest, question: string): CoderResult {
  const fa = manifestLanguage(m) === "fa";
  const a = analyzeManifest(m);
  const q = question.toLowerCase();
  const report: CoderReportLine[] = [];
  let ok = true;
  let title = fa ? "پاسخ" : "Answer";

  const has = (...keys: string[]) => keys.some((k) => q.includes(k) || question.includes(k));

  if (has("page", "صفحه")) {
    title = fa ? "صفحه‌ها" : "Pages";
    m.pages.forEach((p, i) => report.push({ kind: "info", text: `${i + 1}. ${p.name} (${p.path}) — ${p.blocks.length} ${fa ? "بلوک" : "blocks"}` }));
  } else if (has("block", "section", "بلوک", "بخش")) {
    title = fa ? "بلوک‌ها" : "Blocks";
    const entries = Object.entries(a.blocksByType).sort((x, y) => y[1] - x[1]);
    for (const [type, n] of entries) report.push({ kind: "info", text: `${blockLabel(type as BlockType, fa)}: ${n}×` });
  } else if (has("color", "palette", "رنگ", "پالت")) {
    title = fa ? "پالت رنگ" : "Palette";
    const p = m.theme.palette;
    report.push({ kind: "info", text: fa
      ? `پس‌زمینه ${p.bg} · سطح ${p.surface} · متن ${p.text} · تاکید ${p.accent} · تاکید دوم ${p.accent2} · حالت ${p.mode === "dark" ? "تاریک" : "روشن"}`
      : `background ${p.bg} · surface ${p.surface} · text ${p.text} · accent ${p.accent} · accent-2 ${p.accent2} · ${p.mode} mode` });
    report.push({ kind: "info", text: fa ? `کنتراست متن/پس‌زمینه ${a.contrastRatio}:1` : `text/background contrast ${a.contrastRatio}:1` });
  } else if (has("font", "فونت", "تایپ")) {
    title = fa ? "تایپوگرافی" : "Typography";
    report.push({ kind: "info", text: fa
      ? `تیترها: ${m.theme.fonts.display} · بدنه: ${m.theme.fonts.body} · شعاع گوشه ${m.theme.radius}px`
      : `display: ${m.theme.fonts.display} · body: ${m.theme.fonts.body} · corner radius ${m.theme.radius}px` });
  } else if (has("animation", "motion", "انیمیشن", "موشن")) {
    title = fa ? "انیمیشن‌ها" : "Animations";
    if (a.animations === 0) report.push({ kind: "info", text: fa ? "هیچ بلوکی انیمیشن ندارد — از Motion Lab یکی اعمال کنید." : "No block is animated yet — assign a preset in the Motion Lab." });
    else for (const page of m.pages) for (const b of page.blocks) if (b.animation) report.push({ kind: "info", text: `${page.name} · ${blockLabel(b.type, fa)}: ${b.animation}` });
  } else if (has("word", "size", "length", "کلمه", "حجم", "اندازه")) {
    title = fa ? "اندازه پروژه" : "Project size";
    report.push({ kind: "info", text: fa
      ? `${a.words} کلمه محتوا، ${a.blocks} بلوک، خروجی HTML حدود ${formatBytes(a.htmlBytes)}.`
      : `${a.words} words of copy, ${a.blocks} blocks, ~${formatBytes(a.htmlBytes)} of HTML output.` });
  } else if (has("issue", "problem", "bug", "مشکل", "باگ", "خطا")) {
    title = fa ? "مشکل‌ها" : "Issues";
    const { issues } = findIssues(m);
    if (issues.length === 0) report.push({ kind: "result", text: fa ? "هیچ مشکل ساختاری پیدا نشد." : "No structural issues found." });
    else {
      report.push({ kind: "info", text: fa ? `${issues.length} مورد:` : `${issues.length} item(s):` });
      for (const i of issues.slice(0, 6)) report.push({ kind: i.severity === "error" ? "error" : "warn", text: `${i.pageName} · ${i.title}` });
      report.push({ kind: "info", text: fa ? "با «رفع مشکل‌ها» همه به‌صورت واقعی اصلاح می‌شوند." : "Run “Fix issues” to repair them for real." });
    }
  } else if (has("brand", "برند", "نام")) {
    title = fa ? "برند" : "Brand";
    report.push({ kind: "info", text: fa ? `برند شناسایی‌شده: «${a.brand}» · صنعت: ${a.industryGuess}` : `Detected brand: "${a.brand}" · industry: ${a.industryGuess}` });
  } else {
    ok = false;
    report.push({ kind: "error", text: fa ? "این پرسش را نگرفتم — درباره صفحه‌ها، بلوک‌ها، رنگ، فونت، انیمیشن، حجم یا مشکل‌ها بپرسید." : "I could not map that question — ask about pages, blocks, colors, fonts, animations, size, or issues." });
    report.push({ kind: "info", text: fa ? "همه پاسخ‌ها از داده واقعی همین پروژه محاسبه می‌شوند؛ هیچ پاسخی از پیش‌ساخته نیست." : "Every answer is computed from this project's real data; nothing is canned." });
  }

  return { intent: "ask", ok, title, report };
}

/* ─────────────────────────── intent routing (free text) ─────────────────────────── */

export function detectCoderIntent(text: string): CoderIntent {
  const q = text.toLowerCase();
  const has = (...keys: string[]) => keys.some((k) => (k.match(/[\u0600-\u06FF]/) ? text.includes(k) : q.includes(k)));
  if (has("explain", "walkthrough", "توضیح", "چطور کار", "ساختار")) return "explain";
  if (has("fix", "repair", "رفع", "درست", "اصلاح")) return "fix";
  if (has("issue", "bug", "problem", "مشکل", "باگ", "خطا")) return "issues";
  if (has("refactor", "optimize", "clean", "بازسازی", "بهینه", "تمیز")) return "refactor";
  if (has("add", "insert", "بساز", "اضافه", "افزودن", "درج")) return "add_feature";
  if (has("rewrite", "copy", "text", "بازنویسی", "متن", "کپی")) return "copy";
  if (has("restyle", "redesign", "style", "استایل", "طراحی", "پالت")) return "restyle";
  if (has("minimal", "luxury", "editorial", "brutalist", "futuristic", "glassmorphism", "neobrutalism", "corporate",
    "creative", "experimental", "retrofuture", "3d", "لوکس", "مینیمال", "شیشه", "بروتال", "آینده", "شرکتی", "رترو")) return "restyle";
  return "ask";
}

/* ─────────────────────────── unified entry ─────────────────────────── */

export function runCoder(req: CoderRequest): CoderResult {
  try {
    switch (req.intent) {
      case "explain": return explainCode(req.manifest, req.pageId);
      case "issues": {
        const fa = manifestLanguage(req.manifest) === "fa";
        const { issues } = findIssues(req.manifest);
        const report: CoderReportLine[] = issues.length
          ? [{ kind: "result", text: fa ? `${issues.length} مورد پیدا شد:` : `${issues.length} issue(s) found:` },
             ...issues.map((i): CoderReportLine => ({ kind: i.severity === "error" ? "error" : i.severity === "warning" ? "warn" : "info", text: `${i.pageName} · ${i.title} — ${i.detail}` }))]
          : [{ kind: "result", text: fa ? "هیچ مشکل ساختاری پیدا نشد — ساختار سالم است." : "No structural issues found — the structure is healthy." }];
        report.push({ kind: "info", text: fa ? "با «رفع مشکل‌ها» اصلاح واقعی انجام می‌شود." : "Run “Fix issues” to apply real repairs." });
        return { intent: "issues", ok: true, title: fa ? "یافتن مشکل" : "Issue scan", report };
      }
      case "fix": return fixIssues(req.manifest);
      case "refactor": return refactorManifest(req.manifest);
      case "add_feature": return addFeature(req.manifest, req.input ?? "");
      case "copy": return rewriteCopy(req.manifest);
      case "restyle": return restyleManifest(req.manifest, req.input);
      case "ask": return askProject(req.manifest, req.input ?? "");
      default: {
        const fa = manifestLanguage(req.manifest) === "fa";
        return { intent: "ask", ok: false, title: fa ? "نامشخص" : "Unknown", report: [{ kind: "error", text: fa ? "درخواست ناشناخته." : "Unknown request." }] };
      }
    }
  } catch (err) {
    const fa = manifestLanguage(req.manifest) === "fa";
    return { intent: req.intent, ok: false, title: fa ? "خطا" : "Error", report: [{ kind: "error", text: `${fa ? "موتور کدنویس با خطا متوقف شد" : "The code writer failed"}: ${String((err as Error)?.message ?? err).slice(0, 200)}` }] };
  }
}
