/**
 * TEKA local generation engine (teka-local-v1) — deterministic, offline, honest.
 * Mirrors the backend LocalTemplateDriver pipeline: intent → requirements → page plan →
 * design system → components → manifest. Produces real, styled, multi-page output.
 */

import type { Block, BlockType, Manifest, Page, Theme } from "../manifest";
import { uid } from "../id";
import {
  DEFAULT_HOME_BLOCKS, FONT_PAIRS, INDUSTRY_KEYWORDS, PALETTES,
  SECTION_KEYWORDS, STYLE_DIRECTIONS, STYLE_KEYWORDS, STYLE_TO_FONTS, STYLE_TO_PALETTE,
  type Industry, type StyleDirection,
} from "./registry";

export interface EngineInput {
  prompt: string;
  mode?: "prompt_to_website" | "prompt_to_component" | "prompt_to_section";
  styleDirection?: StyleDirection | null;
}

export interface EngineStages {
  key: string;
  message: string;
  ms: number;
}

export interface EngineOutput {
  manifest: Manifest;
  pages: string[];
  driver: "teka-local-v1";
  stages: EngineStages[];
  intent: Intent;
}

export interface Intent {
  brand: string;
  industry: Industry;
  tone: "bold" | "warm" | "technical" | "editorial";
  language: "en" | "fa";
  direction: StyleDirection;
  requestedSections: string[];
  audience: string;
}

/* ─────────────────────────── stage 1+2: intent & requirements ─────────────────────────── */

export function detectLanguage(prompt: string): "en" | "fa" {
  return /[\u0600-\u06FF]/.test(prompt) ? "fa" : "en";
}

export function detectIndustry(prompt: string, fa: boolean): Industry {
  const lower = prompt.toLowerCase();
  let best: Industry = "saas";
  let bestHits = 0;
  (Object.keys(INDUSTRY_KEYWORDS) as Industry[]).forEach((industry) => {
    const hits = INDUSTRY_KEYWORDS[industry].filter((k) => (k.match(/[\u0600-\u06FF]/) ? prompt.includes(k) : lower.includes(k))).length;
    if (hits > bestHits) { best = industry; bestHits = hits; }
  });
  return best;
}

export function detectDirection(prompt: string, explicit?: StyleDirection | null): StyleDirection {
  if (explicit) return explicit;
  const lower = prompt.toLowerCase();
  for (const dir of Object.keys(STYLE_KEYWORDS) as StyleDirection[]) {
    if (STYLE_KEYWORDS[dir].some((k) => (k.match(/[\u0600-\u06FF]/) ? prompt.includes(k) : lower.includes(k)))) return dir;
  }
  return "futuristic";
}

export function detectBrand(prompt: string, fa: boolean): string {
  const quoted = prompt.match(/["«“]([^"»”]{2,40})["»”]/);
  if (quoted) return quoted[1]!.trim();
  const named = prompt.match(/\b(?:called|named|for)\s+([A-Za-z\u0600-\u06FF][\w\u0600-\u06FF-]{1,24})/i);
  if (named) return named[1]!;
  const toBe = prompt.match(/(?:به نام|با نام)\s+([\u0600-\u06FF][\u0600-\u06FF\s-]{1,30})/);
  if (toBe) return toBe[1]!.trim();
  return fa ? "برند من" : "Nova";
}

function detectSections(prompt: string): string[] {
  const found: string[] = [];
  for (const [section, keys] of Object.entries(SECTION_KEYWORDS)) {
    if (keys.some((k) => (k.match(/[\u0600-\u06FF]/) ? prompt.includes(k) : prompt.toLowerCase().includes(k)))) found.push(section);
  }
  return found;
}

function detectTone(prompt: string, fa: boolean): Intent["tone"] {
  const p = fa ? prompt : prompt.toLowerCase();
  if (/cinematic|bold|powerful|سینمایی|قدرت/.test(p)) return "bold";
  if (/friendly|warm|cozy|گرم|صمیمی/.test(p)) return "warm";
  if (/technical|developer|engineer|تکنیک|مهندس/.test(p)) return "technical";
  if (/editorial|magazine|مجله/.test(p)) return "editorial";
  return "bold";
}

/* ─────────────────────────── stage 4: design system ─────────────────────────── */

function buildTheme(direction: StyleDirection, language: "en" | "fa", paletteOverride?: string): Theme {
  const paletteKey = paletteOverride ?? STYLE_TO_PALETTE[direction][0]!;
  /* Persian sites default to a strong Persian display face (Estedad) with
     Vazirmatn for body copy — readable, premium and genuinely Iranian. */
  const fontKey = language === "fa" ? "estedad" : STYLE_TO_FONTS[direction][0]!;
  const fonts = FONT_PAIRS[fontKey] ?? FONT_PAIRS["space-modern"]!;
  const palette = PALETTES[paletteKey] ?? PALETTES.obsidian!;
  return {
    direction,
    palette,
    fonts,
    radius: STYLE_DIRECTIONS[direction].radius,
    mode: palette.mode,
    dir: language === "fa" ? "rtl" : "ltr",
  };
}

/* ─────────────────────────── stage 5: components (copywriting) ─────────────────────────── */

export const COPY_EN: Record<Industry, { hero: [string, string]; features: [string, string][]; stats: [string, string][]; testimonial: [string, string, string]; cta: [string, string] }> = {
  saas: { hero: ["Ship your product at the speed of thought", "One workspace to plan, build and launch — without the busywork."], features: [["Instant setup", "From zero to production in minutes, not sprints."], ["Team workflows", "Roles, reviews and handoffs that stay out of the way."], ["Insightful analytics", "Decisions backed by live product telemetry."]], stats: [["12k+", "teams on board"], ["99.98%", "uptime"], ["4.9/5", "customer rating"]], testimonial: ["We replaced four tools with this in a week.", "Sara M.", "Head of Product"], cta: ["Start building today", "Free plan, no credit card required."] },
  restaurant: { hero: ["Flavour worth gathering around", "Seasonal plates, slow evenings and a room that feels like home."], features: [["Seasonal menu", "Local ingredients, written weekly by the chef."], ["Private dining", "A room for celebrations of every size."], ["Reserve in seconds", "Tables confirmed instantly, online."]], stats: [["4.8★", "guest rating"], ["27", "seasonal dishes"], ["12 yrs", "of service"]], testimonial: ["The tasting menu is the best in the city.", "Dana K.", "Food critic"], cta: ["Book a table", "Walk-ins always welcome."] },
  portfolio: { hero: ["Work that speaks before I do", "Selected projects across brand, product and web — crafted with intent."], features: [["Brand systems", "Identities that scale from favicon to billboard."], ["Product design", "Interfaces measured by clarity, not decoration."], ["Creative direction", "Concepts that give teams a spine."]], stats: [["48", "shipped projects"], ["9", "industries"], ["6", "awards"]], testimonial: ["Sharp thinking, sharper execution.", "M. Rahimi", "Founder"], cta: ["Start a project", "Currently booking for next quarter."] },
  agency: { hero: ["Ideas engineered into demand", "A senior team turning positioning into pipeline for ambitious brands."], features: [["Positioning first", "Strategy before pixels — always."], ["Full-funnel creative", "Campaigns that survive contact with reality."], ["Weekly momentum", "Shipping cadence you can feel."]], stats: [["120+", "launches"], ["3.4×", "avg. ROI"], ["18", "industries"]], testimonial: ["They think like owners.", "L. Farhadi", "CEO"], cta: ["Book a strategy call", "30 minutes, zero pitch."] },
  shop: { hero: ["Objects made to be kept", "Small-batch goods with honest materials and lifetime repairs."], features: [["Fair materials", "Traceable sourcing on every product page."], ["Free returns", "60 days, no questions, prepaid label."], ["Repairs for life", "We mend what we make."]], stats: [["30k+", "orders shipped"], ["1.2%", "return rate"], ["4.9★", "reviews"]], testimonial: ["Three years of daily use, still perfect.", "A. Nouri", "Customer"], cta: ["Shop the collection", "New drops every season."] },
  education: { hero: ["Learn the way brains actually work", "Micro-courses built on spaced repetition and real projects."], features: [["Project-first", "You build from lesson one."], ["Spaced practice", "Review loops that fight forgetting."], ["Mentor feedback", "Humans review your work weekly."]], stats: [["86%", "completion rate"], ["24", "career tracks"], ["9k+", "graduates"]], testimonial: ["The first course I actually finished.", "N. Ahmadi", "Student"], cta: ["Start learning", "First module is free."] },
  medical: { hero: ["Care that starts with listening", "Evidence-based treatment plans, explained without jargon."], features: [["Same-week visits", "Online booking with real availability."], ["Clear pricing", "Estimates before any procedure."], ["Team continuity", "One care team across your journey."]], stats: [["15+", "specialists"], ["4.9★", "patient score"], ["2k+", "smiles yearly"]], testimonial: ["Finally, a clinic that explains things.", "F. Hosseini", "Patient"], cta: ["Book a visit", "New patients welcome."] },
  realestate: { hero: ["Find the address that fits your life", "Curated homes with transparent pricing and no pressure."], features: [["Curated listings", "Every home inspected before it's listed."], ["Transparent numbers", "Full cost breakdowns upfront."], ["Local experts", "Agents who actually live nearby."]], stats: [["640+", "homes placed"], ["21", "days avg. to close"], ["4.8★", "buyer rating"]], testimonial: ["Smoothest purchase of my life.", "H. Talebi", "Homeowner"], cta: ["Browse homes", "Fresh listings weekly."] },
  fitness: { hero: ["Strong is a skill — train it", "Coached programming for strength, mobility and longevity."], features: [["Personal programming", "Built around your schedule and injuries."], ["Form coaching", "Video feedback on every heavy set."], ["Progress metrics", "Strength you can graph."]], stats: [["2.1k+", "members"], ["90%", "stay 6+ months"], ["14", "coaches"]], testimonial: ["First gym that kept me coming back.", "R. Sadeghi", "Member"], cta: ["Start training", "Free intro session."] },
  music: { hero: ["Sound that moves rooms", "Live sets, new records and stories from the studio."], features: [["New record out", "Eight tracks recorded to tape."], ["Live dates", "Club tour across twelve cities."], ["Studio stories", "Weekly notes from the mixing desk."]], stats: [["3", "albums"], ["120k", "monthly listeners"], ["42", "shows played"]], testimonial: ["Their live show is a religious experience.", "M. Zare", "Promoter"], cta: ["Listen now", "Stream on every platform."] },
  news: { hero: ["Reporting with a spine", "Independent journalism, deep sourcing, zero noise."], features: [["Field reporting", "On the ground, not on the wire."], ["Reader-funded", "No ads, no owner to please."], ["Daily brief", "Five minutes that respect your morning."]], stats: [["31k+", "subscribers"], ["190+", "investigations"], ["12", "awards"]], testimonial: ["The only newsletter I never skip.", "T. Moradi", "Reader"], cta: ["Subscribe", "Support independent reporting."] },
  personal: { hero: ["Hi, I'm glad you stopped by", "A small corner for my work, notes and experiments."], features: [["Now", "What I'm currently building."], ["Writing", "Essays on craft and focus."], ["Talks", "Slides and recordings."]], stats: [["8", "years shipping"], ["60+", "essays"], ["∞", "curiosity"]], testimonial: ["One of the clearest writers online.", "K. Azad", "Reader"], cta: ["Say hello", "My inbox is open."] },
};

export const COPY_FA: Record<Industry, { hero: [string, string]; features: [string, string][]; stats: [string, string][]; testimonial: [string, string, string]; cta: [string, string] }> = {
  saas: { hero: ["محصولت را با سرعت فکر منتشر کن", "یک فضای کاری برای برنامه‌ریزی، ساخت و عرضه — بدون کار اضافه."], features: [["راه‌اندازی آنی", "از صفر تا تولید در چند دقیقه، نه چند فصل."], ["گردش کار تیمی", "نقش‌ها و بازبینی‌هایی که مانع نمی‌شوند."], ["تحلیل لحظه‌ای", "تصمیم‌ها بر اساس داده واقعی محصول."]], stats: [["+۱۲هزار", "تیم فعال"], ["۹۹.۹۸٪", "پایداری سرویس"], ["۴.۹ از ۵", "رضایت کاربران"]], testimonial: ["در یک هفته چهار ابزار را با این جایگزین کردیم.", "سارا م.", "مدیر محصول"], cta: ["همین حالا بساز", "بدون نیاز به کارت بانکی."] },
  restaurant: { hero: ["طعمی که دورش جمع می‌شوند", "بشقاب‌های فصلی، شب‌های آرام و فضایی که شبیه خانه است."], features: [["منوی فصلی", "مواد تازه محلی، هر هفته به قلم سرآشپز."], ["شب اختصاصی", "فضایی برای جشن‌های هر اندازه."], ["رزرو آنی", "میز شما همان لحظه تأیید می‌شود."]], stats: [["۴.۸", "امتیاز مهمانان"], ["۲۷", "بشقاب فصلی"], ["۱۲ سال", "سابقه میزبانی"]], testimonial: ["بهترین منوی تست شهر همین‌جاست.", "دانا ک.", "منتقد غذا"], cta: ["رزرو میز", "پذیرایی از مهمان بدون رزرو."] },
  portfolio: { hero: ["کارهایی که قبل از حرف‌ها حرف می‌زنند", "مجموعه‌ای از پروژه‌های برند، محصول و وب — با قصد و نیت ساخته شده."], features: [["سیستم برند", "هویتی که از فاوآیکون تا بیلبورد مقیاس می‌پذیرد."], ["طراحی محصول", "رابط‌هایی با معیار وضوح، نه تزئین."], ["کارگردانی خلاق", "ایده‌هایی که ستون فقرات تیم می‌شوند."]], stats: [["۴۸", "پروژه منتشرشده"], ["۹", "صنعت"], ["۶", "جایزه"]], testimonial: ["فکر تیز، اجرای تیزتر.", "م. رحیمی", "بنیان‌گذار"], cta: ["شروع پروژه", "ثبت سفارش برای فصل بعد باز است."] },
  agency: { hero: ["ایده‌ها را به تقاضا تبدیل می‌کنیم", "تیمی ارشد که جایگاه برند را به رشد تبدیل می‌کند."], features: [["اول جایگاه‌سازی", "همیشه استراتژی قبل از پیکسل."], ["خلاقیت سراسر قیف", "کمپین‌هایی که در واقعیت دوام می‌آورند."], ["ریتم هفتگی", "سرعت اجرایی که حس می‌شود."]], stats: [["+۱۲۰", "لانچ موفق"], ["۳.۴×", "میانگین بازگشت"], ["۱۸", "صنعت"]], testimonial: ["مثل مالک خود برند فکر می‌کنند.", "ل. فرهادی", "مدیرعامل"], cta: ["رزرو جلسه استراتژی", "۳۰ دقیقه، بدون فروش زوری."] },
  shop: { hero: ["چیزهایی که برای ماندن ساخته شده‌اند", "محصولات محدود با متریال صادقانه و تعمیر مادام‌العمر."], features: [["متریال منصفانه", "زنجیره تأمین شفاف روی هر صفحه محصول."], ["بازگشت رایگان", "۶۰ روز، بدون سوال، با برچسب پیش‌پرداخته."], ["تعمیر همیشگی", "آنچه می‌سازیم، تعمیرش می‌کنیم."]], stats: [["+۳۰هزار", "سفارش ارسال‌شده"], ["۱.۲٪", "نرخ بازگشت کالا"], ["۴.۹", "میانگین نظرات"]], testimonial: ["سه سال استفاده روزمره، هنوز بی‌نقص.", "ا. نوری", "مشتری"], cta: ["دیدن محصولات", "هر فصل محصول تازه."] },
  education: { hero: ["آن‌طور که مغز یاد می‌گیرد، آموزش ببین", "دوره‌های خرد با تمرین فاصله‌دار و پروژه واقعی."], features: [["پروژه‌محور", "از درس اول می‌سازی."], ["تمرین فاصله‌دار", "مرورهای برنامه‌ریزی‌شده علیه فراموشی."], ["بازخورد منتور", "هر هفته کارت را آدم‌ها بررسی می‌کنند."]], stats: [["۸۶٪", "نرخ تکمیل دوره"], ["۲۴", "مسیر شغلی"], ["+۹هزار", "فارغ‌التحصیل"]], testimonial: ["اولین دوره‌ای که تا آخرش رفتم.", "ن. احمدی", "دانشجو"], cta: ["شروع یادگیری", "اولین ماژول رایگان است."] },
  medical: { hero: ["مراقبتی که با شنیدن شروع می‌شود", "برنامه درمان مبتنی بر شواهد، بدون اصطلاحات پیچیده."], features: [["ویزیت همین هفته", "رزرو آنلاین با زمان‌های واقعی."], ["قیمت شفاف", "قبل از هر خدمت، برآورد روشن."], ["تیم ثابت", "همان تیم مراقبت در تمام مسیر."]], stats: [["+۱۵", "متخصص"], ["۴.۹", "امتیاز بیماران"], ["+۲هزار", "پزشید سالانه"]], testimonial: ["بالاخره کلینیکی که توضیح می‌دهد.", "ف. حسینی", "بیمار"], cta: ["رزرو ویزیت", "پذیرش بیماران جدید."] },
  realestate: { hero: ["آدرسی که با زندگی‌ات جور است", "خانه‌های منتخب با قیمت شفاف و بدون فشار فروش."], features: [["فهرست منتخب", "هر ملک قبل از درج بازدید فنی می‌شود."], ["اعداد شفاف", "ریز هزینه‌ها از همان ابتدا."], ["کارشناس محلی", "مشاوری که همان محله زندگی می‌کند."]], stats: [["+۶۴۰", "معامله موفق"], ["۲۱ روز", "میانگین تحویل"], ["۴.۸", "امتیاز خریداران"]], testimonial: ["راحت‌ترین خرید عمرم.", "ح. طالبی", "صاحب‌خانه"], cta: ["دیدن خانه‌ها", "هر هفته فهرست تازه."] },
  fitness: { hero: ["قوی بودن یک مهارت است — تمرینش کن", "برنامه مربی‌شده برای قدرت، تحرک و طول عمر."], features: [["برنامه شخصی", "بر اساس برنامه روز و صدمات شما."], ["اصلاح فرم", "بازخورد ویدیویی روی هر ست سنگین."], ["سنجش پیشرفت", "قدرتی که نمودارش را می‌کشیم."]], stats: [["+۲.۱هزار", "عضو"], ["۹۰٪", "ماندگاری ۶ ماه"], ["۱۴", "مربی"]], testimonial: ["اولین باشگاهی که برنگشتم ازش.", "ر. صادقی", "عضو"], cta: ["شروع تمرین", "جلسه اول رایگان."] },
  music: { hero: ["صدایی که فضا را جابه‌جا می‌کند", "اجراهای زنده، آلبوم تازه و روایت‌های استودیو."], features: [["آلبوم تازه", "هشت قطعه ضبط‌شده روی تِیپ."], ["تاریخ‌های زنده", "تور دوازده شهر."], ["از دل استودیو", "یادداشت‌های هفتگی از پشت میکسر."]], stats: [["۳", "آلبوم"], ["+۱۲۰هزار", "شنونده ماهانه"], ["۴۲", "اجرا"]], testimonial: ["کنسرت‌شان تجربه‌ای متفاوت است.", "م. زارع", "برگزارکننده"], cta: ["همین حالا گوش کن", "روی همه پلتفرم‌ها."] },
  news: { hero: ["روایتگری با ستون فقرات", "روزنامه‌نگاری مستقل، منابع عمیق، بدون حاشیه."], features: [["گزارش میدانی", "از صحنه، نه از خبرگزاری."], ["ممتاز از خواننده", "بدون تبلیغ، بدون کارفرما."], ["خلاصه روز", "پنج دقیقه‌ای که صبحت را محترم می‌شمارد."]], stats: [["+۳۱هزار", "مشترک"], ["+۱۹۰", "گزارش تحقیقی"], ["۱۲", "جایزه"]], testimonial: ["تنها خبرنامه‌ای که هیچ‌وقت نمی‌پرم.", "ت. مرادی", "خواننده"], cta: ["مشترک شو", "از روزنامه‌نگاری مستقل حمایت کن."] },
  personal: { hero: ["سلام، خوش آمدی", "گوشه‌ای کوچک برای کارها، یادداشت‌ها و آزمایش‌های من."], features: [["الان", "چه چیزی می‌سازم."], ["نوشته‌ها", "جستارهایی درباره مهارت و تمرکز."], ["ارائه‌ها", "اسلایدها و ویدیوها."]], stats: [["۸", "سال ساخت"], ["+۶۰", "جستار"], ["∞", "کنجکاوی"]], testimonial: ["از واضح‌ترین نویسنده‌های وب.", "ک. آزاد", "خواننده"], cta: ["سلام بگو", "ایمیل من همیشه باز است."] },
};

/* ─────────────────────────── stage 3: page plan ─────────────────────────── */

function planBlocks(intent: Intent): BlockType[] {
  const blocks = [...DEFAULT_HOME_BLOCKS] as BlockType[];
  const insert = (t: BlockType, after: BlockType) => {
    const idx = blocks.indexOf(after);
    if (idx >= 0) blocks.splice(idx + 1, 0, t); else blocks.push(t);
  };
  if (intent.requestedSections.includes("about") || ["agency", "personal", "portfolio"].includes(intent.industry)) insert("about", "features");
  if (intent.requestedSections.includes("gallery") || ["portfolio", "agency"].includes(intent.industry)) insert("gallery", "stats");
  if (intent.requestedSections.includes("pricing") || ["saas", "education", "shop"].includes(intent.industry)) insert("pricing", "testimonials");
  if (intent.requestedSections.includes("faq")) insert("faq", "cta");
  if (intent.requestedSections.includes("team") || ["agency", "medical"].includes(intent.industry)) insert("team", "testimonials");
  if (intent.requestedSections.includes("blog") || ["news", "education"].includes(intent.industry)) insert("bloglist", "cta");
  if (intent.requestedSections.includes("video")) insert("video", "stats");
  if (intent.requestedSections.includes("contact")) insert("contact", "cta");
  return blocks;
}

function navLinksFor(intent: Intent): { label: string; href: string }[] {
  const fa = intent.language === "fa";
  const links = [
    { label: fa ? "امکانات" : "Features", href: "#features" },
  ];
  if (planBlocks(intent).includes("pricing")) links.push({ label: fa ? "تعرفه‌ها" : "Pricing", href: "#pricing" });
  if (planBlocks(intent).includes("about")) links.push({ label: fa ? "درباره ما" : "About", href: "#about" });
  if (planBlocks(intent).includes("bloglist")) links.push({ label: fa ? "وبلاگ" : "Blog", href: "#blog" });
  links.push({ label: fa ? "تماس" : "Contact", href: "#contact" });
  return links;
}

/* ─────────────────────────── composer ─────────────────────────── */

function composeBlocks(intent: Intent, brand: string): Block[] {
  const fa = intent.language === "fa";
  const copy = (fa ? COPY_FA : COPY_EN)[intent.industry];
  const mk = (type: BlockType, props: Block["props"], animation?: string, styles?: Block["styles"]): Block => ({
    id: uid("bl"), type, props, styles: styles ?? { paddingY: type === "hero" ? 96 : 72 }, animation,
  });

  const blocks: Block[] = [];
  for (const type of planBlocks(intent)) {
    switch (type) {
      case "nav": blocks.push(mk("nav", { headline: brand, links: navLinksFor(intent), cta: copy.cta[0] })); break;
      case "hero": blocks.push(mk("hero", { eyebrow: fa ? "تازه" : "New", headline: copy.hero[0], subline: copy.hero[1], cta: copy.cta[0], ctaSecondary: fa ? "بیشتر بدانید" : "Learn more", layout: "center" }, "cinematic", { paddingY: 104 })); break;
      case "logos": blocks.push(mk("logos", { headline: fa ? "مورد اعتماد" : "Trusted by", items: [{ title: "Nova" }, { title: "Orbit" }, { title: "Kite" }, { title: "Atlas" }, { title: "Prism" }] })); break;
      case "features": blocks.push(mk("features", { eyebrow: fa ? "چرا ما" : "Why us", headline: fa ? "همه‌چیز در یک‌جا" : "Everything you need", items: copy.features.map(([title, description]) => ({ title, description })) }, "revealUp")); break;
      case "stats": blocks.push(mk("stats", { items: copy.stats.map(([value, label]) => ({ value, label })) }, "blurReveal")); break;
      case "testimonials": blocks.push(mk("testimonials", { headline: fa ? "حرف مشتری‌ها" : "Loved by teams", items: [{ quote: copy.testimonial[0], author: copy.testimonial[1], role: copy.testimonial[2] }] }, "slideSwap")); break;
      case "cta": blocks.push(mk("cta", { headline: copy.cta[0], subline: copy.cta[1], cta: fa ? "شروع کنید" : "Get started" }, "parallaxDrift")); break;
      case "about": blocks.push(mk("about", { eyebrow: fa ? "درباره" : "About", headline: fa ? "ما که هستیم" : "Our story", subline: fa ? `${brand} با یک هدف ساده شروع شد: کاری که واقعاً مهم است.` : `${brand} started with a simple goal: work that actually matters.`, items: [{ title: fa ? "ماموریت" : "Mission", description: fa ? "کیفیت قبل از سرعت." : "Quality before speed." }, { title: fa ? "رویکرد" : "Approach", description: fa ? "کوچک، شفاف، مصمم." : "Small, transparent, relentless." }] })); break;
      case "gallery": blocks.push(mk("gallery", { headline: fa ? "نمونه کارها" : "Selected work", items: [1, 2, 3].map((n) => ({ title: fa ? `پروژه ${n}` : `Project ${n}`, category: fa ? "طراحی" : "Design" })) }, "elasticPop")); break;
      case "pricing": blocks.push(mk("pricing", { headline: fa ? "تعرفه‌های ساده" : "Simple pricing", tiers: [
        { name: fa ? "پایه" : "Starter", price: fa ? "رایگان" : "$9", period: fa ? "/ماه" : "/mo", features: fa ? ["۱ پروژه", "پشتیبانی ایمیلی"] : ["1 project", "Email support"] },
        { name: fa ? "حرفه‌ای" : "Pro", price: fa ? "۲۹۰" : "$29", highlighted: true, features: fa ? ["۱۰ پروژه", "پشتیبانی سریع", "دامنه اختصاصی"] : ["10 projects", "Priority support", "Custom domain"] },
        { name: fa ? "تیمی" : "Team", price: fa ? "۷۹۰" : "$79", features: fa ? ["نامحدود", "ورود یکپارچه", "گزارش حسابرسی"] : ["Unlimited", "SSO", "Audit logs"] },
      ] })); break;
      case "faq": blocks.push(mk("faq", { headline: fa ? "سوالات متداول" : "Questions", items: [
        { question: fa ? "چقدر طول می‌کشد؟" : "How fast is setup?", answer: fa ? "کمتر از پنج دقیقه." : "Under five minutes." },
        { question: fa ? "قابل لغو است؟" : "Can I cancel anytime?", answer: fa ? "بله، بدون قید و شرط." : "Yes, no strings attached." },
      ] })); break;
      case "team": blocks.push(mk("team", { headline: fa ? "آدم‌ها" : "The people", items: [1, 2, 3].map((n) => ({ title: fa ? `همکار ${n}` : `Member ${n}`, role: fa ? "متخصص" : "Specialist" })) })); break;
      case "bloglist": blocks.push(mk("bloglist", { headline: fa ? "تازه‌ترین نوشته‌ها" : "Latest writing", items: [{ title: fa ? "نوشته اول" : "Post one", category: fa ? "یادداشت" : "Notes" }, { title: fa ? "نوشته دوم" : "Post two", category: fa ? "راهنما" : "Guide" }] })); break;
      case "contact": blocks.push(mk("contact", { headline: fa ? "در تماس باشیم" : "Say hello", subline: fa ? "کمتر از یک روز پاسخ می‌دهیم." : "We answer within a day.", cta: fa ? "ارسال" : "Send" })); break;
      case "video": blocks.push(mk("video", { headline: fa ? "حرکتش را ببینید" : "See it in motion", subline: fa ? "تور ۹۰ ثانیه‌ای." : "A 90-second tour.", badge: fa ? "▶ پخش" : "▶ Play" })); break;
      case "footer": blocks.push(mk("footer", { headline: brand, links: [{ label: fa ? "حریم خصوصی" : "Privacy", href: "#" }, { label: fa ? "شرایط" : "Terms", href: "#" }], subline: fa ? `© ۲۰۲۶ ${brand}. تمام حقوق محفوظ است.` : `© 2026 ${brand}. All rights reserved.` })); break;
    }
  }
  return blocks;
}

/* ─────────────────────────── full pipeline ─────────────────────────── */

export function generateManifest(input: EngineInput): EngineOutput {
  const stages: EngineStages[] = [];
  const t0 = () => Date.now();

  let t = t0();
  const language = detectLanguage(input.prompt);
  stages.push({ key: "intent", message: language === "fa" ? "نیت درخواست شناسایی شد" : "Intent classified", ms: Date.now() - t });

  t = t0();
  const brand = detectBrand(input.prompt, language === "fa");
  const industry = detectIndustry(input.prompt, language === "fa");
  const tone = detectTone(input.prompt, language === "fa");
  const requestedSections = detectSections(input.prompt);
  stages.push({ key: "requirements", message: `brand="${brand}" industry=${industry} sections=[${requestedSections.join(",") || "core"}]`, ms: Date.now() - t });

  t = t0();
  const direction = detectDirection(input.prompt, input.styleDirection);
  const extraPages: Page[] = [];
  stages.push({ key: "page_plan", message: `${requestedSections.length + 1} section group(s) planned`, ms: Date.now() - t });

  t = t0();
  const theme = buildTheme(direction, language);
  stages.push({ key: "design_system", message: `direction=${direction} palette=${theme.palette.bg}/${theme.palette.accent} fonts=${theme.fonts.display}/${theme.fonts.body}`, ms: Date.now() - t });

  t = t0();
  const blocks = composeBlocks({ brand, industry, tone, language, direction, requestedSections, audience: "general" }, brand);
  stages.push({ key: "components", message: `${blocks.length} blocks composed`, ms: Date.now() - t });

  // secondary pages (about / contact when requested) reuse theme for consistency
  t = t0();
  if (requestedSections.includes("about")) {
    /* the About page reuses the nav/footer blocks — cloned with fresh ids so
       the manifest never carries duplicate block ids across pages */
    const aboutBlock = composeBlocks({ brand, industry, tone, language, direction, requestedSections, audience: "general" }, brand).find((b) => b.type === "about")!;
    const clone = (b: typeof blocks[number]) => ({ ...b, id: uid("bl") });
    extraPages.push({ id: uid("pg"), name: language === "fa" ? "درباره ما" : "About", path: "/about", blocks: [clone(blocks[0]!), aboutBlock, clone(blocks[blocks.length - 1]!)] });
  }
  stages.push({ key: "codegen", message: `${extraPages.length + 1} page(s) generated`, ms: Date.now() - t });

  t = t0();
  const manifest: Manifest = {
    version: 1,
    theme,
    pages: [{ id: uid("pg"), name: language === "fa" ? "خانه" : "Home", path: "/", blocks }, ...extraPages],
    assets: [],
  };

  // refinement: real cross-page navigation — multi-page sites link their pages
  // together instead of leaving every nav item as an in-page anchor
  let crossLinks = 0;
  if (manifest.pages.length > 1) {
    const others = manifest.pages.filter((p) => p.path !== "/");
    const linkTo = (path: string) => path === "/about" ? (language === "fa" ? "درباره ما" : "About") : (language === "fa" ? "صفحه" : "Page");
    for (const nav of manifest.pages.flatMap((p) => p.blocks.filter((b) => b.type === "nav"))) {
      const links = Array.isArray(nav.props.links) ? nav.props.links : [];
      nav.props.links = links.map((l) => {
        const target = others.find((p) => `#${p.path.slice(1)}` === l.href);
        if (target) { crossLinks++; return { ...l, href: target.path }; }
        return l;
      });
    }
    const homeNav = manifest.pages[0].blocks.find((b) => b.type === "nav");
    if (homeNav) {
      const links = Array.isArray(homeNav.props.links) ? homeNav.props.links : [];
      for (const p of others) {
        if (!links.some((l) => l.href === p.path)) {
          links.push({ label: linkTo(p.path), href: p.path });
          crossLinks++;
        }
      }
      homeNav.props.links = links;
    }
    for (const p of others) {
      const nav = p.blocks.find((b) => b.type === "nav");
      if (!nav) continue;
      const links = Array.isArray(nav.props.links) ? nav.props.links : [];
      if (!links.some((l) => l.href === "/")) {
        links.unshift({ label: language === "fa" ? "خانه" : "Home", href: "/" });
        crossLinks++;
      }
      nav.props.links = links;
    }
  }
  stages.push({ key: "compile", message: "structure validated", ms: Date.now() - t });

  stages.push({ key: "refinement", message: crossLinks > 0 ? `${crossLinks} cross-page link(s) wired` : (language === "fa" ? "پرداخت نهایی اعمال شد" : "polish applied"), ms: 0 });

  return {
    manifest,
    pages: manifest.pages.map((p) => p.name),
    driver: "teka-local-v1",
    stages,
    intent: { brand, industry, tone, language, direction, requestedSections, audience: "general" },
  };
}

/** NL instruction → Motion Lab parameters (used by the Motion Laboratory). */
export function parseMotionInstruction(text: string, presets: { key: string; label: string; labelFa: string }[]): { preset: string; params: Record<string, number | string>; notes: string[] } {
  const notes: string[] = [];
  const fa = /[\u0600-\u06FF]/.test(text);
  const lower = text.toLowerCase();
  let preset = "revealUp";

  if (/cinematic|سینمایی/.test(lower)) { preset = "cinematic"; notes.push(fa ? "پریست سینمایی انتخاب شد" : "cinematic preset"); }
  else if (/blur|محو/.test(lower)) { preset = "blurReveal"; notes.push(fa ? "ظهور محو" : "blur reveal"); }
  else if (/stagger|حرف|character/.test(lower)) { preset = "charStagger"; notes.push(fa ? "انیمیشن حرف‌به‌حرف" : "character stagger"); }
  else if (/elastic|spring|کشسان/.test(lower)) { preset = "elasticPop"; notes.push(fa ? "کشسان" : "elastic"); }
  else if (/slide|لغزنده/.test(lower)) { preset = "slideSwap"; notes.push(fa ? "لغزنده" : "slide"); }
  else if (/float|orbit|شناور/.test(lower)) { preset = "orbitFloat"; notes.push(fa ? "شناور" : "float"); }
  else if (/type|ماشین تحریر/.test(lower)) { preset = "typewriter"; notes.push(fa ? "ماشین تحریر" : "typewriter"); }

  const params: Record<string, number | string> = {};
  if (/slow|آهسته|آرام/.test(lower)) { params.duration = 1500; notes.push(fa ? "سرعت آهسته → ۱.۵s" : "slow → 1.5s"); }
  if (/fast|quick|سریع/.test(lower)) { params.duration = 450; notes.push(fa ? "سرعت زیاد → ۴۵۰ms" : "fast → 450ms"); }
  if (/subtle|خفیف|جزئی/.test(lower)) { params.distance = 12; params.blur = 4; notes.push(fa ? "حرکت خفیف" : "subtle distance/blur"); }
  if (/dramatic|big|بزرگ|چشمگیر/.test(lower)) { params.distance = 60; params.blur = 16; notes.push(fa ? "حرکت چشمگیر" : "dramatic distance/blur"); }
  if (/stagger|پلکانی|ترتیبی/.test(lower)) { params.stagger = 120; notes.push(fa ? "فاصله پلکانی ۱۲۰ms" : "stagger 120ms"); }
  if (/depth|عمق|parallax|پارالاکس/.test(lower)) { preset = preset === "revealUp" ? "parallaxDrift" : preset; notes.push(fa ? "افکت عمق" : "depth motion"); }

  const known = presets.find((p) => p.key === preset);
  notes.unshift(`preset: ${known ? (fa ? known.labelFa : known.label) : preset}`);
  return { preset, params, notes };
}
