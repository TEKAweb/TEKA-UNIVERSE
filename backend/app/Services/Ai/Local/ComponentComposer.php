<?php

namespace App\Services\Ai\Local;

/**
 * Stage 5 of the local pipeline: composes every block type with real,
 * industry-aware props. The output feeds ManifestAssembler and must keep the
 * exact props shapes the frontend renderer understands
 * (frontend/src/lib/manifest.ts + engine/generator.ts parity).
 *
 * @phpstan-type ComposedBlock array{type: string, props: array<string, mixed>}
 */
final class ComponentComposer
{
    public function __construct(private readonly CopyWriter $copyWriter)
    {
    }

    /**
     * @param  array<string, mixed>  $intent  {industry, language, tone, direction, sections, style_direction, brand?}
     * @return array<string, ComposedBlock>  keyed by block type: nav, hero, logos, features, stats,
     *                                       testimonials, cta, about, gallery, pricing, faq, team,
     *                                       bloglist, contact, video, footer
     */
    public function compose(array $intent, string $brand): array
    {
        $industry = is_string($intent['industry'] ?? null) && $intent['industry'] !== '' ? $intent['industry'] : 'saas';
        $language = ($intent['language'] ?? 'en') === 'fa' ? 'fa' : 'en';
        $sections = is_array($intent['sections'] ?? null) ? array_values(array_map('strval', $intent['sections'])) : [];
        $fa = $language === 'fa';

        $copy = $this->copyWriter->copy($industry, $language, $brand);

        $blocks = [
            'nav' => [
                'type' => 'nav',
                'props' => [
                    'headline' => $brand,
                    'links' => $this->navLinks($copy['nav'], $sections),
                    'cta' => $copy['cta'][2],
                ],
            ],
            'hero' => [
                'type' => 'hero',
                'props' => [
                    'eyebrow' => $fa ? 'تازه' : 'New',
                    'headline' => $copy['hero'][0],
                    'subline' => $copy['hero'][1],
                    'cta' => $copy['cta'][0],
                    'ctaSecondary' => $fa ? 'بیشتر بدانید' : 'Learn more',
                    'layout' => 'center',
                ],
            ],
            'logos' => [
                'type' => 'logos',
                'props' => [
                    'headline' => $fa ? 'مورد اعتماد' : 'Trusted by',
                    'items' => array_map(
                        static fn (string $title): array => ['title' => $title],
                        ['Nova', 'Orbit', 'Kite', 'Atlas', 'Prism'],
                    ),
                ],
            ],
            'features' => [
                'type' => 'features',
                'props' => [
                    'eyebrow' => $fa ? 'چرا ما' : 'Why us',
                    'headline' => $fa ? 'همه‌چیز در یک‌جا' : 'Everything you need',
                    'items' => array_map(
                        static fn (array $pair): array => ['title' => $pair[0], 'description' => $pair[1]],
                        $copy['features'],
                    ),
                ],
            ],
            'stats' => [
                'type' => 'stats',
                'props' => [
                    'items' => array_map(
                        static fn (array $pair): array => ['value' => $pair[0], 'label' => $pair[1]],
                        $copy['stats'],
                    ),
                ],
            ],
            'testimonials' => [
                'type' => 'testimonials',
                'props' => [
                    'headline' => $fa ? 'حرف مشتری‌ها' : 'Loved by teams',
                    'items' => [[
                        'quote' => $copy['testimonial'][0],
                        'author' => $copy['testimonial'][1],
                        'role' => $copy['testimonial'][2],
                    ]],
                ],
            ],
            'cta' => [
                'type' => 'cta',
                'props' => [
                    'headline' => $copy['cta'][0],
                    'subline' => $copy['cta'][1],
                    'cta' => $fa ? 'شروع کنید' : 'Get started',
                ],
            ],
            'about' => [
                'type' => 'about',
                'props' => [
                    'eyebrow' => $fa ? 'درباره' : 'About',
                    'headline' => $copy['about'][0],
                    'subline' => $copy['about'][1],
                    'items' => $fa
                        ? [
                            ['title' => 'ماموریت', 'description' => 'کیفیت قبل از سرعت.'],
                            ['title' => 'رویکرد', 'description' => 'کوچک، شفاف، مصمم.'],
                        ]
                        : [
                            ['title' => 'Mission', 'description' => 'Quality before speed.'],
                            ['title' => 'Approach', 'description' => 'Small, transparent, relentless.'],
                        ],
                ],
            ],
            'gallery' => [
                'type' => 'gallery',
                'props' => [
                    'headline' => $fa ? 'نمونه کارها' : 'Selected work',
                    'items' => $this->galleryItems($industry, $fa),
                ],
            ],
            'pricing' => [
                'type' => 'pricing',
                'props' => [
                    'headline' => $fa ? 'تعرفه‌های ساده' : 'Simple pricing',
                    'tiers' => $this->pricingTiers($fa),
                ],
            ],
            'faq' => [
                'type' => 'faq',
                'props' => [
                    'headline' => $fa ? 'سوالات متداول' : 'Questions',
                    'items' => array_map(
                        static fn (array $pair): array => ['question' => $pair[0], 'answer' => $pair[1]],
                        $copy['faq'],
                    ),
                ],
            ],
            'team' => [
                'type' => 'team',
                'props' => [
                    'headline' => $fa ? 'آدم‌ها' : 'The people',
                    'items' => $this->teamItems($industry, $fa),
                ],
            ],
            'bloglist' => [
                'type' => 'bloglist',
                'props' => [
                    'headline' => $fa ? 'تازه‌ترین نوشته‌ها' : 'Latest writing',
                    'items' => $fa
                        ? [
                            ['title' => 'یادداشتی درباره مهارت', 'category' => 'یادداشت'],
                            ['title' => 'راهنمای عملی عرضه محصول', 'category' => 'راهنما'],
                        ]
                        : [
                            ['title' => 'Notes on craft', 'category' => 'Notes'],
                            ['title' => 'A practical guide to shipping', 'category' => 'Guide'],
                        ],
                ],
            ],
            'contact' => [
                'type' => 'contact',
                'props' => [
                    'headline' => $fa ? 'در تماس باشیم' : 'Say hello',
                    'subline' => $fa ? 'کمتر از یک روز پاسخ می‌دهیم.' : 'We answer within a day.',
                    'cta' => $fa ? 'ارسال' : 'Send',
                ],
            ],
            'video' => [
                'type' => 'video',
                'props' => [
                    'headline' => $fa ? 'حرکتش را ببینید' : 'See it in motion',
                    'subline' => $fa ? 'تور ۹۰ ثانیه‌ای.' : 'A 90-second tour.',
                    'badge' => $fa ? '▶ پخش' : '▶ Play',
                ],
            ],
            'footer' => [
                'type' => 'footer',
                'props' => [
                    'headline' => $brand,
                    'links' => [
                        ['label' => $fa ? 'حریم خصوصی' : 'Privacy', 'href' => '#'],
                        ['label' => $fa ? 'شرایط' : 'Terms', 'href' => '#'],
                    ],
                    'subline' => $fa
                        ? '© ۲۰۲۶ {brand}. تمام حقوق محفوظ است.'
                        : '© 2026 {brand}. All rights reserved.',
                ],
            ],
        ];

        return $this->interpolateBrand($blocks, $brand);
    }

    /**
     * Nav labels from the industry corpus mapped onto anchors of actually
     * planned blocks (frontend navLinksFor parity): first label anchors to
     * features, the last to contact, the middle ones to pricing/about/blog
     * when those sections are planned.
     *
     * @param  list<string>  $labels
     * @param  list<string>  $sections
     * @return list<array{label: string, href: string}>
     */
    private function navLinks(array $labels, array $sections): array
    {
        $labels = array_values($labels);
        $count = count($labels);

        if ($count === 0) {
            return [];
        }

        $anchors = ['#features'];
        if (in_array('pricing', $sections, true)) {
            $anchors[] = '#pricing';
        }
        if (in_array('about', $sections, true)) {
            $anchors[] = '#about';
        }
        if (in_array('bloglist', $sections, true) || in_array('blog', $sections, true)) {
            $anchors[] = '#blog';
        }
        $anchors[] = '#contact';

        $total = count($anchors);
        $links = [];

        foreach ($anchors as $index => $anchor) {
            $labelIndex = $total > 1 ? (int) floor($index * ($count - 1) / ($total - 1)) : 0;
            $links[] = [
                'label' => $labels[min($labelIndex, $count - 1)],
                'href' => $anchor,
            ];
        }

        return $links;
    }

    /**
     * @return list<array{name: string, price: string, period: string, features: list<string>, highlighted: bool}>
     */
    private function pricingTiers(bool $fa): array
    {
        if ($fa) {
            return [
                ['name' => 'پایه', 'price' => 'رایگان', 'period' => '/ماه', 'features' => ['۱ پروژه', 'پشتیبانی ایمیلی'], 'highlighted' => false],
                ['name' => 'حرفه‌ای', 'price' => '۲۹۰', 'period' => '/ماه', 'features' => ['۱۰ پروژه', 'پشتیبانی سریع', 'دامنه اختصاصی'], 'highlighted' => true],
                ['name' => 'تیمی', 'price' => '۷۹۰', 'period' => '/ماه', 'features' => ['پروژه نامحدود', 'ورود یکپارچه', 'گزارش حسابرسی'], 'highlighted' => false],
            ];
        }

        return [
            ['name' => 'Starter', 'price' => '$9', 'period' => '/mo', 'features' => ['1 project', 'Email support'], 'highlighted' => false],
            ['name' => 'Pro', 'price' => '$29', 'period' => '/mo', 'features' => ['10 projects', 'Priority support', 'Custom domain'], 'highlighted' => true],
            ['name' => 'Team', 'price' => '$79', 'period' => '/mo', 'features' => ['Unlimited projects', 'SSO login', 'Audit logs'], 'highlighted' => false],
        ];
    }

    /**
     * @return list<array{title: string, category: string}>
     */
    private function galleryItems(string $industry, bool $fa): array
    {
        $en = [
            'saas' => [['Integrations', 'Platform'], ['Analytics', 'Platform'], ['Automation', 'Platform']],
            'restaurant' => [['Tasting menu', 'Experience'], ['Private dining', 'Experience'], ['Chef\'s table', 'Experience']],
            'portfolio' => [['Project one', 'Branding'], ['Project two', 'Product'], ['Project three', 'Web']],
            'agency' => [['Campaign: Nova', 'Campaign'], ['Identity: Orbit', 'Identity'], ['Growth: Kite', 'Growth']],
            'shop' => [['The Everyday Tote', 'Best seller'], ['The Linen Shirt', 'New'], ['The Ceramic Mug', 'Best seller']],
            'education' => [['UX Fundamentals', 'Course'], ['Data Basics', 'Course'], ['Public Speaking', 'Workshop']],
            'medical' => [['Annual check-up', 'Service'], ['Dental care', 'Service'], ['Physiotherapy', 'Service']],
            'realestate' => [['Garden villa', 'For sale'], ['City loft', 'For sale'], ['Family home', 'For sale']],
            'fitness' => [['Strength 101', 'Program'], ['Mobility', 'Program'], ['Endurance', 'Program']],
            'music' => [['Album: Night Drive', 'Release'], ['Live session', 'Show'], ['Studio diary', 'Notes']],
            'news' => [['The housing files', 'Investigation'], ['City report', 'Report'], ['A data story', 'Data']],
            'personal' => [['Now', 'Notes'], ['Essays', 'Writing'], ['Talks', 'Talks']],
        ];

        $faMap = [
            'saas' => [['یکپارچه‌سازی‌ها', 'پلتفرم'], ['تحلیل داده', 'پلتفرم'], ['اتوماسیون', 'پلتفرم']],
            'restaurant' => [['منوی تست', 'تجربه'], ['شب اختصاصی', 'تجربه'], ['میز سرآشپز', 'تجربه']],
            'portfolio' => [['پروژه یک', 'برند'], ['پروژه دو', 'محصول'], ['پروژه سه', 'وب']],
            'agency' => [['کمپین نوا', 'کمپین'], ['هویت اوربیت', 'هویت'], ['رشد کایت', 'رشد']],
            'shop' => [['توت روزمره', 'پرفروش'], ['پیراهن کتان', 'جدید'], ['ماگ سرامیکی', 'پرفروش']],
            'education' => [['اصول تجربه کاربری', 'دوره'], ['مبانی داده', 'دوره'], ['سخنوری عمومی', 'کارگاه']],
            'medical' => [['چکاپ سالانه', 'خدمت'], ['مراقبت دندان', 'خدمت'], ['فیزیوتراپی', 'خدمت']],
            'realestate' => [['ویلای باغی', 'فروش'], ['آپارتمان مدرن', 'فروش'], ['خانه خانوادگی', 'فروش']],
            'fitness' => [['قدرت ۱۰۱', 'برنامه'], ['تحرک', 'برنامه'], ['استقامت', 'برنامه']],
            'music' => [['آلبوم: رانندگی شبانه', 'انتشار'], ['اجرای زنده', 'اجرا'], ['دفترچه استودیو', 'یادداشت']],
            'news' => [['پرونده مسکن', 'تحقیق'], ['گزارش شهر', 'گزارش'], ['روایت داده', 'داده‌نگاری']],
            'personal' => [['الان', 'یادداشت'], ['جستارها', 'نوشته'], ['ارائه‌ها', 'سخنرانی']],
        ];

        $map = $fa ? $faMap : $en;

        return $map[$industry] ?? $map['saas'];
    }

    /**
     * @return list<array{title: string, role: string}>
     */
    private function teamItems(string $industry, bool $fa): array
    {
        $rolesEn = [
            'saas' => ['Founder & CEO', 'Staff Engineer', 'Product Designer'],
            'restaurant' => ['Head Chef', 'Sous Chef', 'Front of House'],
            'portfolio' => ['Designer', 'Photographer', 'Studio Manager'],
            'agency' => ['Strategy Director', 'Creative Director', 'Executive Producer'],
            'shop' => ['Founder', 'Head of Buying', 'Customer Care'],
            'education' => ['Lead Instructor', 'Mentor', 'Program Coordinator'],
            'medical' => ['General Practitioner', 'Dentist', 'Physiotherapist'],
            'realestate' => ['Principal Broker', 'Buying Agent', 'Listing Manager'],
            'fitness' => ['Head Coach', 'Strength Coach', 'Mobility Coach'],
            'music' => ['Vocals & Guitar', 'Bass', 'Drums'],
            'news' => ['Editor-in-Chief', 'Senior Reporter', 'Data Journalist'],
            'personal' => ['Host', 'Collaborator', 'Producer'],
        ];

        $rolesFa = [
            'saas' => ['بنیان‌گذار و مدیرعامل', 'مهندس ارشد', 'طراح محصول'],
            'restaurant' => ['سرآشپز', 'سوآشپز', 'مدیر پذیرایی'],
            'portfolio' => ['طراح', 'عکاس', 'مدیر استودیو'],
            'agency' => ['مدیر استراتژی', 'مدیر خلاقیت', 'تهیه‌کننده ارشد'],
            'shop' => ['بنیان‌گذار', 'مدیر خرید', 'پشتیبانی مشتری'],
            'education' => ['مدرس اصلی', 'منتور', 'هماهنگ‌کننده دوره'],
            'medical' => ['پزشک عمومی', 'دندانپزشک', 'فیزیوتراپیست'],
            'realestate' => ['مشاور ارشد املاک', 'کارشناس خرید', 'مدیر فروش'],
            'fitness' => ['مربی اصلی', 'مربی قدرت', 'مربی تحرک'],
            'music' => ['خواننده و گیتار', 'نوازنده بیس', 'درامز'],
            'news' => ['سردبیر', 'گزارشگر ارشد', 'روزنامه‌نگار داده'],
            'personal' => ['میزبان', 'همکار', 'تهیه‌کننده'],
        ];

        $names = $fa
            ? ['آرش کریمی', 'مریم توکلی', 'سینا نصیری']
            : ['A. Karimi', 'M. Tavakoli', 'S. Nasiri'];

        $roles = ($fa ? $rolesFa : $rolesEn)[$industry] ?? ($fa ? $rolesFa : $rolesEn)['saas'];

        $items = [];
        foreach ($names as $index => $name) {
            $items[] = ['title' => $name, 'role' => $roles[$index] ?? $roles[0]];
        }

        return $items;
    }

    /**
     * Defensive brand interpolation across every string leaf of the props.
     *
     * @param  array<string, array{type: string, props: array<string, mixed>}>  $blocks
     * @return array<string, array{type: string, props: array<string, mixed>}>
     */
    private function interpolateBrand(array $blocks, string $brand): array
    {
        if ($brand !== '') {
            array_walk_recursive($blocks, function (mixed &$value) use ($brand): void {
                if (is_string($value)) {
                    $value = str_replace('{brand}', $brand, $value);
                }
            });
        }

        return $blocks;
    }
}
