/**
 * Landing + Auth bilingual dictionary (EN / FA).
 * Every visible string on the marketing and auth surfaces lives here so the
 * language toggle can flip the whole experience, including RTL.
 */

export type Lang = "en" | "fa";

export const dict: Record<Lang, Record<string, string>> = {
  en: {
    /* nav */
    "nav.product": "Product",
    "nav.engine": "Engine",
    "nav.studio": "Studio",
    "nav.motion": "Motion",
    "nav.pricing": "Pricing",
    "nav.cta": "Enter the Universe",

    /* hero */
    "hero.eyebrow": "AI WEBSITE CREATION UNIVERSE",
    "hero.title1": "Imagine Anything.",
    "hero.title2": "Build Everything.",
    "hero.sub":
      "Teka turns a single sentence into a complete website — design, code, motion and publishing in one continuous, fully editable flow.",
    "hero.cta1": "Start creating — free",
    "hero.cta2": "Watch the engine think",
    "hero.scroll": "Scroll",

    /* capability marquee + true numbers */
    "mq.1": "Prompt → Live Website",
    "mq.2": "10-Stage Generation Engine",
    "mq.3": "Visual Studio Editing",
    "mq.4": "AI Design Critic",
    "mq.5": "TEKA Agent — plan, approve, execute",
    "mq.6": "TEKA Cloud Publishing",
    "mq.7": "Screenshot to Website",
    "mq.8": "Figma Import",
    "mq.9": "12 Design Directions",
    "mq.10": "RTL Native — Persian",
    "mq.11": "Durable Job Queue",
    "mq.12": "Honest Credits & Refunds",
    "numbers.stages": "engine stages",
    "numbers.directions": "design directions",
    "numbers.palettes": "curated palettes",
    "numbers.fonts": "font pairs",

    /* engine */
    "engine.eyebrow": "THE ENGINE",
    "engine.title": "Ten stages, from one sentence to a website",
    "engine.sub":
      "This is not a visualization. Every prompt travels through ten real stages, and you can watch the entire path as it happens.",
    "engine.note": "Every stage is real and streamed to the UI.",
    "engine.s1": "Intent",
    "engine.s1d": "Reads what you mean — goals, audience and tone.",
    "engine.s2": "Requirements",
    "engine.s2d": "Blocks, pages and constraints are locked in.",
    "engine.s3": "Page Plan",
    "engine.s3d": "A section-by-section blueprint is drawn.",
    "engine.s4": "Design System",
    "engine.s4d": "Palette, type scale and rhythm are chosen.",
    "engine.s5": "Components",
    "engine.s5d": "Real components are composed, not recycled templates.",
    "engine.s6": "Codegen",
    "engine.s6d": "Clean, typed code is written line by line.",
    "engine.s7": "Validation",
    "engine.s7d": "Manifest and rules are checked automatically.",
    "engine.s8": "Compile",
    "engine.s8d": "The site is compiled into a running preview.",
    "engine.s9": "Error Detection",
    "engine.s9d": "Issues are caught before you ever see them.",
    "engine.s10": "Refinement",
    "engine.s10d": "Spacing, contrast and motion get polished.",

    /* studio */
    "studio.eyebrow": "VISUAL STUDIO",
    "studio.title": "The prompt starts it. You finish it.",
    "studio.sub":
      "Everything the engine builds is directly editable in the studio: select elements on the canvas, restyle them with live controls, drag to rearrange, edit the real code in Monaco, and roll back to any version.",
    "studio.f1": "Select and edit elements directly on the canvas",
    "studio.f2": "Restyle with live, bound controls",
    "studio.f3": "Drag to rearrange with precision",
    "studio.f4": "Full code editing in the Monaco editor",
    "studio.f5": "Undo, redo and complete version history",
    "studio.mockHint": "concept preview — the real studio is inside the app",
    "studio.inspector": "inspector",
    "studio.undoHint": "undo / redo",

    /* motion */
    "motion.eyebrow": "MOTION LABORATORY",
    "motion.title": "Motion you feel, not motion that distracts",
    "motion.sub":
      "Presets, scroll triggers and natural-language motion instructions — motion is part of the design system here, not glued on afterwards.",
    "motion.note":
      "Presets, scroll triggers and natural-language instructions — one engine, wired into every component.",
    "motion.c1": "Fade Rise",
    "motion.c1d": "Elements enter softly, one beat apart.",
    "motion.c2": "Blur Reveal",
    "motion.c2d": "From blur to focus, like a lens snapping in.",
    "motion.c3": "Char Stagger",
    "motion.c3d": "Letters take the stage one by one.",
    "motion.c4": "Gradient Shift",
    "motion.c4d": "Colors drift without a sound.",

    /* design universe */
    "design.eyebrow": "DESIGN UNIVERSE",
    "design.title": "Twelve style directions, each with a full identity",
    "design.sub":
      "From minimal to retro-future: every direction carries its own palette, typography and radius — and the engine stays faithful to it down to the last pixel. Hover a card to see its accent.",

    /* pricing */
    "pricing.eyebrow": "PRICING",
    "pricing.title": "Start simple. Build relentlessly.",
    "pricing.sub":
      "Credits are consumed by generation and project caps define your workspace. Upgrade whenever you are ready.",
    "pricing.popular": "Most popular",
    "pricing.pendingBadge": "pricing pending integration",
    "pricing.pendingNote":
      "Payment checkout is not yet wired — plan data is real, pricing is configurable, nothing is charged yet.",
    "pricing.credits": "credits",
    "pricing.projects": "projects",
    "pricing.cta": "Get started",
    "pricing.starNote": "Unlocks with one GitHub star — star the repo, verify, and your 200 credits + 150 welcome bonus land on the wallet instantly.",
    "pricing.starCta": "Star on GitHub",
    "pricing.f1": "Live preview in the studio",
    "pricing.f2": "Code export",
    "pricing.f3": "Advanced motion presets",
    "pricing.f4": "Fullstack scaffolding",
    "pricing.f5": "Teams and shared workspaces",
    "pricing.f6": "All 12 style directions",
    "pricing.f7": "Complete version history",

    /* footer */
    "footer.product": "Product",
    "footer.resources": "Resources",
    "footer.company": "Company",
    "footer.docs": "Documentation",
    "footer.api": "API Reference",
    "footer.guides": "Guides",
    "footer.about": "About",
    "footer.careers": "Careers",
    "footer.contact": "Contact",
    "footer.soon": "soon",
    "footer.lang": "This universe also speaks Persian — switch languages from the navigation.",
    "footer.rights": "© 2026 TEKA UNIVERSE — Imagine Anything. Build Everything.",

    /* auth */
    "auth.signin": "Sign in",
    "auth.signup": "Create account",
    "auth.inTitle": "Welcome back to the universe.",
    "auth.upTitle": "Start building your universe.",
    "auth.name": "Name",
    "auth.email": "Email",
    "auth.password": "Password",
    "auth.confirm": "Confirm password",
    "auth.phName": "Your name",
    "auth.phEmail": "you@example.com",
    "auth.submitIn": "Enter the universe",
    "auth.submitUp": "Create my account",
    "auth.demoBadge": "demo",
    "auth.demoTitle": "Offline environment",
    "auth.demoBody": "Backend API is not reachable in this environment.",
    "auth.demoBtn": "Enter demo workspace",
    "auth.back": "Back to TEKA UNIVERSE",
    "auth.f1": "Full 10-stage generation pipeline",
    "auth.f2": "Visual studio with real code",
    "auth.f3": "Motion laboratory included",
    "auth.errMismatch": "Passwords do not match.",
    "auth.errGeneric": "Something went wrong. Please try again.",
    "auth.toastIn": "Signed in — welcome to the universe.",
    "auth.toastUp": "Account created — welcome to the universe.",
    "auth.toastDemo": "Demo workspace is ready.",
    "auth.github": "Continue with GitHub",
    "auth.or": "or continue with email",
    "auth.githubNote": "One click sign-in — and your star is verified by GitHub itself.",
    "auth.subtitleIn": "Sign in to continue where you left off.",
    "auth.subtitleUp": "Create an account in seconds and start building.",
    "auth.showPassword": "Show password",
    "auth.offlineBadge": "offline",
    "auth.offlineTitle": "The API server is unreachable",
    "auth.offlineBody": "Sign-in is disabled until the backend answers. There is no demo data — everything in TEKA UNIVERSE is served live.",
  },

  fa: {
    /* nav */
    "nav.product": "محصول",
    "nav.engine": "موتور",
    "nav.studio": "استودیو",
    "nav.motion": "حرکت",
    "nav.pricing": "تعرفه‌ها",
    "nav.cta": "ورود به کهکشان",

    /* hero */
    "hero.eyebrow": "کهکشان ساخت وب‌سایت با هوش مصنوعی",
    "hero.title1": "هرچیزی را تصور کن.",
    "hero.title2": "همه‌چیزی را بساز.",
    "hero.sub":
      "تیکا یک جمله از تو می‌گیرد و وب‌سایتی کامل تحویل می‌دهد؛ طراحی، کد، حرکت و انتشار — همه در یک جریان پیوسته و کاملاً قابل‌ویرایش.",
    "hero.cta1": "رایگان شروع کن",
    "hero.cta2": "تماشای اندیشیدن موتور",
    "hero.scroll": "اسکرول",

    /* نوار قابلیت‌ها و اعداد واقعی */
    "mq.1": "پرامپت → وب‌سایت زنده",
    "mq.2": "موتور تولید ۱۰ مرحله‌ای",
    "mq.3": "ویرایش در استودیوی بصری",
    "mq.4": "منتقد طراحی با هوش مصنوعی",
    "mq.5": "ایجنت TEKA — برنامه، تأیید، اجرا",
    "mq.6": "انتشار در TEKA Cloud",
    "mq.7": "اسکرین‌شات به وب‌سایت",
    "mq.8": "ورود از فیگما",
    "mq.9": "۱۲ سبک طراحی",
    "mq.10": "راست‌به‌چپ مادرزاد — فارسی",
    "mq.11": "صف کاری بادوام",
    "mq.12": "اعتبار و بازپرداخت منصفانه",
    "numbers.stages": "مرحله موتور",
    "numbers.directions": "سبک طراحی",
    "numbers.palettes": "پالت منتخب",
    "numbers.fonts": "جفت فونت",

    /* engine */
    "engine.eyebrow": "موتور تولید",
    "engine.title": "ده مرحله، از یک جمله تا یک وب‌سایت",
    "engine.sub":
      "این یک نمایش نیست؛ خط تولید واقعی است. هر پرامپت از این ده ایستگاه می‌گذرد و می‌توانی تمام مسیر را همان لحظه تماشا کنی.",
    "engine.note": "هر مرحله واقعی است و به‌صورت استریم در رابط کاربری پخش می‌شود.",
    "engine.s1": "نیت",
    "engine.s1d": "می‌فهمد چه می‌خواهی؛ هدف، مخاطب و لحن.",
    "engine.s2": "نیازمندی‌ها",
    "engine.s2d": "بلوک‌ها، صفحات و محدودیت‌ها تثبیت می‌شوند.",
    "engine.s3": "نقشه‌ی صفحه",
    "engine.s3d": "طرح بخش‌به‌بخش صفحه ترسیم می‌شود.",
    "engine.s4": "سامانه‌ی طراحی",
    "engine.s4d": "پالت، مقیاس تایپ و ریتم انتخاب می‌شوند.",
    "engine.s5": "اجزا",
    "engine.s5d": "اجزای واقعی ساخته می‌شوند، نه قالب‌های تکراری.",
    "engine.s6": "تولید کد",
    "engine.s6d": "کد تمیز و تایپ‌شده خط‌به‌خط نوشته می‌شود.",
    "engine.s7": "اعتبارسنجی",
    "engine.s7d": "مانیفست و قواعد به‌صورت خودکار بررسی می‌شوند.",
    "engine.s8": "کامپایل",
    "engine.s8d": "سایت به پیش‌نمایش اجرایی کامپایل می‌شود.",
    "engine.s9": "کشف خطا",
    "engine.s9d": "خطاها پیش از آنکه ببینی‌شان گرفته می‌شوند.",
    "engine.s10": "پالایش",
    "engine.s10d": "فاصله‌ها، کنتراست و حرکت پالایش می‌شوند.",

    /* studio */
    "studio.eyebrow": "استودیوی بصری",
    "studio.title": "پرامپت شروع می‌کند؛ تو تمامش می‌کنی.",
    "studio.sub":
      "هر چیزی که موتور می‌سازد در استودیو مستقیماً قابل ویرایش است: عنصرها را روی بوم انتخاب کن، با کنترل‌های زنده استایل بده، با درگ جابه‌جا کن، کد واقعی را در موناکو ویرایش کن و به هر نسخه‌ای برگرد.",
    "studio.f1": "انتخاب و ویرایش مستقیم عنصرها روی بوم",
    "studio.f2": "استایل‌دهی با کنترل‌های زنده و متصل",
    "studio.f3": "جابه‌جایی دقیق با درگ",
    "studio.f4": "ویرایش کامل کد در ادیتور موناکو",
    "studio.f5": "واگرد، ازنو و تاریخچه‌ی کامل نسخه‌ها",
    "studio.mockHint": "پیش‌نمایش مفهومی — استودیوی واقعی داخل اپلیکیشن است",
    "studio.inspector": "پنل تنظیم",
    "studio.undoHint": "واگرد / ازنو",

    /* motion */
    "motion.eyebrow": "آزمایشگاه حرکت",
    "motion.title": "حرکتی که حس می‌شود، نه حرکتی که حواس را پرت می‌کند",
    "motion.sub":
      "پریست‌ها، تریگرهای اسکرول و دستورهای حرکتی به زبان طبیعی — اینجا حرکت بخشی از سیستم طراحی است، نه چیزی که بعداً به آن چسبانده شود.",
    "motion.note":
      "پریست‌ها، تریگرهای اسکرول و دستورهای زبان طبیعی — یک موتور، متصل به همه‌ی عنصرها.",
    "motion.c1": "Fade Rise",
    "motion.c1d": "عنصرها نرم و یکی پس از دیگری وارد می‌شوند.",
    "motion.c2": "Blur Reveal",
    "motion.c2d": "از محو تا واضح، مثل فوکوس لنز.",
    "motion.c3": "Char Stagger",
    "motion.c3d": "حروف، یکی‌یکی روی صحنه می‌آیند.",
    "motion.c4": "Gradient Shift",
    "motion.c4d": "رنگ‌ها بی‌صدا جابه‌جا می‌شوند.",

    /* design universe */
    "design.eyebrow": "کهکشان طراحی",
    "design.title": "دوازده جهت استایل، هرکدام با هویت کامل",
    "design.sub":
      "از مینیمال تا رترو-فیوچر؛ هر جهت پالت، تایپوگرافی و شعاع مخصوص خودش را دارد و موتور تا آخرین پیکسل به آن وفادار می‌ماند. نشانگر را روی کارت‌ها نگه دار تا لهجه‌ی رنگی‌شان را ببینی.",

    /* pricing */
    "pricing.eyebrow": "تعرفه‌ها",
    "pricing.title": "ساده شروع کن؛ بی‌وقفه بساز.",
    "pricing.sub":
      "اعتبار برای تولید مصرف می‌شود و سقف پروژه‌ها فضای کار تو را مشخص می‌کند. هر وقت خواستی ارتقا بده.",
    "pricing.popular": "محبوب‌ترین",
    "pricing.pendingBadge": "اتصال درگاه پرداخت هنوز انجام نشده",
    "pricing.pendingNote":
      "دروازه‌ی پرداخت هنوز متصل نشده است؛ داده‌ی پلن‌ها واقعی است، قیمت‌ها قابل‌تنظیم‌اند و فعلاً هیچ مبلغی دریافت نمی‌شود.",
    "pricing.credits": "اعتبار",
    "pricing.projects": "پروژه",
    "pricing.cta": "شروع کنید",
    "pricing.starNote": "با یک ستاره‌ی گیت‌هاب باز می‌شود — مخزن را ستاره بزن، تأیید کن و ۲۰۰ اعتبار + ۱۵۰ اعتبار هدیه همان لحظه روی کیف پولت می‌نشیند.",
    "pricing.starCta": "ستاره در گیت‌هاب",
    "pricing.f1": "پیش‌نمایش زنده در استودیو",
    "pricing.f2": "خروجی گرفتن کد",
    "pricing.f3": "پریست‌های پیشرفته‌ی حرکت",
    "pricing.f4": "داربست فول‌استک",
    "pricing.f5": "تیم‌ها و فضای کاری مشترک",
    "pricing.f6": "هر ۱۲ جهت استایل",
    "pricing.f7": "تاریخچه‌ی کامل نسخه‌ها",

    /* footer */
    "footer.product": "محصول",
    "footer.resources": "منابع",
    "footer.company": "شرکت",
    "footer.docs": "مستندات",
    "footer.api": "مرجع API",
    "footer.guides": "راهنماها",
    "footer.about": "درباره‌ی ما",
    "footer.careers": "فرصت‌های شغلی",
    "footer.contact": "تماس با ما",
    "footer.soon": "به‌زودی",
    "footer.lang": "این کهکشان فارسی هم صحبت می‌کند؛ زبان را از نوار بالا عوض کن.",
    "footer.rights": "© ۲۰۲۶ تیکا یونیورس — هرچیزی را تصور کن. همه‌چیزی را بساز.",

    /* auth */
    "auth.signin": "ورود",
    "auth.signup": "ساخت حساب",
    "auth.inTitle": "به کهکشان خوش برگشتی.",
    "auth.upTitle": "ساخت کهکشانت را شروع کن.",
    "auth.name": "نام",
    "auth.email": "ایمیل",
    "auth.password": "گذرواژه",
    "auth.confirm": "تکرار گذرواژه",
    "auth.phName": "نام تو",
    "auth.phEmail": "you@example.com",
    "auth.submitIn": "ورود به کهکشان",
    "auth.submitUp": "حسابم را بساز",
    "auth.demoBadge": "دمو",
    "auth.demoTitle": "محیط آفلاین",
    "auth.demoBody": "سرور API در این محیط در دسترس نیست.",
    "auth.demoBtn": "ورود به فضای کاری دمو",
    "auth.back": "بازگشت به تیکا یونیورس",
    "auth.f1": "خط تولید کامل ده‌مرحله‌ای",
    "auth.f2": "استودیوی بصری با کد واقعی",
    "auth.f3": "آزمایشگاه حرکت، همراه حساب تو",
    "auth.errMismatch": "گذرواژه‌ها یکسان نیستند.",
    "auth.errGeneric": "خطایی رخ داد؛ دوباره تلاش کن.",
    "auth.toastIn": "وارد شدی؛ به کهکشان خوش آمدی.",
    "auth.toastUp": "حسابت ساخته شد؛ به کهکشان خوش آمدی.",
    "auth.toastDemo": "فضای کاری دمو آماده است.",
    "auth.github": "ادامه با گیت‌هاب",
    "auth.or": "یا ادامه با ایمیل",
    "auth.githubNote": "ورود با یک کلیک — و تأیید ستاره به‌دست خود گیت‌هاب.",
    "auth.subtitleIn": "برای ادامه، وارد حساب خود شوید.",
    "auth.subtitleUp": "در چند ثانیه حساب بسازید و شروع کنید.",
    "auth.showPassword": "نمایش رمز",
    "auth.offlineBadge": "آفلاین",
    "auth.offlineTitle": "سرور در دسترس نیست",
    "auth.offlineBody": "تا زمانی که سرور پاسخ ندهد، ورود غیرفعال است. هیچ داده‌ی نمایشی وجود ندارد — همه‌چیز در TEKA UNIVERSE به‌صورت زنده ارائه می‌شود.",
  },
};

/** Translate a key for a language, falling back to English, then to the key itself. */
export function t(lang: Lang, key: string): string {
  return dict[lang][key] ?? dict.en[key] ?? key;
}
