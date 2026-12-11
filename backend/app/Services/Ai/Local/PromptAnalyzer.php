<?php

namespace App\Services\Ai\Local;

/**
 * Stage 1-2 of the local pipeline: real intent + requirement extraction from
 * natural language (English and Persian). Zero external calls.
 */
final class PromptAnalyzer
{
    /**
     * Industry lexicon — English + Persian keywords per industry.
     *
     * @var array<string, list<string>>
     */
    private const INDUSTRY_KEYWORDS = [
        'restaurant' => ['restaurant', 'cafe', 'café', 'coffee', 'bakery', 'bistro', 'diner', 'food', 'menu', 'sushi', 'pizza', 'رستوران', 'کافه', 'قهوه', 'نانوایی', 'غذا', 'منو', 'بیسترو', 'سوشی'],
        'shop' => ['shop', 'store', 'ecommerce', 'e-commerce', 'boutique', 'cart', 'products', 'fashion', 'فروشگاه', 'خرید', 'محصول', 'فروش آنلاین', 'بوتیک', 'مد و پوشاک'],
        'portfolio' => ['portfolio', 'designer', 'photographer', 'photography', 'artist', 'showcase', 'freelance', 'نمونه کار', 'نمونه‌کار', 'رزومه', 'عکاس', 'طراح', 'هنرمند'],
        'agency' => ['agency', 'marketing', 'branding', 'studio', 'campaign', 'seo', 'آژانس', 'مارکتینگ', 'تبلیغات', 'استودیو', 'برندینگ'],
        'saas' => ['saas', 'software', 'startup', 'app', 'platform', 'dashboard', 'b2b', 'analytics', 'tool', 'نرم افزار', 'نرم‌افزار', 'استارتاپ', 'سس', 'پلتفرم', 'اپلیکیشن', 'داشبورد'],
        'education' => ['education', 'school', 'course', 'academy', 'learning', 'university', 'tutor', 'training institute', 'آموزش', 'دوره', 'مدرسه', 'دانشگاه', 'آموزشگاه', 'کلاس'],
        'medical' => ['medical', 'clinic', 'doctor', 'dentist', 'health', 'hospital', 'therapy', 'پزشک', 'کلینیک', 'درمان', 'دندانپزشک', 'بیمارستان', 'سلامت', 'پزشکی'],
        'realestate' => ['real estate', 'real estate', 'realestate', 'property', 'realty', 'homes', 'apartments', 'املاک', 'مسکن', 'ملک', 'مشاور املاک', 'آپارتمان'],
        'fitness' => ['fitness', 'gym', 'yoga', 'workout', 'personal trainer', 'crossfit', 'باشگاه', 'تناسب', 'ورزش', 'یوگا', 'تمرین', 'بدنسازی'],
        'music' => ['music', 'band', 'label', 'album', 'dj', 'concert', 'recording', 'موزیک', 'موسیقی', 'کنسرت', 'آلبوم', 'گروه موسیقی', 'آهنگ'],
        'news' => ['news', 'magazine', 'journal', 'press', 'editorial site', 'newspaper', 'اخبار', 'روزنامه', 'مجله', 'خبر'],
        'personal' => ['personal site', 'personal website', 'coach', 'consultant', 'cv site', 'personal', 'شخصی', 'مشاور', 'کوچ', 'صفحه شخصی'],
    ];

    /**
     * Style direction synonyms (docs/DESIGN-UNIVERSE.json style names).
     *
     * @var array<string, list<string>>
     */
    private const STYLE_KEYWORDS = [
        'futuristic' => ['futuristic', 'future', 'sci-fi', 'scifi', 'cinematic', 'neon', 'cyber', 'space', 'آینده', 'فضایی', 'سینمایی', 'نئون', 'سایبر'],
        'luxury' => ['luxury', 'luxurious', 'elegant', 'premium', 'high-end', 'upscale', 'لوکس', 'لاکچری', 'شیک', 'گران', 'پریمیوم'],
        'minimal' => ['minimal', 'minimalist', 'clean', 'simple', 'مینیمال', 'ساده', 'تمیز'],
        'editorial' => ['editorial', 'magazine', 'typographic', 'journal-like', 'ادیتوریال', 'مجله‌ای'],
        'brutalist' => ['brutalist', 'brutal', 'raw', 'unfinished', 'بروتال', 'خام'],
        'neobrutalism' => ['neobrutalism', 'neo-brutalism', 'neobrutalist', 'نئوبروتالیسم', 'نئو بروتال'],
        'glassmorphism' => ['glassmorphism', 'glass', 'frosted', 'translucent', 'شیشه‌ای', 'شیشه ای', 'گلس'],
        'corporate' => ['corporate', 'professional', 'business-like', 'enterprise', 'شرکتی', 'رسمی', 'سازمانی'],
        'creative' => ['creative', 'playful', 'colorful', 'artistic', 'خلاق', 'پرانرژی', 'رنگارنگ', 'هنری'],
        'experimental' => ['experimental', 'avant-garde', 'weird', 'آزمایشی', 'آوانگارد'],
        'immersive3d' => ['3d', 'immersive', 'spatial', 'parallax', 'سه بعدی', 'سه‌بعدی', 'غوطه‌ور'],
        'retrofuture' => ['retro', 'retrofuture', 'retro-futuristic', 'retrowave', 'synthwave', 'رترو', 'رترو فیوچر'],
    ];

    /**
     * Section wishlist keywords.
     *
     * @var array<string, list<string>>
     */
    private const SECTION_KEYWORDS = [
        'pricing' => ['pricing', 'price', 'plans', 'tiers', 'قیمت', 'تعرفه', 'پلن', 'پلن‌ها', 'تعرفه‌ها'],
        'faq' => ['faq', 'questions', 'سوالات متداول', 'سوالات', 'پرسش'],
        'gallery' => ['gallery', 'photos', 'images', 'گالری', 'تصاویر', 'عکس'],
        'blog' => ['blog', 'articles', 'posts', 'وبلاگ', 'مقالات', 'یادداشت'],
        'contact' => ['contact', 'contact form', 'تماس', 'فرم تماس', 'ارتباط با ما'],
        'team' => ['team', 'members', 'staff', 'تیم', 'اعضا', 'کارمندان'],
        'about' => ['about', 'about us', 'درباره ما', 'درباره'],
        'video' => ['video', 'showreel', 'ویدیو', 'ویدئو', 'نماهنگ'],
        'testimonials' => ['testimonials', 'reviews', 'نظرات مشتریان', 'نظرات'],
    ];

    private const TONE_PREMIUM = ['premium', 'luxury', 'elegant', 'upscale', 'high-end', 'پریمیوم', 'لوکس', 'شیک'];
    private const TONE_PLAYFUL = ['fun', 'playful', 'quirky', 'colorful', 'فان', 'شاد', 'پرانرژی'];
    private const TONE_BOLD = ['bold', 'loud', 'statement', 'جسورانه', 'پرقدرت'];

    /**
     * Detect Persian by Unicode range (docs/AI-ORCHESTRATION.md stage `intent`).
     */
    public function detectLanguage(string $prompt): string
    {
        return preg_match('/[\x{0600}-\x{06FF}]/u', $prompt) === 1 ? 'fa' : 'en';
    }

    /**
     * Full requirement extraction.
     *
     * @return array{brand: ?string, industry: string, tone: string, sections: list<string>, style: ?string, detected_language: string}
     */
    public function analyze(string $prompt, string $mode, string $language): array
    {
        return [
            'brand' => $this->extractBrand($prompt),
            'industry' => $this->detectIndustry($prompt),
            'tone' => $this->detectTone($prompt),
            'sections' => $this->detectSections($prompt),
            'style' => $this->detectStyle($prompt),
            'detected_language' => $this->detectLanguage($prompt),
        ];
    }

    /**
     * Brand extraction: quoted text, «…», "به نام X", "called/named X", "for X".
     */
    public function extractBrand(string $prompt): ?string
    {
        $patterns = [
            "/[\"“”'«]([^\"“”'»]{2,40})[\"“”'»]/u",
            '/به نام\s+([^.,!?؛،\n]{2,40})/u',
            '/\b(?:called|named)\s+([A-Za-z0-9][A-Za-z0-9\-\s&\.]{1,39})/i',
            '/\bfor\s+((?:[A-Z][A-Za-z0-9]*)(?:[\s\-\&][A-Z][A-Za-z0-9]*){0,2})/u',
        ];

        foreach ($patterns as $pattern) {
            if (preg_match($pattern, $prompt, $matches) === 1) {
                $brand = $this->trimBrand((string) $matches[1]);

                if ($brand !== '') {
                    return $brand;
                }
            }
        }

        return null;
    }

    private function detectIndustry(string $prompt): string
    {
        $haystack = mb_strtolower($prompt);
        $best = 'saas';
        $bestScore = 0;

        foreach (self::INDUSTRY_KEYWORDS as $industry => $keywords) {
            $score = 0;
            foreach ($keywords as $keyword) {
                if (mb_strpos($haystack, mb_strtolower($keyword)) !== false) {
                    $score++;
                }
            }

            if ($score > $bestScore) {
                $bestScore = $score;
                $best = $industry;
            }
        }

        return in_array($best, DesignRegistry::INDUSTRIES, true) ? $best : 'saas';
    }

    private function detectTone(string $prompt): string
    {
        $haystack = mb_strtolower($prompt);

        foreach (self::TONE_PREMIUM as $word) {
            if (mb_strpos($haystack, mb_strtolower($word)) !== false) {
                return 'premium';
            }
        }
        foreach (self::TONE_PLAYFUL as $word) {
            if (mb_strpos($haystack, mb_strtolower($word)) !== false) {
                return 'playful';
            }
        }
        foreach (self::TONE_BOLD as $word) {
            if (mb_strpos($haystack, mb_strtolower($word)) !== false) {
                return 'bold';
            }
        }

        return 'confident';
    }

    /**
     * @return list<string>
     */
    private function detectSections(string $prompt): array
    {
        $haystack = mb_strtolower($prompt);
        $sections = [];

        foreach (self::SECTION_KEYWORDS as $section => $keywords) {
            foreach ($keywords as $keyword) {
                if (mb_strpos($haystack, mb_strtolower($keyword)) !== false) {
                    $sections[] = $section;
                    break;
                }
            }
        }

        return array_values(array_unique($sections));
    }

    private function detectStyle(string $prompt): ?string
    {
        $haystack = mb_strtolower($prompt);
        $best = null;
        $bestScore = 0;

        foreach (self::STYLE_KEYWORDS as $style => $keywords) {
            $score = 0;
            foreach ($keywords as $keyword) {
                if (mb_strpos($haystack, mb_strtolower($keyword)) !== false) {
                    $score++;
                }
            }

            if ($score > $bestScore) {
                $bestScore = $score;
                $best = $style;
            }
        }

        return $best !== null && isset(DesignRegistry::STYLE_DIRECTIONS[$best]) ? $best : null;
    }

    private function trimBrand(string $brand): string
    {
        $stopWords = ['website', 'web site', 'site', 'landing', 'page', 'وبسایت', 'وب سایت', 'سایت', 'برای', 'with', 'با'];

        $brand = preg_replace('/\s+/', ' ', trim($brand)) ?? '';
        $lower = mb_strtolower($brand);

        foreach ($stopWords as $stop) {
            $position = mb_strpos($lower, mb_strtolower($stop));
            if ($position !== false && $position > 0) {
                $brand = mb_substr($brand, 0, $position);
                $lower = mb_strtolower($brand);
            }
        }

        // NOTE: PHP's trim() is byte-based — a multibyte charlist (،؛“”) would
        // strip the leading byte of Persian letters at the string edge and
        // produce malformed UTF-8. Use a Unicode-aware boundary strip instead.
        return (string) preg_replace('/^[\p{Zs}\p{C}\p{P}\p{S}]+|[\p{Zs}\p{C}\p{P}\p{S}]+$/u', '', $brand);
    }
}
