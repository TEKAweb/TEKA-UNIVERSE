<?php

namespace App\Services\Ai\Local;

/**
 * Stage 5 helper of the local pipeline: real, industry-aware copywriting
 * corpora for ALL 12 industries × BOTH languages (en + fa) = 24 copy sets.
 * English sets mirror the frontend engine corpus (frontend/src/lib/engine/
 * generator.ts COPY_EN) for demo/preview parity; Persian sets are natural,
 * professional Persian. No lorem ipsum anywhere.
 *
 * Returned shape (per call):
 * {
 *   hero:        [headline, subline],
 *   features:    [[title, description] × 3],
 *   stats:       [[value, label] × 3],
 *   testimonial: [quote, author, role],
 *   cta:         [headline, subline, buttonLabel],
 *   nav:         [linkLabel × 4],
 *   about:       [headline, subline],
 *   faq:         [[question, answer] × 2],
 *   footer:      "© 2026 {brand}. All rights reserved.",
 * }
 *
 * The "{brand}" placeholder is interpolated with the actual brand here and
 * again defensively by ComponentComposer.
 */
final class CopyWriter
{
    /**
     * @var array<string, array<string, mixed>>
     */
    private const COPY_EN = [
        'saas' => [
            'hero' => ['Ship your product at the speed of thought', 'One workspace to plan, build and launch — without the busywork.'],
            'features' => [
                ['Instant setup', 'From zero to production in minutes, not sprints.'],
                ['Team workflows', 'Roles, reviews and handoffs that stay out of the way.'],
                ['Insightful analytics', 'Decisions backed by live product telemetry.'],
            ],
            'stats' => [['12k+', 'teams on board'], ['99.98%', 'uptime'], ['4.9/5', 'customer rating']],
            'testimonial' => ['We replaced four tools with this in a week.', 'Sara M.', 'Head of Product'],
            'cta' => ['Start building today', 'Free plan, no credit card required.', 'Start free'],
            'nav' => ['Features', 'Pricing', 'About', 'Contact'],
            'about' => ['Our story', '{brand} started with a simple goal: remove the busywork between teams and shipping.'],
            'faq' => [
                ['How fast is setup?', 'Under five minutes — import your data or start from a template.'],
                ['Can I cancel anytime?', 'Yes — monthly plans cancel in one click, no questions.'],
            ],
            'footer' => '© 2026 {brand}. All rights reserved.',
        ],
        'restaurant' => [
            'hero' => ['Flavour worth gathering around', 'Seasonal plates, slow evenings and a room that feels like home.'],
            'features' => [
                ['Seasonal menu', 'Local ingredients, written weekly by the chef.'],
                ['Private dining', 'A room for celebrations of every size.'],
                ['Reserve in seconds', 'Tables confirmed instantly, online.'],
            ],
            'stats' => [['4.8★', 'guest rating'], ['27', 'seasonal dishes'], ['12 yrs', 'of service']],
            'testimonial' => ['The tasting menu is the best in the city.', 'Dana K.', 'Food critic'],
            'cta' => ['Book a table', 'Walk-ins always welcome.', 'Reserve now'],
            'nav' => ['Menu', 'Reservations', 'Our story', 'Contact'],
            'about' => ['Our kitchen', '{brand} cooks what the season gives — nothing more, nothing less.'],
            'faq' => [
                ['Do you take reservations?', 'Yes — online, with instant confirmation.'],
                ['Do you have vegetarian options?', 'Every season includes a full plant-based menu.'],
            ],
            'footer' => '© 2026 {brand}. All rights reserved.',
        ],
        'portfolio' => [
            'hero' => ['Work that speaks before I do', 'Selected projects across brand, product and web — crafted with intent.'],
            'features' => [
                ['Brand systems', 'Identities that scale from favicon to billboard.'],
                ['Product design', 'Interfaces measured by clarity, not decoration.'],
                ['Creative direction', 'Concepts that give teams a spine.'],
            ],
            'stats' => [['48', 'shipped projects'], ['9', 'industries'], ['6', 'awards']],
            'testimonial' => ['Sharp thinking, sharper execution.', 'M. Rahimi', 'Founder'],
            'cta' => ['Start a project', 'Currently booking for next quarter.', 'View work'],
            'nav' => ['Work', 'Services', 'About', 'Contact'],
            'about' => ['About me', 'Independent designer working with small teams on meaningful products.'],
            'faq' => [
                ['Do you take freelance projects?', 'Yes — one or two at a time, so each gets full attention.'],
                ['What is a typical timeline?', 'Four to eight weeks depending on scope.'],
            ],
            'footer' => '© 2026 {brand}. All rights reserved.',
        ],
        'agency' => [
            'hero' => ['Ideas engineered into demand', 'A senior team turning positioning into pipeline for ambitious brands.'],
            'features' => [
                ['Positioning first', 'Strategy before pixels — always.'],
                ['Full-funnel creative', 'Campaigns that survive contact with reality.'],
                ['Weekly momentum', 'A shipping cadence you can feel.'],
            ],
            'stats' => [['120+', 'launches'], ['3.4×', 'avg. ROI'], ['18', 'industries']],
            'testimonial' => ['They think like owners.', 'L. Farhadi', 'CEO'],
            'cta' => ['Book a strategy call', '30 minutes, zero pitch.', 'Book a call'],
            'nav' => ['Services', 'Pricing', 'About', 'Contact'],
            'about' => ['Who we are', 'A senior-only team — no juniors learning on your budget.'],
            'faq' => [
                ['How do engagements start?', 'With a 30-minute strategy call, no slide decks.'],
                ['Do you work with startups?', 'Half of our clients are seed to Series B.'],
            ],
            'footer' => '© 2026 {brand}. All rights reserved.',
        ],
        'shop' => [
            'hero' => ['Objects made to be kept', 'Small-batch goods with honest materials and lifetime repairs.'],
            'features' => [
                ['Fair materials', 'Traceable sourcing on every product page.'],
                ['Free returns', '60 days, no questions, prepaid label.'],
                ['Repairs for life', 'We mend what we make.'],
            ],
            'stats' => [['30k+', 'orders shipped'], ['1.2%', 'return rate'], ['4.9★', 'reviews']],
            'testimonial' => ['Three years of daily use, still perfect.', 'A. Nouri', 'Customer'],
            'cta' => ['Shop the collection', 'New drops every season.', 'Shop now'],
            'nav' => ['Shop', 'Collections', 'About', 'Contact'],
            'about' => ['Our promise', 'Honest materials, fair prices and repairs for as long as you own it.'],
            'faq' => [
                ['What is your return policy?', 'Sixty days with a prepaid label, no questions asked.'],
                ['Do you ship internationally?', 'Yes — we ship to more than 40 countries.'],
            ],
            'footer' => '© 2026 {brand}. All rights reserved.',
        ],
        'education' => [
            'hero' => ['Learn the way brains actually work', 'Micro-courses built on spaced repetition and real projects.'],
            'features' => [
                ['Project-first', 'You build from lesson one.'],
                ['Spaced practice', 'Review loops that fight forgetting.'],
                ['Mentor feedback', 'Humans review your work weekly.'],
            ],
            'stats' => [['86%', 'completion rate'], ['24', 'career tracks'], ['9k+', 'graduates']],
            'testimonial' => ['The first course I actually finished.', 'N. Ahmadi', 'Student'],
            'cta' => ['Start learning', 'First module is free.', 'Enroll now'],
            'nav' => ['Courses', 'Pricing', 'About', 'Contact'],
            'about' => ['Our method', 'Short lessons, real projects and feedback from working professionals.'],
            'faq' => [
                ['Are the courses self-paced?', 'Yes — with weekly live mentor reviews to keep momentum.'],
                ['Is there a certificate?', 'Yes, on every completed track.'],
            ],
            'footer' => '© 2026 {brand}. All rights reserved.',
        ],
        'medical' => [
            'hero' => ['Care that starts with listening', 'Evidence-based treatment plans, explained without jargon.'],
            'features' => [
                ['Same-week visits', 'Online booking with real availability.'],
                ['Clear pricing', 'Estimates before any procedure.'],
                ['Team continuity', 'One care team across your journey.'],
            ],
            'stats' => [['15+', 'specialists'], ['4.9★', 'patient score'], ['2k+', 'smiles yearly']],
            'testimonial' => ['Finally, a clinic that explains things.', 'F. Hosseini', 'Patient'],
            'cta' => ['Book a visit', 'New patients welcome.', 'Book now'],
            'nav' => ['Services', 'Doctors', 'About', 'Contact'],
            'about' => ['Our clinic', 'A small team of specialists who explain everything in plain language.'],
            'faq' => [
                ['Do you accept insurance?', 'We work with all major providers.'],
                ['How do I book a visit?', 'Online, with same-week availability.'],
            ],
            'footer' => '© 2026 {brand}. All rights reserved.',
        ],
        'realestate' => [
            'hero' => ['Find the address that fits your life', 'Curated homes with transparent pricing and no pressure.'],
            'features' => [
                ['Curated listings', 'Every home is inspected before it is listed.'],
                ['Transparent numbers', 'Full cost breakdowns upfront.'],
                ['Local experts', 'Agents who actually live nearby.'],
            ],
            'stats' => [['640+', 'homes placed'], ['21', 'days avg. to close'], ['4.8★', 'buyer rating']],
            'testimonial' => ['Smoothest purchase of my life.', 'H. Talebi', 'Homeowner'],
            'cta' => ['Browse homes', 'Fresh listings weekly.', 'Browse homes'],
            'nav' => ['Listings', 'Services', 'About', 'Contact'],
            'about' => ['Our approach', 'Local knowledge, transparent numbers and zero pressure.'],
            'faq' => [
                ['Do you charge buyer fees?', 'No — our fee is paid by the seller.'],
                ['Can you help with financing?', 'We connect you with vetted local lenders.'],
            ],
            'footer' => '© 2026 {brand}. All rights reserved.',
        ],
        'fitness' => [
            'hero' => ['Strong is a skill — train it', 'Coached programming for strength, mobility and longevity.'],
            'features' => [
                ['Personal programming', 'Built around your schedule and injuries.'],
                ['Form coaching', 'Video feedback on every heavy set.'],
                ['Progress metrics', 'Strength you can graph.'],
            ],
            'stats' => [['2.1k+', 'members'], ['90%', 'stay 6+ months'], ['14', 'coaches']],
            'testimonial' => ['First gym that kept me coming back.', 'R. Sadeghi', 'Member'],
            'cta' => ['Start training', 'Free intro session.', 'Join now'],
            'nav' => ['Programs', 'Pricing', 'Coaches', 'Contact'],
            'about' => ['Our gym', 'Coached, programmed and measured — for beginners and athletes alike.'],
            'faq' => [
                ['I am a complete beginner — is this for me?', 'Yes. Programming starts exactly where you are.'],
                ['Can I freeze my membership?', 'Any month, free of charge.'],
            ],
            'footer' => '© 2026 {brand}. All rights reserved.',
        ],
        'music' => [
            'hero' => ['Sound that moves rooms', 'Live sets, new records and stories from the studio.'],
            'features' => [
                ['New record out', 'Eight tracks recorded to tape.'],
                ['Live dates', 'A club tour across twelve cities.'],
                ['Studio stories', 'Weekly notes from the mixing desk.'],
            ],
            'stats' => [['3', 'albums'], ['120k', 'monthly listeners'], ['42', 'shows played']],
            'testimonial' => ['Their live show is a religious experience.', 'M. Zare', 'Promoter'],
            'cta' => ['Listen now', 'Stream on every platform.', 'Listen'],
            'nav' => ['Music', 'Tour', 'About', 'Contact'],
            'about' => ['The band', 'Three friends, one tape machine and a room full of amps.'],
            'faq' => [
                ['Where can I listen?', 'On every major streaming platform.'],
                ['Do you play private shows?', 'Occasionally — use the contact form.'],
            ],
            'footer' => '© 2026 {brand}. All rights reserved.',
        ],
        'news' => [
            'hero' => ['Reporting with a spine', 'Independent journalism, deep sourcing, zero noise.'],
            'features' => [
                ['Field reporting', 'On the ground, not on the wire.'],
                ['Reader-funded', 'No ads, no owner to please.'],
                ['Daily brief', 'Five minutes that respect your morning.'],
            ],
            'stats' => [['31k+', 'subscribers'], ['190+', 'investigations'], ['12', 'awards']],
            'testimonial' => ['The only newsletter I never skip.', 'T. Moradi', 'Reader'],
            'cta' => ['Subscribe', 'Support independent reporting.', 'Subscribe'],
            'nav' => ['Latest', 'Sections', 'About', 'Contact'],
            'about' => ['Our newsroom', 'Reader-funded, independent and accountable only to you.'],
            'faq' => [
                ['Is the newsroom ad-free?', 'Completely — readers fund every story.'],
                ['How often do you publish?', 'A daily brief plus weekly features.'],
            ],
            'footer' => '© 2026 {brand}. All rights reserved.',
        ],
        'personal' => [
            'hero' => ['Hi, I\'m glad you stopped by', 'A small corner for my work, notes and experiments.'],
            'features' => [
                ['Now', 'What I am currently building.'],
                ['Writing', 'Essays on craft and focus.'],
                ['Talks', 'Slides and recordings.'],
            ],
            'stats' => [['8', 'years shipping'], ['60+', 'essays'], ['∞', 'curiosity']],
            'testimonial' => ['One of the clearest writers online.', 'K. Azad', 'Reader'],
            'cta' => ['Say hello', 'My inbox is open.', 'Say hello'],
            'nav' => ['Work', 'Writing', 'About', 'Contact'],
            'about' => ['About me', 'Designer, writer and occasional speaker — based wherever there is good coffee.'],
            'faq' => [
                ['Are you available for talks?', 'Yes, a few times a year.'],
                ['How do I reach you?', 'Email — I answer within a day.'],
            ],
            'footer' => '© 2026 {brand}. All rights reserved.',
        ],
    ];

    /**
     * @var array<string, array<string, mixed>>
     */
    private const COPY_FA = [
        'saas' => [
            'hero' => ['محصولت را با سرعت فکر منتشر کن', 'یک فضای کاری برای برنامه‌ریزی، ساخت و عرضه — بدون کار اضافه.'],
            'features' => [
                ['راه‌اندازی آنی', 'از صفر تا تولید در چند دقیقه، نه چند فصل.'],
                ['گردش کار تیمی', 'نقش‌ها و بازبینی‌هایی که مانع نمی‌شوند.'],
                ['تحلیل لحظه‌ای', 'تصمیم‌ها بر اساس داده واقعی محصول.'],
            ],
            'stats' => [['+۱۲هزار', 'تیم فعال'], ['۹۹.۹۸٪', 'پایداری سرویس'], ['۴.۹ از ۵', 'رضایت کاربران']],
            'testimonial' => ['در یک هفته چهار ابزار را با این جایگزین کردیم.', 'سارا م.', 'مدیر محصول'],
            'cta' => ['همین حالا بساز', 'بدون نیاز به کارت بانکی.', 'شروع کنید'],
            'nav' => ['امکانات', 'تعرفه‌ها', 'درباره ما', 'تماس'],
            'about' => ['داستان ما', '{brand} با یک هدف ساده شروع شد: حذف کارهای اضافه بین تیم‌ها و عرضه محصول.'],
            'faq' => [
                ['راه‌اندازی چقدر طول می‌کشد؟', 'کمتر از پنج دقیقه — یا با واردات داده، یا از قالب آماده.'],
                ['می‌توانم هر زمان لغو کنم؟', 'بله — پلن‌های ماهانه با یک کلیک لغو می‌شوند.'],
            ],
            'footer' => '© ۲۰۲۶ {brand}. تمام حقوق محفوظ است.',
        ],
        'restaurant' => [
            'hero' => ['طعمی که دورش جمع می‌شوند', 'بشقاب‌های فصلی، شب‌های آرام و فضایی که شبیه خانه است.'],
            'features' => [
                ['منوی فصلی', 'مواد تازه محلی، هر هفته به قلم سرآشپز.'],
                ['شب اختصاصی', 'فضایی برای جشن‌های هر اندازه.'],
                ['رزرو آنی', 'میز شما همان لحظه تأیید می‌شود.'],
            ],
            'stats' => [['۴.۸', 'امتیاز مهمانان'], ['۲۷', 'بشقاب فصلی'], ['۱۲ سال', 'سابقه میزبانی']],
            'testimonial' => ['بهترین منوی تست شهر همین‌جاست.', 'دانا ک.', 'منتقد غذا'],
            'cta' => ['رزرو میز', 'پذیرایی از مهمان بدون رزرو.', 'رزرو میز'],
            'nav' => ['منو', 'رزرو میز', 'داستان ما', 'تماس'],
            'about' => ['آشپزخانه ما', '{brand} همان چیزی می‌پزد که فصل می‌دهد — نه بیشتر، نه کمتر.'],
            'faq' => [
                ['رزرو میز دارید؟', 'بله — آنلاین و با تأیید فوری.'],
                ['غذای گیاهی دارید؟', 'هر فصل یک منوی کامل گیاهی داریم.'],
            ],
            'footer' => '© ۲۰۲۶ {brand}. تمام حقوق محفوظ است.',
        ],
        'portfolio' => [
            'hero' => ['کارهایی که قبل از حرف‌ها حرف می‌زنند', 'مجموعه‌ای از پروژه‌های برند، محصول و وب — با قصد و نیت ساخته شده.'],
            'features' => [
                ['سیستم برند', 'هویتی که از فاوآیکون تا بیلبورد مقیاس می‌پذیرد.'],
                ['طراحی محصول', 'رابط‌هایی با معیار وضوح، نه تزئین.'],
                ['کارگردانی خلاق', 'ایده‌هایی که ستون فقرات تیم می‌شوند.'],
            ],
            'stats' => [['۴۸', 'پروژه منتشرشده'], ['۹', 'صنعت'], ['۶', 'جایزه']],
            'testimonial' => ['فکر تیز، اجرای تیزتر.', 'م. رحیمی', 'بنیان‌گذار'],
            'cta' => ['شروع پروژه', 'ظرفیت فصل بعد باز است.', 'دیدن کارها'],
            'nav' => ['نمونه کارها', 'خدمات', 'درباره من', 'تماس'],
            'about' => ['درباره من', 'طراح مستقل؛ با تیم‌های کوچک روی محصول‌های معنادار کار می‌کنم.'],
            'faq' => [
                ['پروژه فریلنس می‌پذیرید؟', 'بله — هر بار یکی یا دو مورد، تا هر کدام توجه کامل بگیرد.'],
                ['زمان معمول پروژه چقدر است؟', 'چهار تا هشت هفته، بسته به دامنه کار.'],
            ],
            'footer' => '© ۲۰۲۶ {brand}. تمام حقوق محفوظ است.',
        ],
        'agency' => [
            'hero' => ['ایده‌ها را به تقاضا تبدیل می‌کنیم', 'تیمی ارشد که جایگاه برند را به رشد تبدیل می‌کند.'],
            'features' => [
                ['اول جایگاه‌سازی', 'همیشه استراتژی قبل از پیکسل.'],
                ['خلاقیت سراسر قیف', 'کمپین‌هایی که در واقعیت دوام می‌آورند.'],
                ['ریتم هفتگی', 'سرعت اجرایی که حس می‌شود.'],
            ],
            'stats' => [['+۱۲۰', 'عرضه موفق'], ['۳.۴×', 'میانگین بازگشت'], ['۱۸', 'صنعت']],
            'testimonial' => ['مثل مالک خود برند فکر می‌کنند.', 'ل. فرهادی', 'مدیرعامل'],
            'cta' => ['رزرو جلسه استراتژی', '۳۰ دقیقه، بدون فروش زوری.', 'رزرو جلسه'],
            'nav' => ['خدمات', 'تعرفه‌ها', 'درباره ما', 'تماس'],
            'about' => ['ما که هستیم', 'تیمی تمام‌ارشد — بدون آنکه تازه‌کارها با بودجه شما یاد بگیرند.'],
            'faq' => [
                ['همکاری از کجا شروع می‌شود؟', 'با یک جلسه ۳۰ دقیقه‌ای استراتژی، بدون اسلاید و ارائه.'],
                ['با استارتاپ‌ها کار می‌کنید؟', 'نیمی از مشتریان ما بین Seed تا Series B هستند.'],
            ],
            'footer' => '© ۲۰۲۶ {brand}. تمام حقوق محفوظ است.',
        ],
        'shop' => [
            'hero' => ['چیزهایی که برای ماندن ساخته شده‌اند', 'محصولات محدود با متریال صادقانه و تعمیر مادام‌العمر.'],
            'features' => [
                ['متریال منصفانه', 'زنجیره تأمین شفاف روی هر صفحه محصول.'],
                ['بازگشت رایگان', '۶۰ روز، بدون سوال، با برچسب پیش‌پرداخته.'],
                ['تعمیر همیشگی', 'آنچه می‌سازیم، تعمیرش می‌کنیم.'],
            ],
            'stats' => [['+۳۰هزار', 'سفارش ارسال‌شده'], ['۱.۲٪', 'نرخ بازگشت کالا'], ['۴.۹', 'میانگین نظرات']],
            'testimonial' => ['سه سال استفاده روزمره، هنوز بی‌نقص.', 'ا. نوری', 'مشتری'],
            'cta' => ['دیدن محصولات', 'هر فصل محصول تازه.', 'خرید کنید'],
            'nav' => ['فروشگاه', 'کالکشن‌ها', 'درباره ما', 'تماس'],
            'about' => ['قول ما', 'متریال صادقانه، قیمت منصفانه و تعمیر تا هر زمان که محصول نزد شماست.'],
            'faq' => [
                ['شرایط بازگشت کالا چیست؟', '۶۰ روز، با برچسب پیش‌پرداخته و بدون سوال.'],
                ['ارسال بین‌المللی دارید؟', 'بله — به بیش از ۴۰ کشور.'],
            ],
            'footer' => '© ۲۰۲۶ {brand}. تمام حقوق محفوظ است.',
        ],
        'education' => [
            'hero' => ['آن‌طور که مغز یاد می‌گیرد، آموزش ببین', 'دوره‌های خرد با تمرین فاصله‌دار و پروژه واقعی.'],
            'features' => [
                ['پروژه‌محور', 'از درس اول می‌سازی.'],
                ['تمرین فاصله‌دار', 'مرورهای برنامه‌ریزی‌شده علیه فراموشی.'],
                ['بازخورد منتور', 'هر هفته کارت را آدم‌ها بررسی می‌کنند.'],
            ],
            'stats' => [['۸۶٪', 'نرخ تکمیل دوره'], ['۲۴', 'مسیر شغلی'], ['+۹هزار', 'فارغ‌التحصیل']],
            'testimonial' => ['اولین دوره‌ای که تا آخرش رفتم.', 'ن. احمدی', 'دانشجو'],
            'cta' => ['شروع یادگیری', 'اولین ماژول رایگان است.', 'ثبت‌نام'],
            'nav' => ['دوره‌ها', 'تعرفه‌ها', 'درباره ما', 'تماس'],
            'about' => ['روش ما', 'درس‌های کوتاه، پروژه واقعی و بازخورد از فعالان همین صنف.'],
            'faq' => [
                ['دوره‌ها خودخوان هستند؟', 'بله — با جلسات زنده هفتگی منتور برای حفظ ریتم.'],
                ['گواهی پایان دوره دارید؟', 'بله، برای هر مسیر تکمیل‌شده.'],
            ],
            'footer' => '© ۲۰۲۶ {brand}. تمام حقوق محفوظ است.',
        ],
        'medical' => [
            'hero' => ['مراقبتی که با شنیدن شروع می‌شود', 'برنامه درمان مبتنی بر شواهد، بدون اصطلاحات پیچیده.'],
            'features' => [
                ['ویزیت همین هفته', 'رزرو آنلاین با زمان‌های واقعی.'],
                ['قیمت شفاف', 'قبل از هر خدمت، برآورد روشن.'],
                ['تیم ثابت', 'همان تیم مراقبت در تمام مسیر.'],
            ],
            'stats' => [['+۱۵', 'متخصص'], ['۴.۹', 'امتیاز بیماران'], ['+۲هزار', 'پذیرش سالانه']],
            'testimonial' => ['بالاخره کلینیکی که توضیح می‌دهد.', 'ف. حسینی', 'بیمار'],
            'cta' => ['رزرو ویزیت', 'پذیرش بیماران جدید.', 'رزرو ویزیت'],
            'nav' => ['خدمات', 'پزشکان', 'درباره ما', 'تماس'],
            'about' => ['کلینیک ما', 'تیمی کوچک از متخصص‌ها که همه‌چیز را ساده و شفاف توضیح می‌دهند.'],
            'faq' => [
                ['با بیمه قرارداد دارید؟', 'با همه بیمه‌های اصلی همکاری می‌کنیم.'],
                ['ویزیت را چطور رزرو کنم؟', 'آنلاین، با نوبت‌های همین هفته.'],
            ],
            'footer' => '© ۲۰۲۶ {brand}. تمام حقوق محفوظ است.',
        ],
        'realestate' => [
            'hero' => ['آدرسی که با زندگی‌ات جور است', 'خانه‌های منتخب با قیمت شفاف و بدون فشار فروش.'],
            'features' => [
                ['فهرست منتخب', 'هر ملک قبل از درج بازدید فنی می‌شود.'],
                ['اعداد شفاف', 'ریز هزینه‌ها از همان ابتدا.'],
                ['کارشناس محلی', 'مشاوری که همان محله زندگی می‌کند.'],
            ],
            'stats' => [['+۶۴۰', 'معامله موفق'], ['۲۱ روز', 'میانگین تحویل'], ['۴.۸', 'امتیاز خریداران']],
            'testimonial' => ['راحت‌ترین خرید عمرم.', 'ح. طالبی', 'صاحب‌خانه'],
            'cta' => ['دیدن خانه‌ها', 'هر هفته فهرست تازه.', 'دیدن خانه‌ها'],
            'nav' => ['فهرست املاک', 'خدمات', 'درباره ما', 'تماس'],
            'about' => ['رویکرد ما', 'شناخت محلی، اعداد شفاف و بدون هیچ فشاری برای خرید.'],
            'faq' => [
                ['از خریدار کارمزد می‌گیرید؟', 'نه — حق‌الزحمه ما از فروشنده است.'],
                ['برای وام کمک می‌کنید؟', 'شما را به مشاوران تأییدشده وام معرفی می‌کنیم.'],
            ],
            'footer' => '© ۲۰۲۶ {brand}. تمام حقوق محفوظ است.',
        ],
        'fitness' => [
            'hero' => ['قوی بودن یک مهارت است — تمرینش کن', 'برنامه مربی‌شده برای قدرت، تحرک و طول عمر.'],
            'features' => [
                ['برنامه شخصی', 'بر اساس برنامه روز و صدمات شما.'],
                ['اصلاح فرم', 'بازخورد ویدیویی روی هر ست سنگین.'],
                ['سنجش پیشرفت', 'قدرتی که نمودارش را می‌کشیم.'],
            ],
            'stats' => [['+۲.۱هزار', 'عضو'], ['۹۰٪', 'ماندگاری ۶ ماه'], ['۱۴', 'مربی']],
            'testimonial' => ['اولین باشگاهی که از آن برنگشتم.', 'ر. صادقی', 'عضو'],
            'cta' => ['شروع تمرین', 'جلسه اول رایگان.', 'عضو شو'],
            'nav' => ['برنامه‌ها', 'تعرفه‌ها', 'مربی‌ها', 'تماس'],
            'about' => ['باشگاه ما', 'مربی‌دار، برنامه‌دار و قابل سنجش — برای تازه‌کار و قهرمان.'],
            'faq' => [
                ['کاملاً تازه‌کارم، برای من مناسب است؟', 'بله. برنامه دقیقاً از همان‌جایی که هستید شروع می‌شود.'],
                ['می‌توانم عضویت را مسدود کنم؟', 'هر ماه، بدون هزینه.'],
            ],
            'footer' => '© ۲۰۲۶ {brand}. تمام حقوق محفوظ است.',
        ],
        'music' => [
            'hero' => ['صدایی که فضا را جابه‌جا می‌کند', 'اجراهای زنده، آلبوم تازه و روایت‌های استودیو.'],
            'features' => [
                ['آلبوم تازه', 'هشت قطعه ضبط‌شده روی تِیپ.'],
                ['تاریخ‌های زنده', 'تور دوازده شهر.'],
                ['از دل استودیو', 'یادداشت‌های هفتگی از پشت میکسر.'],
            ],
            'stats' => [['۳', 'آلبوم'], ['+۱۲۰هزار', 'شنونده ماهانه'], ['۴۲', 'اجرا']],
            'testimonial' => ['کنسرت‌شان تجربه‌ای متفاوت است.', 'م. زارع', 'برگزارکننده'],
            'cta' => ['همین حالا گوش کن', 'روی همه پلتفرم‌ها.', 'گوش دادن'],
            'nav' => ['آهنگ‌ها', 'کنسرت‌ها', 'درباره ما', 'تماس'],
            'about' => ['گروه ما', 'سه دوست، یک دستگاه تِیپ و اتاقی پر از آمپلی‌فایر.'],
            'faq' => [
                ['کجا می‌توانم گوش کنم؟', 'روی همه پلتفرم‌های استریم معتبر.'],
                ['کنسرت خصوصی هم دارید؟', 'گاهی — از فرم تماس استفاده کنید.'],
            ],
            'footer' => '© ۲۰۲۶ {brand}. تمام حقوق محفوظ است.',
        ],
        'news' => [
            'hero' => ['روایتگری با ستون فقرات', 'روزنامه‌نگاری مستقل، منابع عمیق، بدون حاشیه.'],
            'features' => [
                ['گزارش میدانی', 'از صحنه، نه از خبرگزاری.'],
                ['ممتاز از خواننده', 'بدون تبلیغ، بدون کارفرما.'],
                ['خلاصه روز', 'پنج دقیقه‌ای که صبحت را محترم می‌شمارد.'],
            ],
            'stats' => [['+۳۱هزار', 'مشترک'], ['+۱۹۰', 'گزارش تحقیقی'], ['۱۲', 'جایزه']],
            'testimonial' => ['تنها خبرنامه‌ای که هیچ‌وقت نمی‌پرم.', 'ت. مرادی', 'خواننده'],
            'cta' => ['مشترک شو', 'از روزنامه‌نگاری مستقل حمایت کن.', 'مشترک شو'],
            'nav' => ['تازه‌ها', 'بخش‌ها', 'درباره ما', 'تماس'],
            'about' => ['تحریریه ما', 'تأمین‌شده از سوی خواننده‌ها؛ مستقل و فقط در برابر شما پاسخگو.'],
            'faq' => [
                ['تحریریه بدون تبلیغ است؟', 'کاملاً — هر گزارش با حمایت خواننده‌ها تأمین می‌شود.'],
                ['هر چند وقت منتشر می‌کنید؟', 'خلاصه روزانه به‌علاوه گزارش‌های هفتگی.'],
            ],
            'footer' => '© ۲۰۲۶ {brand}. تمام حقوق محفوظ است.',
        ],
        'personal' => [
            'hero' => ['سلام، خوش آمدی', 'گوشه‌ای کوچک برای کارها، یادداشت‌ها و آزمایش‌های من.'],
            'features' => [
                ['الان', 'چه چیزی می‌سازم.'],
                ['نوشته‌ها', 'جستارهایی درباره مهارت و تمرکز.'],
                ['ارائه‌ها', 'اسلایدها و ویدیوها.'],
            ],
            'stats' => [['۸', 'سال ساخت'], ['+۶۰', 'جستار'], ['∞', 'کنجکاوی']],
            'testimonial' => ['از واضح‌ترین نویسنده‌های وب.', 'ک. آزاد', 'خواننده'],
            'cta' => ['سلام بگو', 'ایمیل من همیشه باز است.', 'سلام بگو'],
            'nav' => ['کارها', 'نوشته‌ها', 'درباره من', 'تماس'],
            'about' => ['درباره من', 'طراح، نویسنده و گاهی سخنران — هر جا قهوه خوب باشد.'],
            'faq' => [
                ['برای سخنرانی در دسترس هستید؟', 'بله، چند بار در سال.'],
                ['چطور می‌توانم پیام بدهم؟', 'ایمیل — کمتر از یک روز جواب می‌دهم.'],
            ],
            'footer' => '© ۲۰۲۶ {brand}. تمام حقوق محفوظ است.',
        ],
    ];

    /**
     * Callable form so the corpus can be used as a pipeline step.
     *
     * @return array{hero: list<string>, features: list<list<string>>, stats: list<list<string>>, testimonial: list<string>, cta: list<string>, nav: list<string>, about: list<string>, faq: list<list<string>>, footer: string}
     */
    public function __invoke(string $industry, string $language, string $brand): array
    {
        return $this->copy($industry, $language, $brand);
    }

    /**
     * Return the copy set for an industry + language. Unknown industries
     * (and unknown languages) fall back to the SaaS set — never fail.
     *
     * @return array{hero: list<string>, features: list<list<string>>, stats: list<list<string>>, testimonial: list<string>, cta: list<string>, nav: list<string>, about: list<string>, faq: list<list<string>>, footer: string}
     */
    public function copy(string $industry, string $language, string $brand): array
    {
        $corpus = $language === 'fa' ? self::COPY_FA : self::COPY_EN;
        $set = $corpus[$industry] ?? $corpus['saas'];

        if ($brand !== '') {
            array_walk_recursive($set, function (mixed &$value) use ($brand): void {
                if (is_string($value)) {
                    $value = str_replace('{brand}', $brand, $value);
                }
            });
        }

        return $set;
    }
}
