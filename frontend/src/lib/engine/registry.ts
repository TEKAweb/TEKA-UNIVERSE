/**
 * Design Universe registry — TypeScript port of docs/DESIGN-UNIVERSE.json.
 * The backend LocalTemplateDriver mirrors these exact values (parity tests in CI).
 */

export type StyleDirection =
  | "minimal" | "luxury" | "editorial" | "brutalist" | "futuristic" | "glassmorphism"
  | "neobrutalism" | "corporate" | "creative" | "experimental" | "immersive3d" | "retrofuture";

export type Industry =
  | "saas" | "restaurant" | "portfolio" | "agency" | "shop" | "education"
  | "medical" | "realestate" | "fitness" | "music" | "news" | "personal";

export interface Palette {
  bg: string; surface: string; text: string; muted: string; accent: string; accent2: string; mode: "dark" | "light";
}

export const STYLE_DIRECTIONS: Record<StyleDirection, { label: string; radius: number; border: string; shadow: string; density: string }> = {
  minimal: { label: "Minimal", radius: 12, border: "hairline", shadow: "none", density: "airy" },
  luxury: { label: "Luxury", radius: 2, border: "hairline", shadow: "soft", density: "airy" },
  editorial: { label: "Editorial", radius: 0, border: "hairline", shadow: "none", density: "reading" },
  brutalist: { label: "Brutalist", radius: 0, border: "thick", shadow: "hard", density: "dense" },
  futuristic: { label: "Futuristic", radius: 16, border: "glow", shadow: "glow", density: "balanced" },
  glassmorphism: { label: "Glassmorphism", radius: 20, border: "hairline", shadow: "soft", density: "balanced" },
  neobrutalism: { label: "Neo-brutalism", radius: 8, border: "thick", shadow: "offset", density: "dense" },
  corporate: { label: "Corporate", radius: 10, border: "hairline", shadow: "soft", density: "balanced" },
  creative: { label: "Creative", radius: 18, border: "hairline", shadow: "soft", density: "balanced" },
  experimental: { label: "Experimental", radius: 4, border: "glow", shadow: "glow", density: "dense" },
  immersive3d: { label: "3D Immersive", radius: 16, border: "glow", shadow: "glow", density: "airy" },
  retrofuture: { label: "Retro Future", radius: 6, border: "thick", shadow: "offset", density: "balanced" },
};

export const PALETTES: Record<string, Palette> = {
  obsidian: { bg: "#08090F", surface: "#101321", text: "#F5F5FA", muted: "#A7A2BC", accent: "#8657FF", accent2: "#4B9DFF", mode: "dark" },
  midnight: { bg: "#0B0E1A", surface: "#141A2E", text: "#EDF0FA", muted: "#8E97B5", accent: "#4B9DFF", accent2: "#8657FF", mode: "dark" },
  ivory: { bg: "#FAF7F2", surface: "#FFFFFF", text: "#1A1721", muted: "#6E687F", accent: "#2E2A5C", accent2: "#C96F4A", mode: "light" },
  porcelain: { bg: "#F5F6F8", surface: "#FFFFFF", text: "#101321", muted: "#5C6273", accent: "#1E66F5", accent2: "#0BA47A", mode: "light" },
  noir: { bg: "#0C0C0C", surface: "#161616", text: "#F2EFE6", muted: "#9B968A", accent: "#D8B36A", accent2: "#7A5C2E", mode: "dark" },
  crimson: { bg: "#120A0E", surface: "#1D1016", text: "#FAF0F2", muted: "#B58E9A", accent: "#E5486B", accent2: "#FF8A5C", mode: "dark" },
  verdant: { bg: "#07120D", surface: "#0F1F18", text: "#EEF7F0", muted: "#8FB3A0", accent: "#2ECC8F", accent2: "#A0E565", mode: "dark" },
  sandstone: { bg: "#F4EFE6", surface: "#FFFFFF", text: "#2B2118", muted: "#7A6B5C", accent: "#B4653A", accent2: "#3E5C48", mode: "light" },
  graphite: { bg: "#111214", surface: "#1B1D21", text: "#E8EAEE", muted: "#9AA0AC", accent: "#F5C518", accent2: "#5C7CFA", mode: "dark" },
  candy: { bg: "#FFF4F8", surface: "#FFFFFF", text: "#22101C", muted: "#8A6276", accent: "#F0428C", accent2: "#8657FF", mode: "light" },
};

export const FONT_PAIRS: Record<string, { display: string; body: string }> = {
  "space-modern": { display: "Space Grotesk", body: "Inter" },
  editorial: { display: "Playfair Display", body: "Source Sans 3" },
  "mono-tech": { display: "JetBrains Mono", body: "Inter" },
  "classic-lux": { display: "Cormorant Garamond", body: "Jost" },
  "bold-brutal": { display: "Archivo Black", body: "Space Grotesk" },
  humanist: { display: "Sora", body: "Inter" },
  persian: { display: "Vazirmatn", body: "Vazirmatn" },
  /* v4 · Persian display pairings (free fonts, loaded with font-display:swap) */
  estedad: { display: "Estedad", body: "Vazirmatn" },
  shabnam: { display: "Shabnam", body: "Shabnam" },
  vazir: { display: "Vazirmatn", body: "Vazirmatn" },
};

/** Families that ship as self-hosted @font-face rules instead of Google Fonts. */
export const SELF_HOSTED_FONTS = new Set(["Estedad", "Shabnam", "Vazirmatn"]);

/** Every family a user can pick for a generated site, with a live sample. */
export const FONT_CHOICES: { key: string; label: string; display: string; body: string; persian: boolean }[] = [
  { key: "estedad", label: "استعداد + وزیرمتن", display: "Estedad", body: "Vazirmatn", persian: true },
  { key: "vazir", label: "وزیرمتن", display: "Vazirmatn", body: "Vazirmatn", persian: true },
  { key: "shabnam", label: "شبنم", display: "Shabnam", body: "Shabnam", persian: true },
  { key: "space-modern", label: "Space Grotesk", display: "Space Grotesk", body: "Inter", persian: false },
  { key: "editorial", label: "Playfair Display", display: "Playfair Display", body: "Source Sans 3", persian: false },
  { key: "mono-tech", label: "JetBrains Mono", display: "JetBrains Mono", body: "Inter", persian: false },
  { key: "classic-lux", label: "Cormorant", display: "Cormorant Garamond", body: "Jost", persian: false },
  { key: "bold-brutal", label: "Archivo Black", display: "Archivo Black", body: "Space Grotesk", persian: false },
  { key: "humanist", label: "Sora", display: "Sora", body: "Inter", persian: false },
];

export const STYLE_TO_PALETTE: Record<StyleDirection, string[]> = {
  minimal: ["porcelain", "ivory"], luxury: ["noir", "ivory"], editorial: ["ivory", "porcelain"],
  brutalist: ["graphite", "porcelain"], futuristic: ["obsidian", "midnight"], glassmorphism: ["midnight", "obsidian"],
  neobrutalism: ["candy", "sandstone"], corporate: ["porcelain", "midnight"], creative: ["candy", "obsidian"],
  experimental: ["graphite", "crimson"], immersive3d: ["obsidian", "verdant"], retrofuture: ["crimson", "graphite"],
};

export const STYLE_TO_FONTS: Record<StyleDirection, string[]> = {
  minimal: ["space-modern", "humanist"], luxury: ["classic-lux", "editorial"], editorial: ["editorial"],
  brutalist: ["bold-brutal"], futuristic: ["space-modern", "mono-tech"], glassmorphism: ["space-modern"],
  neobrutalism: ["bold-brutal"], corporate: ["humanist", "space-modern"], creative: ["space-modern", "bold-brutal"],
  experimental: ["mono-tech"], immersive3d: ["space-modern"], retrofuture: ["mono-tech", "bold-brutal"],
};

export const DEFAULT_HOME_BLOCKS = ["nav", "hero", "logos", "features", "stats", "testimonials", "cta", "footer"] as const;
export const OPTIONAL_BLOCKS = ["about", "gallery", "pricing", "faq", "team", "bloglist", "contact", "video"] as const;

/** Keyword lexicon — EN + FA, used by the local engine intent stage. */
export const INDUSTRY_KEYWORDS: Record<Industry, string[]> = {
  saas: ["saas", "software", "startup", "app", "platform", "product", "نرم افزار", "استارتاپ", "اپلیکیشن", "پلتفرم", "سرویس آنلاین"],
  restaurant: ["restaurant", "cafe", "coffee", "food", "menu", "bakery", "رستوران", "کافه", "غذا", "منو", "نانوایی"],
  portfolio: ["portfolio", "designer", "resume", "cv", "photographer", "نمونه کار", "رزومه", "عکاس", "طراح"],
  agency: ["agency", "marketing", "studio", "branding", "digital", "آژانس", "مارکتینگ", "برندینگ", "دیجیتال", "استودیو"],
  shop: ["shop", "store", "ecommerce", "products", "خرید", "فروشگاه", "محصول", "آنلاین شاپ"],
  education: ["education", "course", "school", "academy", "learning", "آموزش", "دوره", "مدرسه", "آکادمی", "یادگیری"],
  medical: ["medical", "clinic", "doctor", "health", "dental", "پزشک", "کلینیک", "درمان", "سلامت", "دندان"],
  realestate: ["real estate", "property", "homes", "املاک", "ملک", "مستغلات", "خانه"],
  fitness: ["fitness", "gym", "yoga", "training", "باشگاه", "تناسب", "یوگا", "تمرین"],
  music: ["music", "band", "artist", "album", "concert", "موزیک", "موسیقی", "خواننده", "کنسرت", "آلبوم"],
  news: ["news", "magazine", "journal", "blog", "press", "اخبار", "مجله", "روزنامه", "رسانه"],
  personal: ["personal", "individual", "freelance", "شخصی", "فریلنسر", "درباره من"],
};

export const STYLE_KEYWORDS: Record<StyleDirection, string[]> = {
  minimal: ["minimal", "clean", "simple", "مینیمال", "ساده", "تمیز"],
  luxury: ["luxury", "elegant", "premium", "high-end", "لوکس", "شیک", "لاکچری"],
  editorial: ["editorial", "magazine", "مجله ای", "ادیتوریال"],
  brutalist: ["brutalist", "raw", "بروتال", "بروتالیست"],
  futuristic: ["futuristic", "future", "cinematic", "tech", "neon", "آینده", "سینمایی", "فوتوریستیک", "تکنولوژی"],
  glassmorphism: ["glass", "glassmorphism", "شیشه ای", "گلس"],
  neobrutalism: ["neo-brutalism", "neobrutalism", "نئو بروتال"],
  corporate: ["corporate", "business", "professional", "شرکتی", "تجاری", "حرفه ای"],
  creative: ["creative", "playful", "colorful", "خلاق", "هنری", "رنگارنگ"],
  experimental: ["experimental", "weird", "avant-garde", "تجربی"],
  immersive3d: ["3d", "immersive", "spatial", "سه بعدی", "فضایی", "غوطه ور"],
  retrofuture: ["retro", "synthwave", "80s", "رترو", "سینت ویو"],
};

export const SECTION_KEYWORDS: Record<string, string[]> = {
  pricing: ["pricing", "plans", "تعرفه", "قیمت", "پلن"],
  faq: ["faq", "questions", "سوالات متداول", "پرسش"],
  gallery: ["gallery", "portfolio section", "گالری", "نمونه کار"],
  about: ["about", "درباره"],
  blog: ["blog", "articles", "وبلاگ", "مقاله"],
  contact: ["contact", "تماس", "ارتباط"],
  team: ["team", "تیم", "اعضا"],
  testimonials: ["testimonials", "reviews", "نظرات", "توصیه"],
  video: ["video", "ویدیو"],
};
