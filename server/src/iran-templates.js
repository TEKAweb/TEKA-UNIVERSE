/**
 * TEKA UNIVERSE — signature Iranian business templates.
 *
 * Seven conversion-focused starting points written for the Iranian market in
 * natural Persian (not translated copy). Every template is a real Manifest:
 * RTL, Persian typography, mobile-first, and at least one conversion element
 * (WhatsApp, phone, reservation or a smart contact form).
 *
 * They are hand-authored on purpose: the local engine writes good generic
 * copy, but a restaurant in Tehran needs menu rhythm, working hours and a
 * reservation CTA — not a SaaS feature grid. Each manifest is validated by the
 * same rules as generated output before it is listed.
 */

import { newId } from "./util.js";

/* ── tiny builder: unique ids per manifest, sane defaults ─────────────── */

function makeBuilder() {
  let n = 0;
  const b = (type, props, styles = {}, animation) => ({
    id: `bl_${type}_${++n}_${newId(5)}`,
    type,
    props,
    styles: { paddingY: type === "hero" ? 96 : 72, ...styles },
    ...(animation ? { animation } : {}),
  });
  return b;
}

const page = (name, path, blocks) => ({ id: `pg_${newId(6)}`, name, path, blocks });

const theme = (palette, fonts, radius) => ({
  direction: "editorial",
  palette,
  fonts,
  radius,
  mode: palette.mode,
  dir: "rtl",
});

/* Persian font pairs — Estedad for headlines, Vazirmatn for body (both free). */
const FA_FONTS = { display: "Estedad", body: "Vazirmatn" };
const FA_FONTS_SOFT = { display: "Vazirmatn", body: "Vazirmatn" };

/* ── shared bits ──────────────────────────────────────────────────────── */

const TRUST_ITEMS = [
  { title: "پرداخت مطمئن", description: "درگاه رسمی و رسید آنی برای هر سفارش." },
  { title: "پشتیبانی واقعی", description: "پاسخ انسانی در ساعات کاری، نه ربات." },
  { title: "ضمانت شفاف", description: "شرایط بازگشت و ضمانت، بدون خط ریز." },
];

function whatsappBlock(b, phone, message, position = "bottom-right") {
  return b("whatsapp", {
    phone,
    message,
    position,
    color: "#25D366",
    cta: "سفارش در واتساپ",
  }, { paddingY: 0 });
}

function telegramBlock(b, username, message) {
  return b("telegram", {
    username,
    message,
    position: "bottom-left",
    color: "#0088CC",
    cta: "پیام در تلگرام",
  }, { paddingY: 0 });
}

function enamadBlock(b) {
  return b("enamad", {
    headline: "نماد اعتماد الکترونیکی",
    imageUrl: "https://trustseal.enamad.ir/image/star.png",
    subline: "پیشنهاد می‌شود این نشان در پاورقی و کنار اطلاعات تماس قرار بگیرد.",
  }, { paddingY: 0 });
}

function footerBlock(b, brand, phone, instagram, workingHours) {
  return b("footer", {
    headline: brand,
    links: [
      { label: "اینستاگرام", href: instagram ? `https://instagram.com/${instagram}` : "#" },
      { label: "واتساپ", href: `https://wa.me/${phone}` },
      { label: "تماس", href: `tel:${phone}` },
    ],
    subline: workingHours,
  }, { paddingY: 48 });
}

/* ══════════════════════════════════════════════════════════════════════════
   1 · رستوران و کافه لوکس
   ══════════════════════════════════════════════════════════════════════════ */

function restaurant() {
  const b = makeBuilder();
  const phone = "989121112233";
  const home = page("خانه", "/", [
    b("nav", {
      headline: "سفره شب",
      links: [
        { label: "منو", href: "#menu" },
        { label: "فضای رستوران", href: "#space" },
        { label: "رزرو میز", href: "#reserve" },
      ],
      cta: "رزرو میز",
    }, { paddingY: 20 }),
    b("hero", {
      eyebrow: "رستوران ایرانی · از ۱۳۸۴",
      headline: "شامی که آدم را پای میز نگه می‌دارد",
      subline: "بشقاب‌های فصلی با مواد تازه بازار، در حیاری آجری با نور شمع. جای شما همیشه آماده است.",
      cta: "رزرو میز",
      ctaSecondary: "دیدن منو",
      layout: "center",
    }, { paddingY: 104 }, "cinematic"),
    b("logos", {
      headline: "مهمانان ما",
      items: [{ title: "هفته‌نامه خانواده" }, { title: "رادیو تهران" }, { title: "فستиваль غذای تهران" }, { title: "مجله سفر" }],
    }, { paddingY: 40 }),
    b("features", {
      eyebrow: "چرا سفره شب",
      headline: "سه دلیل که برمی‌گردید",
      items: [
        { title: "مواد تازه بازار", description: "هر روز صبح از بازار شمشیری خرید می‌کنیم؛ منوی فصل، همان روز نوشته می‌شود." },
        { title: "آشپزخانه باز", description: "از پشت پیشخوان می‌توانید تاب‌خوردن قابلمه‌ها را ببینید — همه‌چیز جلوی چشم شماست." },
        { title: "حیار آجری", description: "یک حیاط قدیمی با چهار میز، مناسب شام دونفره و دورهمی‌های کوچک." },
      ],
    }, { paddingY: 88 }, "revealUp"),
    b("gallery", {
      headline: "از آشپزخانه",
      items: [
        { title: "قورمه سبز فصلی", category: "بشقاب اصلی" },
        { title: "کباب برگ با زعفران", category: "کبابی" },
        { title: "شیرینی زعفروانی", category: "دسر" },
        { title: "چای و نبات", category: "پس از غذا" },
      ],
    }, { paddingY: 72 }, "elasticPop"),
    b("pricing", {
      eyebrow: "منوی مختصر",
      headline: "منوی امشب",
      tiers: [
        { name: "شام دونفره", price: "۹۸۰", period: "هزار تومان", features: ["دو بشقاب اصلی", "سالس فصل", "نوشیدنی"], cta: "رزرو این میز" },
        { name: "دورهمی چهار نفره", price: "۱٬۹۸۰", period: "هزار تومان", highlighted: true, features: ["چهار بشقاب اصلی", "پیش‌غذا", "دسر خانگی"], cta: "رزرو این میز" },
        { name: "بوفه نهار", price: "۴۲۰", period: "هزار تومان", features: ["نهار آزاد", "چای و نبات"], cta: "رزرو این میز" },
      ],
    }, { paddingY: 88 }),
    b("testimonials", {
      headline: "حرف مهمان‌ها",
      items: [
        { quote: "قورمه‌سبزش را که خوردید، هر هفته بهانه می‌آورید.", author: "مریم افشار", role: "مهمان همیشگی" },
        { quote: "برای دورهمی شرکتی رفتیم؛ هم‌کارها هنوز از دسر حرف می‌زنند.", author: "امیر رضایی", role: "مدیر فروش" },
      ],
    }, { paddingY: 80 }),
    b("contactForm", {
      headline: "رزرو میز",
      subline: "تاریخ، ساعت و تعداد مهمان را بنویسید؛ تا یک ساعت بعد با شما تماس می‌گیریم.",
      channel: "whatsapp",
      phone,
      submitLabel: "درخواست رزرو",
      successMessage: "درخواست شما ثبت شد؛ برای تأیید نهایی تماس می‌گیریم.",
      namePlaceholder: "نام و نام خانوادگی",
      phonePlaceholder: "شماره تماس",
      messagePlaceholder: "مثلاً جمعه ساعت ۲۰:۳۰ برای ۴ نفر",
    }, { paddingY: 88 }),
    b("cta", {
      headline: "هنوز جا داریم",
      subline: "ساعت کاری: همه‌روزه ۱۲ تا ۲۳ · جمعه‌ها ۱۲ تا ۲۴",
      cta: "تماس فوری",
    }, { paddingY: 96 }, "wipe-in"),
    footerBlock(b, "سفره شب", phone, "sofreh_shab", "تهران، خیابان ولیعصر، کوچه بهار، پلاک ۸"),
    whatsappBlock(b, phone, "سلام، می‌خواهم میز رزرو کنم."),
    enamadBlock(b),
  ]);

  return {
    id: "tpl_ir_restaurant",
    name: "رستوران و کافه لوکس",
    nameEn: "Luxury Restaurant & Café",
    description: "منوی فصلی، فضای حیاط، رزرو میز و سفارش واتساپ — برای رستوران‌هایی که به تجربه مهمان اهمیت می‌دهند.",
    category: "restaurant",
    style_direction: "editorial",
    badge: "پیشنهاد ویژه ایران",
    featured_iran: true,
    industry: "restaurant",
    manifest: {
      version: 1,
      theme: theme(
        { bg: "#0E0B09", surface: "#181310", text: "#F7F0E6", muted: "#B8A894", accent: "#D9A45B", accent2: "#C2703D", mode: "dark" },
        FA_FONTS,
        18,
      ),
      pages: [home],
      assets: [],
    },
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   2 · کلینیک و مطب پزشکی
   ══════════════════════════════════════════════════════════════════════════ */

function clinic() {
  const b = makeBuilder();
  const phone = "989123334455";
  const home = page("خانه", "/", [
    b("nav", {
      headline: "کلینیک مهر",
      links: [
        { label: "خدمات", href: "#services" },
        { label: "پزشکان", href: "#doctors" },
        { label: "نوبت‌دهی", href: "#book" },
      ],
      cta: "دریافت نوبت",
    }, { paddingY: 20 }),
    b("hero", {
      eyebrow: "کلینیک تخصصی · شماره پروانه ۴۸۲۱",
      headline: "مراقبتی که با شنیدن شروع می‌شود",
      subline: "تیم متخصص داخلی، زنان و کودکان در یک ساختمان؛ نوبت‌دهی آنلاین، پرونده الکترونیک و توضیح کامل قبل از هر اقدام.",
      cta: "دریافت نوبت",
      ctaSecondary: "شناخت پزشکان",
      layout: "center",
    }, { paddingY: 100 }, "blurReveal"),
    b("stats", {
      items: [
        { value: "۱۸", label: "سال تجربه بالینی" },
        { value: "۶", label: "پزشک متخصص" },
        { value: "۹۸٪", label: "رضایت بیماران" },
      ],
    }, { paddingY: 56 }),
    b("features", {
      eyebrow: "خدمات کلینیک",
      headline: "هر چیزی که در یک جلسه لازم دارید",
      items: [
        { title: "ویزیت تخصصی", description: "داخلی، زنان و زایمان، کودکان و نوزادان — با نوبت‌دهی آنلاین." },
        { title: "آزمایش و پاراکلینیک", description: "نمونه‌گیری در محل، جواب در همان روز از طریق پیامک." },
        { title: "پرونده الکترونیک", description: "تاریخچه داروها و آزمایش‌ها، قابل نمایش به هر پزشک دیگر." },
      ],
    }, { paddingY: 88 }, "revealUp"),
    b("team", {
      eyebrow: "پزشکان",
      headline: "تیمی که به آن اعتماد می‌کنید",
      items: [
        { title: "دکتر سپیده کاویانی", role: "متخصص داخلی · ۱۴ سال سابقه" },
        { title: "دکتر آرمان صادقی", role: "متخصص کودکان و نوزادان" },
        { title: "دکتر نگار موسوی", role: "متخصص زنان و زایمان" },
      ],
    }, { paddingY: 80 }),
    b("faq", {
      eyebrow: "پیش از مراجعه",
      headline: "سوالات متداول",
      items: [
        { question: "آیا برای ویزیت باید ناشتا باشم؟", answer: "برای آزمایش خون بله، ۸ ساعت ناشتا لازم است. برای ویزیت عادی نیازی نیست." },
        { question: "بیمه‌ها را می‌پذیرید؟", answer: "بیمه‌های پایه و مکمل سراسری پذیرفته می‌شود؛ خواهشمندیم کارت بیمه و شناسنامه به همراه داشته باشید." },
        { question: "نوبت اضافه می‌دهید؟", answer: "برای بیماران اورژانسی و کودکان زیر دو سال، بدون نوبت پذیرفته می‌شوید." },
      ],
    }, { paddingY: 80 }),
    b("contactForm", {
      headline: "نوبت‌دهی آنلاین",
      subline: "نام، شماره تماس و تخصص موردنظر را بنویسید؛ همکاران ما برای هماهنگی زمان تماس می‌گیرند.",
      channel: "whatsapp",
      phone,
      submitLabel: "درخواست نوبت",
      successMessage: "درخواست شما ثبت شد؛ تا یک ساعت کاری بعد با شما تماس می‌گیریم.",
      namePlaceholder: "نام و نام خانوادگی بیمار",
      phonePlaceholder: "شماره تماس",
      messagePlaceholder: "تخصص موردنظر و زمان مناسب",
    }, { paddingY: 88 }),
    b("cta", {
      eyebrow: "اطلاعات مطب",
      headline: "پاسخگویی همه‌روزه",
      subline: "شنبه تا چهارشنبه ۹ تا ۱۹ · پنجشنبه ۹ تا ۱۳ · آدرس: تهران، خیابان شریعتی، نبش کوچه نسترن، پلاک ۱۲",
      cta: "تماس با مطب",
    }, { paddingY: 88 }),
    footerBlock(b, "کلینیک مهر", phone, "meh_clinic", "پروانه راه‌اندازی: ۴۸۲۱ · مسئول پزشک: دکتر سپیده کاویانی"),
    whatsappBlock(b, phone, "سلام، برای نوبت تماس می‌گیرم."),
    telegramBlock(b, "meh_clinic", "سلام، سوال دارم."),
    enamadBlock(b),
  ]);

  return {
    id: "tpl_ir_clinic",
    name: "کلینیک و مطب پزشکی",
    nameEn: "Medical Clinic",
    description: "معرفی پزشک، خدمات، بیمه و نوبت‌دهی آنلاین — با ظاهری آرام و قابل اعتماد.",
    category: "website",
    style_direction: "minimal",
    badge: "پیشنهاد ویژه ایران",
    featured_iran: true,
    industry: "medical",
    manifest: {
      version: 1,
      theme: theme(
        { bg: "#F7FAFB", surface: "#FFFFFF", text: "#0F2430", muted: "#5B7480", accent: "#0E7C86", accent2: "#2E8BC0", mode: "light" },
        FA_FONTS_SOFT,
        14,
      ),
      pages: [home],
      assets: [],
    },
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   3 · سالن زیبایی و آرایشگاه
   ══════════════════════════════════════════════════════════════════════════ */

function beauty() {
  const b = makeBuilder();
  const phone = "989135556677";
  const home = page("خانه", "/", [
    b("nav", {
      headline: "سالن رز",
      links: [
        { label: "خدمات", href: "#services" },
        { label: "گالری", href: "#gallery" },
        { label: "رزرو", href: "#book" },
      ],
      cta: "رزرو نوبت",
    }, { paddingY: 20 }),
    b("hero", {
      eyebrow: "سالن زیبایی · زوج و بانو",
      headline: "زیبایی که شبیه خودتان است، فقط کامل‌تر",
      subline: "مو، پوست، ناخن و آرایش عروس با محصولات اورجینال و تست حساسیت قبل از هر خدمت.",
      cta: "رزرو نوبت",
      ctaSecondary: "دیدن گالری",
      layout: "center",
    }, { paddingY: 100 }, "cinematic"),
    b("gallery", {
      eyebrow: "پیش و بعد",
      headline: "نتیجه را خودتان ببینید",
      items: [
        { title: "کراتینه و احیای مو", category: "پیش / بعد" },
        { title: "لیفت و رنگ مژه", category: "پیش / بعد" },
        { title: "آرایش عروس", category: "مراسم" },
        { title: "طراحی ناخن", category: "ناخن" },
      ],
    }, { paddingY: 80 }, "elasticPop"),
    b("pricing", {
      eyebrow: "تعرفه خدمات",
      headline: "قیمت‌ها شفاف است",
      tiers: [
        { name: "کوتاهی و مدل", price: "۴۵۰", period: "هزار تومان", features: ["مشاوره فرم صورت", "شست‌وشو و حالت‌دهی"], cta: "رزرو این خدمت" },
        { name: "رنگ و لایت", price: "۹۸۰", period: "هزار تومان", highlighted: true, features: ["تست حساسیت", "محصولات اورجینال", "یک ماه گارانتی رنگ"], cta: "رزرو این خدمت" },
        { name: "آرایش عروس", price: "۳٬۵۰۰", period: "هزار تومان", features: ["تست آرایش", "مو و تیار", "حضور در محل"], cta: "رزرو این خدمت" },
      ],
    }, { paddingY: 88 }),
    b("features", {
      eyebrow: "چرا سالن رز",
      headline: "چیزهایی که مشتری‌های ما می‌گویند",
      items: TRUST_ITEMS,
    }, { paddingY: 80 }, "revealUp"),
    b("testimonials", {
      headline: "از زبان مشتری‌ها",
      items: [
        { quote: "برای عروسی‌ام دو بار تست کردم و هر بار دقیقاً همان چیزی شد که خواستم.", author: "شیدا کریمی", role: "عروس" },
        { quote: "سالن تمیز، محصولات اورجینال و قیمت‌ها از قبل مشخص.", author: "نیلوفر احمدی", role: "مشتری ثابت" },
      ],
    }, { paddingY: 72 }),
    b("contactForm", {
      headline: "رزرو نوبت",
      subline: "خدمت و روز موردنظر را بنویسید؛ در واتساپ تأیید می‌کنیم.",
      channel: "whatsapp",
      phone,
      submitLabel: "درخواست رزرو",
      successMessage: "درخواست شما ثبت شد؛ برای هماهنگی ساعت تماس می‌گیریم.",
      namePlaceholder: "نام",
      phonePlaceholder: "شماره تماس",
      messagePlaceholder: "مثلاً کراتینه، هفته آینده",
    }, { paddingY: 88 }),
    b("cta", {
      headline: "اینستاگرام سالن",
      subline: "نمونه کارهای تازه هر هفته در پیج سالن رز.",
      cta: "دیدن پیج اینستاگرام",
    }, { paddingY: 80 }),
    footerBlock(b, "سالن رز", phone, "salon_roz", "شنبه تا پنجشنبه ۱۰ تا ۲۰ · تهران، الهیه"),
    whatsappBlock(b, phone, "سلام، وقت می‌خواهم."),
    telegramBlock(b, "salon_roz", "سلام، راهنمایی می‌خواهم."),
    enamadBlock(b),
  ]);

  return {
    id: "tpl_ir_beauty",
    name: "سالن زیبایی و آرایشگاه",
    nameEn: "Beauty Salon",
    description: "گالری قبل/بعد، تعرفه خدمات، رزرو آنلاین و فضایی لطیف و زنانه.",
    category: "website",
    style_direction: "editorial",
    badge: "پیشنهاد ویژه ایران",
    featured_iran: true,
    industry: "beauty",
    manifest: {
      version: 1,
      theme: theme(
        { bg: "#140A10", surface: "#1E1119", text: "#FDF3F6", muted: "#C0A3AE", accent: "#D46A8E", accent2: "#B08AC0", mode: "dark" },
        FA_FONTS,
        20,
      ),
      pages: [home],
      assets: [],
    },
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   4 · مشاور املاک حرفه‌ای
   ══════════════════════════════════════════════════════════════════════════ */

function realestate() {
  const b = makeBuilder();
  const phone = "989127778899";
  const home = page("خانه", "/", [
    b("nav", {
      headline: "املاک سپیدار",
      links: [
        { label: "ملک‌ها", href: "#listings" },
        { label: "درباره مشاور", href: "#agent" },
        { label: "تماس", href: "#contact" },
      ],
      cta: "مشاوره رایگان",
    }, { paddingY: 20 }),
    b("hero", {
      eyebrow: "مشاور رسمی دادگستری · شماره پروانه ۱۲۸۴",
      headline: "آدرس بعدی زندگی‌ات را با خیال راحت پیدا کن",
      subline: "فهرست ملک‌های بازدیدشده با قیمت شفاف؛ بدون معامله پشت پرده، بدون قیمت انگشتی.",
      cta: "دیدن ملک‌ها",
      ctaSecondary: "مشاوره رایگان",
      layout: "center",
    }, { paddingY: 100 }, "blurReveal"),
    b("gallery", {
      eyebrow: "ملک‌های شاخص",
      headline: "این هفته در سپیدار",
      items: [
        { title: "آپارتمان ۱۲۵ متری، ونک", category: "۴٬۸۰۰ میلیون تومان" },
        { title: "ویلای ۳۰۰ متری، لواسان", category: "۱۸٬۵۰۰ میلیون تومان" },
        { title: "مغازه ۶۰ متری، تجریش", category: "۹٬۲۰۰ میلیون تومان" },
        { title: "آپارتمان ۸۵ متری، سعادت‌آباد", category: "۳٬۹۰۰ میلیون تومان" },
      ],
    }, { paddingY: 80 }, "elasticPop"),
    b("features", {
      eyebrow: "چرا سپیدار",
      headline: "کاری که یک مشاور واقعی انجام می‌دهد",
      items: [
        { title: "بازدید فنی قبل از درج", description: "سقف، لوله‌کشی، انشعابات و بدهی‌ها بررسی و در گزارش می‌آید." },
        { title: "برآورد شفاف قیمت", description: "بر اساس معاملات واقعی همان محدوده، نه قیمت دلخواه فروشنده." },
        { title: "همراهی تا سند", description: "تنظیم مبایعه‌نامه، گرفتن استعلام و تحویل در دفترخانه — بدون هزینه پنهان." },
      ],
    }, { paddingY: 88 }, "revealUp"),
    b("about", {
      eyebrow: "درباره مشاور",
      headline: "۱۲ سال در همین محدوده",
      subline: "امیرحسین سپیدار، مشاور رسمی دادگستری منطقه ۳ تهران. بیش از ۳۴۰ معامله موفق در ونک، سعادت‌آباد و زعفرانیه.",
      items: [
        { title: "پروانه ۱۲۸۴", description: "مشاور رسمی دادگستری، قابل استعلام از سامانه کانون مشاوران." },
        { title: "۳۴۰+ معامله", description: "تجربه معاملات نقدی، اقساطی و مبادله‌ای در منطقه ۳." },
      ],
    }, { paddingY: 80 }),
    b("testimonials", {
      headline: "از زبان خریداران و فروشندگان",
      items: [
        { quote: "سه ماه دنبال خانه بودیم؛ با سپیدار در دو هفته معامله کردیم.", author: "هانیه مرادی", role: "خریدار آپارتمان" },
        { quote: "خانه پدری‌ام را با قیمتی بالاتر از انتظار فروخت.", author: "کیانوش رستمی", role: "فروشنده" },
      ],
    }, { paddingY: 72 }),
    b("contactForm", {
      headline: "ملک خود را بسپارید",
      subline: "برای فروش، خرید یا اجاره، اطلاعات ملک را بفرستید؛ تا ۲۴ ساعت بعد تماس می‌گیریم.",
      channel: "whatsapp",
      phone,
      submitLabel: "درخواست مشاوره",
      successMessage: "درخواست شما ثبت شد؛ مشاور ما تماس می‌گیرد.",
      namePlaceholder: "نام و نام خانوادگی",
      phonePlaceholder: "شماره تماس",
      messagePlaceholder: "نوع معامله و محدوده ملک",
    }, { paddingY: 88 }),
    b("cta", {
      headline: "ملکی برای فروش دارید؟",
      subline: "بازدید رایگان و برآورد قیمت در محل، در تهران منطقه ۳.",
      cta: "درخواست بازدید",
    }, { paddingY: 88 }),
    footerBlock(b, "املاک سپیدار", phone, "sepidar_estate", "دفتر: تهران، ونک، خیابان ملاصدرا، پلاک ۶۰"),
    whatsappBlock(b, phone, "سلام، درباره ملک سوال دارم."),
    telegramBlock(b, "sepidar_estate", "سلام، لیست ملک‌ها را می‌خواهم."),
    enamadBlock(b),
  ]);

  return {
    id: "tpl_ir_realestate",
    name: "مشاور املاک حرفه‌ای",
    nameEn: "Real Estate Consultant",
    description: "کارت ملک، معرفی مشاور، اعتماد و تماس مستقیم — برای مشاورانی که با شفافیت کار می‌کنند.",
    category: "website",
    style_direction: "minimal",
    badge: "پیشنهاد ویژه ایران",
    featured_iran: true,
    industry: "realestate",
    manifest: {
      version: 1,
      theme: theme(
        { bg: "#0B1220", surface: "#111C2E", text: "#F2F6FB", muted: "#94A6BC", accent: "#1F6FEB", accent2: "#39A0A8", mode: "dark" },
        FA_FONTS,
        12,
      ),
      pages: [home],
      assets: [],
    },
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   5 · فروشگاه اینستاگرامی
   ══════════════════════════════════════════════════════════════════════════ */

function instashop() {
  const b = makeBuilder();
  const phone = "989139998877";
  const home = page("خانه", "/", [
    b("nav", {
      headline: "گالری روشن",
      links: [
        { label: "محصولات", href: "#products" },
        { label: "سوالات", href: "#faq" },
        { label: "سفارش", href: "#order" },
      ],
      cta: "سفارش در واتساپ",
    }, { paddingY: 20 }),
    b("hero", {
      eyebrow: "فروشگاه اینستاگرامی · ارسال به سراسر کشور",
      headline: "چیزهایی که برای ماندن می‌خرید",
      subline: "کیف‌های چرم دست‌دوز، ساعت‌های کلاسیک و اکسسوری‌های محدود — هر هفته تعداد محدود.",
      cta: "سفارش در واتساپ",
      ctaSecondary: "دیدن محصولات",
      layout: "center",
    }, { paddingY: 100 }, "cinematic"),
    b("gallery", {
      eyebrow: "محصولات",
      headline: "امتحان این هفته",
      items: [
        { title: "کیف چرم دست‌دوز", category: "۱٬۸۵۰ هزار تومان" },
        { title: "ساعت کلاسیک چرمی", category: "۲٬۴۰۰ هزار تومان" },
        { title: "کیف کمری چرم طبیعی", category: "۹۸۰ هزار تومان" },
        { title: "ست هدیه چرم", category: "۳٬۲۰۰ هزار تومان" },
      ],
    }, { paddingY: 80 }, "elasticPop"),
    b("features", {
      eyebrow: "خرید مطمئن",
      headline: "چرا از گالری روشن بخرید",
      items: TRUST_ITEMS,
    }, { paddingY: 72 }, "revealUp"),
    b("testimonials", {
      headline: "نظر خریداران",
      items: [
        { quote: "چرمش واقعی است و دو سال است هر روز استفاده می‌کنم.", author: "رها شریفی", role: "خریدار" },
        { quote: "بسته‌بندی هدیه‌اش آن‌قدر شیک بود که لازم نشد کادوپیچ کنم.", author: "پویا مقدم", role: "خریدار" },
      ],
    }, { paddingY: 72 }),
    b("faq", {
      eyebrow: "پیش از سفارش",
      headline: "سوالات متداول",
      items: [
        { question: "ارسال چقدر طول می‌کشد؟", answer: "تهران ۱ تا ۲ روز کاری، شهرستان‌ها ۲ تا ۴ روز کاری با پست پیشتاز." },
        { question: "اگر اندازه مناسب نبود؟", answer: "تا ۷ روز امکان تعویض اندازه یا استرداد وجود دارد؛ کافی است در واتساپ پیام بدهید." },
        { question: "پرداخت چطور است؟", answer: "کارت به کارت، درگاه بانکی یا پرداخت در محل برای تهران." },
      ],
    }, { paddingY: 72 }),
    b("contactForm", {
      headline: "سفارش مستقیم",
      subline: "نام محصول و آدرس را بنویسید؛ همکاران ما برای تأیید قیمت و ارسال پیام می‌دهند.",
      channel: "whatsapp",
      phone,
      submitLabel: "ثبت سفارش",
      successMessage: "سفارش شما ثبت شد؛ برای تأیید نهایی پیام می‌دهیم.",
      namePlaceholder: "نام و نام خانوادگی",
      phonePlaceholder: "شماره تماس",
      messagePlaceholder: "نام محصول و آدرس ارسال",
    }, { paddingY: 88 }),
    footerBlock(b, "گالری روشن", phone, "gallery_roshan", "پاسخگویی: همه‌روزه ۱۰ تا ۲۲"),
    whatsappBlock(b, phone, "سلام، می‌خواهم سفارش بدهم."),
    telegramBlock(b, "gallery_roshan", "سلام، لیست قیمت را می‌خواهم."),
    enamadBlock(b),
  ]);

  return {
    id: "tpl_ir_instashop",
    name: "فروشگاه اینستاگرامی",
    nameEn: "Instagram Shop",
    description: "شبکه محصول، استوری‌های شاخص، اعتماد و سفارش مستقیم در واتساپ.",
    category: "shop",
    style_direction: "editorial",
    badge: "پیشنهاد ویژه ایران",
    featured_iran: true,
    industry: "shop",
    manifest: {
      version: 1,
      theme: theme(
        { bg: "#120D0A", surface: "#1B1511", text: "#FBF4EC", muted: "#B9A897", accent: "#C89B5A", accent2: "#8E6B43", mode: "dark" },
        FA_FONTS,
        16,
      ),
      pages: [home],
      assets: [],
    },
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   6 · آموزشگاه و دوره آنلاین
   ══════════════════════════════════════════════════════════════════════════ */

function academy() {
  const b = makeBuilder();
  const phone = "989136667788";
  const home = page("خانه", "/", [
    b("nav", {
      headline: "آکادمی نو",
      links: [
        { label: "دوره‌ها", href: "#courses" },
        { label: "مدرس", href: "#teacher" },
        { label: "ثبت‌نام", href: "#register" },
      ],
      cta: "ثبت‌نام",
    }, { paddingY: 20 }),
    b("hero", {
      eyebrow: "آموزشگاه تخصصی · مجوز رسمی",
      headline: "یاد بگیر، بساز، نمونه کار بساز",
      subline: "دوره‌های پروژه‌محور با بازخورد انسانی؛ هر جلسه یک خروجی واقعی برای پورتفولیو.",
      cta: "ثبت‌نام دوره",
      ctaSecondary: "دیدن سرفصل‌ها",
      layout: "center",
    }, { paddingY: 100 }, "blurReveal"),
    b("gallery", {
      eyebrow: "دوره‌ها",
      headline: "دوره‌های ترم آینده",
      items: [
        { title: "مبانی طراحی محصول", category: "۱۲ جلسه · ۹۸۰ هزار تومان" },
        { title: "فرانت‌اند پروژه‌محور", category: "۱۶ جلسه · ۱٬۴۸۰ هزار تومان" },
        { title: "طراحی گرافیک و برند", category: "۱۰ جلسه · ۸۵۰ هزار تومان" },
        { title: "تدوین ویدیو", category: "۸ جلسه · ۶۸۰ هزار تومان" },
      ],
    }, { paddingY: 80 }, "elasticPop"),
    b("features", {
      eyebrow: "چرا آکادمی نو",
      headline: "با یک مدرس واقعی، نه فقط ویدیو",
      items: [
        { title: "کلاس زنده و ضبط‌شده", description: "هر جلسه به‌صورت زنده برگزار و تا یک ماه ضبط آن در دسترس شماست." },
        { title: "بازخورد روی پروژه", description: "هر هفته پروژه‌تان را می‌بینیم و دقیقاً می‌گوییم چه چیزی را تغییر دهید." },
        { title: "گواهی قابل استعلام", description: "پس از ارائه پروژه پایانی، گواهی با کد رهگیری دریافت می‌کنید." },
      ],
    }, { paddingY: 88 }, "revealUp"),
    b("team", {
      eyebrow: "مدرس",
      headline: "کی قرار است یادتان بدهد؟",
      items: [
        { title: "سارا نعمتی", role: "طراح محصول · ۹ سال سابقه" },
        { title: "بردیا کاظمی", role: "توسعه‌دهنده فرانت‌اند" },
        { title: "مهسا توکلی", role: "طراح گرافیک و برند" },
      ],
    }, { paddingY: 72 }),
    b("testimonials", {
      headline: "دانشجویان چه می‌گویند",
      items: [
        { quote: "اولین دوره‌ای بود که از جلسه اول تا آخر پروژه واقعی ساختیم.", author: "علی محمدی", role: "دانشجوی فرانت‌اند" },
        { quote: "بازخورد هفتگی، سریع‌تر از هر آموزش آنلاینی بود که امتحان کرده بودم.", author: "نگار حسینی", role: "دانشجوی طراحی محصول" },
      ],
    }, { paddingY: 72 }),
    b("contactForm", {
      headline: "ثبت‌نام دوره",
      subline: "دوره و ترم موردنظر را بنویسید؛ برای هماهنگی پرداخت و شروع کلاس تماس می‌گیریم.",
      channel: "whatsapp",
      phone,
      submitLabel: "ثبت‌نام",
      successMessage: "ثبت‌نام شما ثبت شد؛ برای تکمیل پرداخت تماس می‌گیریم.",
      namePlaceholder: "نام و نام خانوادگی",
      phonePlaceholder: "شماره تماس",
      messagePlaceholder: "نام دوره و ترم موردنظر",
    }, { paddingY: 88 }),
    b("cta", {
      headline: "جلسه اول رایگان است",
      subline: "در یک جلسه آزمایشی، سبک تدریس و پروژه ترم را ببینید.",
      cta: "رزرو جلسه آزمایشی",
    }, { paddingY: 88 }),
    footerBlock(b, "آکادمی نو", phone, "academy_no", "پاسخگویی: شنبه تا پنجشنبه ۱۰ تا ۱۸"),
    whatsappBlock(b, phone, "سلام، برای ثبت‌نام تماس می‌گیرم."),
    telegramBlock(b, "academy_no", "سلام، سوال دارم."),
    enamadBlock(b),
  ]);

  return {
    id: "tpl_ir_academy",
    name: "آموزشگاه و دوره آنلاین",
    nameEn: "Online Academy",
    description: "کارت دوره، معرفی مدرس، سرفصل، نظرات دانشجویان و فرم ثبت‌نام.",
    category: "website",
    style_direction: "futuristic",
    badge: "پیشنهاد ویژه ایران",
    featured_iran: true,
    industry: "education",
    manifest: {
      version: 1,
      theme: theme(
        { bg: "#0A0D1A", surface: "#121729", text: "#F1F4FF", muted: "#9AA6C4", accent: "#7C5CFF", accent2: "#22D3EE", mode: "dark" },
        FA_FONTS,
        16,
      ),
      pages: [home],
      assets: [],
    },
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   7 · خدمات فنی و تعمیراتی
   ══════════════════════════════════════════════════════════════════════════ */

function services() {
  const b = makeBuilder();
  const phone = "989134445566";
  const home = page("خانه", "/", [
    b("nav", {
      headline: "تعمیرات آبیار",
      links: [
        { label: "خدمات", href: "#services" },
        { label: "پوشش", href: "#coverage" },
        { label: "درخواست", href: "#request" },
      ],
      cta: "درخواست فوری",
    }, { paddingY: 20 }),
    b("hero", {
      eyebrow: "خدمات فنی · پاسخگویی ۲۴ ساعته",
      headline: "چیزی خراب شده؟ همین امروز درست می‌کنیم",
      subline: "لوله‌کشی، برق، کولر و خدمات ساختمانی با تیم مجاز و ضمانت‌نامه کتبی روی هر تعمیر.",
      cta: "درخواست تعمیر",
      ctaSecondary: "تماس فوری",
      layout: "center",
    }, { paddingY: 100 }, "cinematic"),
    b("features", {
      eyebrow: "خدمات",
      headline: "هر چیزی که خانه لازم دارد",
      items: [
        { title: "لوله‌کشی و رفع نشت", description: "نشتیابی بدون تخریب، تعویض لوله و شیرآلات با ضمانت یک‌ساله." },
        { title: "برق و چراغ‌پیک‌های ساختمان", description: "عیب‌یابی، سیم‌کشی، نصب کلید و پریز استاندارد." },
        { title: "کولر و آبگرمکن", description: "سرویس دوره‌ای، شست‌وشو و تعویض قطعات اورجینال." },
        { title: "در و پنجره", description: "تنظیم درب، تعویض یراق و نصب قفل هوشمند." },
      ],
    }, { paddingY: 88 }, "revealUp"),
    b("stats", {
      items: [
        { value: "+۲٬۴۰۰", label: "تعمیر انجام‌شده" },
        { value: "۹۸٪", label: "رضایت مشتری" },
        { value: "۴۵ دقیقه", label: "میانگین اعزام در تهران" },
      ],
    }, { paddingY: 56 }),
    b("gallery", {
      eyebrow: "نمونه کارها",
      headline: "پیش و بعد",
      items: [
        { title: "رفع نشتی لوله عمودی", category: "منطقه ۵" },
        { title: "سرویس کولر آبی", category: "منطقه ۳" },
        { title: "تعویض کلید و پریز", category: "منطقه ۲" },
        { title: "تعمیر آبگرمکن دیواری", category: "منطقه ۷" },
      ],
    }, { paddingY: 72 }, "elasticPop"),
    b("about", {
      eyebrow: "پوشش خدمات",
      headline: "کجاها می‌آییم؟",
      subline: "مناطق ۱ تا ۷ تهران و حومه (تجریش، ولیعصر، سعادت‌آباد، شهرک غرب، تهرانپارس، نیاوران).",
      items: [
        { title: "اعزام ۴۵ دقیقه‌ای", description: "برای موارد اضطراری در ساعات کاری، در مناطق تحت پوشش." },
        { title: "ضمانت کتبی", description: "هر تعمیر با ضمانت‌نامه کتبی و پیگیری تلفنی تا ۳۰ روز." },
      ],
    }, { paddingY: 80 }),
    b("contactForm", {
      headline: "درخواست تعمیر",
      subline: "مشکل و آدرس را بنویسید؛ برای هماهنگی زمان اعزام تماس می‌گیریم.",
      channel: "whatsapp",
      phone,
      submitLabel: "ثبت درخواست",
      successMessage: "درخواست شما ثبت شد؛ همکاران ما تماس می‌گیرند.",
      namePlaceholder: "نام",
      phonePlaceholder: "شماره تماس",
      messagePlaceholder: "شرح مشکل و آدرس",
    }, { paddingY: 88 }),
    b("cta", {
      headline: "اضطراری است؟",
      subline: "برای نشتی برق و آب، همین حالا تماس بگیرید — بدون هزینه اعزام در مناطق تحت پوشش.",
      cta: "تماس فوری",
    }, { paddingY: 96 }),
    footerBlock(b, "تعمیرات آبیار", phone, "abiyar_fix", "پاسخگویی ۲۴ ساعته · شنبه تا پنجشنبه"),
    whatsappBlock(b, phone, "سلام، تعمیر فوری لازم دارم."),
    telegramBlock(b, "abiyar_fix", "سلام، راهنمایی می‌خواهم."),
    enamadBlock(b),
  ]);

  return {
    id: "tpl_ir_services",
    name: "خدمات فنی و تعمیراتی",
    nameEn: "Technical & Repair Services",
    description: "فهرست خدمات با آیکون، پوشش محدوده، نمونه کار و تماس فوری واتساپ.",
    category: "website",
    style_direction: "minimal",
    badge: "پیشنهاد ویژه ایران",
    featured_iran: true,
    industry: "services",
    manifest: {
      version: 1,
      theme: theme(
        { bg: "#0D1110", surface: "#151C1A", text: "#F0F5F2", muted: "#9FB0A8", accent: "#1F8A5B", accent2: "#D9A227", mode: "dark" },
        FA_FONTS,
        14,
      ),
      pages: [home],
      assets: [],
    },
  };
}

/* ── registry ─────────────────────────────────────────────────────────── */

export const IRAN_TEMPLATES = [restaurant, clinic, beauty, realestate, instashop, academy, services].map((build) => build());

export const IRAN_TEMPLATE_IDS = new Set(IRAN_TEMPLATES.map((t) => t.id));

export function findIranTemplate(id) {
  return IRAN_TEMPLATES.find((t) => t.id === id) ?? null;
}
