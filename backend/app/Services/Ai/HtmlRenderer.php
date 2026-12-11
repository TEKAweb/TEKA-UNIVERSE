<?php

namespace App\Services\Ai;

/**
 * Renders a manifest page as a complete, standalone HTML document — the
 * artifact written to the previews disk (served with a strict CSP, so the
 * output is static: no JavaScript, all dynamic values escaped). Consumed by
 * App\Services\Projects\PreviewPublisher.
 */
final class HtmlRenderer
{
    private const FONT_WEIGHTS = '400;600;700';

    /**
     * @param  array<string, mixed>  $manifest
     */
    public function render(array $manifest, string $language = 'en'): string
    {
        $theme = is_array($manifest['theme'] ?? null) ? $manifest['theme'] : [];
        $palette = is_array($theme['palette'] ?? null) ? $theme['palette'] : [];
        $fonts = is_array($theme['fonts'] ?? null) ? $theme['fonts'] : [];

        $bg = $this->color($palette['bg'] ?? null, '#08090F');
        $surface = $this->color($palette['surface'] ?? null, '#101321');
        $text = $this->color($palette['text'] ?? null, '#F5F5FA');
        $muted = $this->color($palette['muted'] ?? null, '#A7A2BC');
        $accent = $this->color($palette['accent'] ?? null, '#8657FF');
        $accent2 = $this->color($palette['accent2'] ?? null, '#4B9DFF');
        $mode = ($palette['mode'] ?? $theme['mode'] ?? 'dark') === 'light' ? 'light' : 'dark';
        $radius = (int) ($theme['radius'] ?? 16);
        $displayFont = $this->str($fonts['display'] ?? 'Space Grotesk');
        $bodyFont = $this->str($fonts['body'] ?? 'Inter');

        $pages = is_array($manifest['pages'] ?? null) ? $manifest['pages'] : [];
        $page = is_array($pages[0] ?? null) ? $pages[0] : [];
        $pageName = $this->str($page['name'] ?? '') !== '' ? $this->str($page['name']) : 'Home';
        $blocks = is_array($page['blocks'] ?? null) ? $page['blocks'] : [];

        $dir = ($language === 'fa' || ($theme['dir'] ?? '') === 'rtl') ? 'rtl' : 'ltr';
        $lang = $this->esc($language !== '' ? $language : 'en');

        $body = '';
        foreach ($blocks as $block) {
            if (is_array($block)) {
                $body .= $this->renderBlock($block);
            }
        }

        return '<!DOCTYPE html>'."\n"
            .'<html lang="'.$lang.'" dir="'.$dir.'">'."\n"
            .'<head>'."\n"
            .'<meta charset="utf-8">'."\n"
            .'<meta name="viewport" content="width=device-width, initial-scale=1">'."\n"
            .'<title>'.$this->esc($pageName).'</title>'."\n"
            .$this->fontLink($displayFont, $bodyFont)
            .'<style>'.$this->css($bg, $surface, $text, $muted, $accent, $accent2, $mode, $radius, $displayFont, $bodyFont).'</style>'."\n"
            .'</head>'."\n"
            .'<body>'."\n".$body.'</body>'."\n"
            .'</html>';
    }

    /**
     * @param  array<string, mixed>  $block
     */
    private function renderBlock(array $block): string
    {
        $type = $this->str($block['type'] ?? 'unknown');
        $props = is_array($block['props'] ?? null) ? $block['props'] : [];

        return match ($type) {
            'nav' => $this->nav($props),
            'hero' => $this->hero($props),
            'logos' => $this->logos($props),
            'features' => $this->features($props),
            'stats' => $this->stats($props),
            'testimonials' => $this->testimonials($props),
            'cta' => $this->cta($props),
            'about' => $this->about($props),
            'gallery' => $this->gallery($props),
            'pricing' => $this->pricing($props),
            'faq' => $this->faq($props),
            'team', 'bloglist' => $this->genericItems($props),
            'video' => $this->video($props),
            'contact' => $this->contact($props),
            'footer' => $this->footer($props),
            default => $this->genericItems($props),
        };
    }

    // ------------------------------------------------------------------
    // Block renderers (all values escaped)
    // ------------------------------------------------------------------

    /**
     * @param  array<string, mixed>  $props
     */
    private function nav(array $props): string
    {
        $brand = $this->esc($this->str($props['headline'] ?? '') ?: 'Brand');
        $cta = $this->esc($this->str($props['cta'] ?? ''));

        $links = '';
        foreach ($this->items($props) as $item) {
            $label = $this->esc($this->str($item['label'] ?? '') ?: '#');
            $href = $this->esc($this->str($item['href'] ?? '#') ?: '#');
            $links .= '<a href="'.$href.'">'.$label.'</a>';
        }

        $ctaHtml = $cta !== '' ? '<a class="btn small" href="#contact">'.$cta.'</a>' : '';

        return '<header class="topbar"><div class="wrap"><span class="brand">'.$brand.'</span>'
            .'<nav class="navlinks">'.$links.'</nav>'.$ctaHtml.'</div></header>'."\n";
    }

    /**
     * @param  array<string, mixed>  $props
     */
    private function hero(array $props): string
    {
        $eyebrow = $this->esc($this->str($props['eyebrow'] ?? ''));
        $headline = $this->esc($this->str($props['headline'] ?? '') ?: 'A headline worth remembering');
        $subline = $this->esc($this->str($props['subline'] ?? ''));
        $cta = $this->esc($this->str($props['cta'] ?? 'Get started'));
        $ctaSecondary = $this->esc($this->str($props['ctaSecondary'] ?? ''));

        return '<section class="hero"><div class="wrap">'
            .($eyebrow !== '' ? '<span class="eyebrow">'.$eyebrow.'</span>' : '')
            .'<h1>'.$headline.'</h1>'
            .($subline !== '' ? '<p class="sub">'.$subline.'</p>' : '')
            .'<div class="actions"><a class="btn" href="#contact">'.$cta.'</a>'
            .($ctaSecondary !== '' ? '<a class="btn ghost" href="#features">'.$ctaSecondary.'</a>' : '')
            .'</div></div></section>'."\n";
    }

    /**
     * @param  array<string, mixed>  $props
     */
    private function logos(array $props): string
    {
        $headline = $this->esc($this->str($props['headline'] ?? '') ?: 'Trusted by');

        $strip = '';
        foreach ($this->items($props) as $item) {
            $strip .= '<span>'.$this->esc($this->str($item['title'] ?? '') ?: 'Logo').'</span>';
        }

        return '<section class="logos"><div class="wrap"><p class="logos-head">'.$headline.'</p>'
            .'<div class="logostrip">'.$strip.'</div></div></section>'."\n";
    }

    /**
     * @param  array<string, mixed>  $props
     */
    private function features(array $props): string
    {
        $eyebrow = $this->esc($this->str($props['eyebrow'] ?? ''));
        $headline = $this->esc($this->str($props['headline'] ?? '') ?: 'Features');

        $cards = '';
        foreach ($this->items($props) as $item) {
            $cards .= '<div class="card"><h3>'.$this->esc($this->str($item['title'] ?? '')).'</h3>'
                .'<p>'.$this->esc($this->str($item['description'] ?? '')).'</p></div>';
        }

        return '<section id="features"><div class="wrap">'
            .($eyebrow !== '' ? '<span class="eyebrow">'.$eyebrow.'</span>' : '')
            .'<h2>'.$headline.'</h2><div class="grid">'.$cards.'</div></div></section>'."\n";
    }

    /**
     * @param  array<string, mixed>  $props
     */
    private function stats(array $props): string
    {
        $cells = '';
        foreach ($this->items($props) as $item) {
            $cells .= '<div class="stat"><div class="value">'.$this->esc($this->str($item['value'] ?? '')).'</div>'
                .'<div class="label">'.$this->esc($this->str($item['label'] ?? '')).'</div></div>';
        }

        return '<section class="stats"><div class="wrap"><div class="grid stats-grid">'.$cells.'</div></div></section>'."\n";
    }

    /**
     * @param  array<string, mixed>  $props
     */
    private function testimonials(array $props): string
    {
        $headline = $this->esc($this->str($props['headline'] ?? '') ?: 'Testimonials');

        $cards = '';
        foreach ($this->items($props) as $item) {
            $cards .= '<div class="card"><p class="quote">“'.$this->esc($this->str($item['quote'] ?? '')).'”</p>'
                .'<div class="author">'.$this->esc($this->str($item['author'] ?? '')).'</div>'
                .'<div class="role">'.$this->esc($this->str($item['role'] ?? '')).'</div></div>';
        }

        return '<section id="testimonials"><div class="wrap"><h2>'.$headline.'</h2><div class="grid">'.$cards.'</div></div></section>'."\n";
    }

    /**
     * @param  array<string, mixed>  $props
     */
    private function cta(array $props): string
    {
        $headline = $this->esc($this->str($props['headline'] ?? '') ?: 'Ready when you are');
        $subline = $this->esc($this->str($props['subline'] ?? ''));
        $cta = $this->esc($this->str($props['cta'] ?? '') ?: 'Get started');

        return '<section class="cta-section"><div class="wrap"><div class="ctapanel">'
            .'<h2>'.$headline.'</h2>'
            .($subline !== '' ? '<p>'.$subline.'</p>' : '')
            .'<a class="btn invert" href="#contact">'.$cta.'</a>'
            .'</div></div></section>'."\n";
    }

    /**
     * @param  array<string, mixed>  $props
     */
    private function about(array $props): string
    {
        $eyebrow = $this->esc($this->str($props['eyebrow'] ?? ''));
        $headline = $this->esc($this->str($props['headline'] ?? '') ?: 'Our story');
        $subline = $this->esc($this->str($props['subline'] ?? ''));

        $cards = '';
        foreach ($this->items($props) as $item) {
            $cards .= '<div class="card"><h3>'.$this->esc($this->str($item['title'] ?? '')).'</h3>'
                .'<p>'.$this->esc($this->str($item['description'] ?? '')).'</p></div>';
        }

        return '<section id="about"><div class="wrap">'
            .($eyebrow !== '' ? '<span class="eyebrow">'.$eyebrow.'</span>' : '')
            .'<h2>'.$headline.'</h2>'
            .($subline !== '' ? '<p class="sub left">'.$subline.'</p>' : '')
            .'<div class="grid two">'.$cards.'</div></div></section>'."\n";
    }

    /**
     * @param  array<string, mixed>  $props
     */
    private function gallery(array $props): string
    {
        $headline = $this->esc($this->str($props['headline'] ?? '') ?: 'Selected work');

        $cards = '';
        foreach ($this->items($props) as $item) {
            $cards .= '<div class="card media"><div class="media-art"></div><h3>'
                .$this->esc($this->str($item['title'] ?? '')).'</h3><span class="badge">'
                .$this->esc($this->str($item['category'] ?? '')).'</span></div>';
        }

        return '<section id="gallery"><div class="wrap"><h2>'.$headline.'</h2><div class="grid">'.$cards.'</div></div></section>'."\n";
    }

    /**
     * @param  array<string, mixed>  $props
     */
    private function pricing(array $props): string
    {
        $headline = $this->esc($this->str($props['headline'] ?? '') ?: 'Pricing');

        $tiers = is_array($props['tiers'] ?? null) ? $props['tiers'] : [];

        $cards = '';
        foreach ($tiers as $tier) {
            if (! is_array($tier)) {
                continue;
            }

            $highlighted = ($tier['highlighted'] ?? false) === true;
            $features = is_array($tier['features'] ?? null) ? $tier['features'] : [];

            $list = '';
            foreach ($features as $feature) {
                $list .= '<li>'.$this->esc($this->str($feature)).'</li>';
            }

            $cards .= '<div class="card tier'.($highlighted ? ' highlighted' : '').'">'
                .'<div class="tier-name">'.$this->esc($this->str($tier['name'] ?? '')).'</div>'
                .'<div class="price">'.$this->esc($this->str($tier['price'] ?? ''))
                .'<small>'.$this->esc($this->str($tier['period'] ?? '')).'</small></div>'
                .'<ul>'.$list.'</ul></div>';
        }

        return '<section id="pricing"><div class="wrap"><h2>'.$headline.'</h2><div class="grid">'.$cards.'</div></div></section>'."\n";
    }

    /**
     * @param  array<string, mixed>  $props
     */
    private function faq(array $props): string
    {
        $headline = $this->esc($this->str($props['headline'] ?? '') ?: 'Questions');

        $entries = '';
        foreach ($this->items($props) as $item) {
            $entries .= '<details><summary>'.$this->esc($this->str($item['question'] ?? '')).'</summary>'
                .'<p>'.$this->esc($this->str($item['answer'] ?? '')).'</p></details>';
        }

        return '<section id="faq"><div class="wrap narrow"><h2>'.$headline.'</h2>'.$entries.'</div></section>'."\n";
    }

    /**
     * @param  array<string, mixed>  $props
     */
    private function contact(array $props): string
    {
        $headline = $this->esc($this->str($props['headline'] ?? '') ?: 'Say hello');
        $subline = $this->esc($this->str($props['subline'] ?? ''));
        $cta = $this->esc($this->str($props['cta'] ?? '') ?: 'Send');

        return '<section id="contact"><div class="wrap narrow"><h2>'.$headline.'</h2>'
            .($subline !== '' ? '<p class="sub left">'.$subline.'</p>' : '')
            .'<form class="contact-form" action="#" method="get">'
            .'<input type="text" name="name" placeholder="Name" aria-label="name">'
            .'<input type="email" name="email" placeholder="Email" aria-label="email">'
            .'<textarea name="message" rows="4" placeholder="Message" aria-label="message"></textarea>'
            .'<button type="submit" class="btn">'.$cta.'</button>'
            .'</form></div></section>'."\n";
    }

    /**
     * @param  array<string, mixed>  $props
     */
    private function video(array $props): string
    {
        $headline = $this->esc($this->str($props['headline'] ?? '') ?: 'See it in motion');
        $subline = $this->esc($this->str($props['subline'] ?? ''));
        $badge = $this->esc($this->str($props['badge'] ?? '▶ Play'));

        return '<section class="video"><div class="wrap center">'
            .'<h2>'.$headline.'</h2>'
            .($subline !== '' ? '<p class="sub">'.$subline.'</p>' : '')
            .'<span class="badge big">'.$badge.'</span>'
            .'</div></section>'."\n";
    }

    /**
     * Generic renderer for team / bloglist / logos-like blocks and any
     * unknown block type: headline + one card per item.
     *
     * @param  array<string, mixed>  $props
     */
    private function genericItems(array $props): string
    {
        $headline = $this->esc($this->str($props['headline'] ?? '') ?: 'Section');

        $cards = '';
        foreach ($this->items($props) as $item) {
            $title = $this->str($item['title'] ?? $item['question'] ?? $item['value'] ?? '');
            $detail = $this->str($item['role'] ?? $item['category'] ?? $item['description'] ?? $item['answer'] ?? $item['label'] ?? '');

            $cards .= '<div class="card"><h3>'.$this->esc($title !== '' ? $title : 'Item').'</h3>'
                .($detail !== '' ? '<p>'.$this->esc($detail).'</p>' : '')
                .'</div>';
        }

        return '<section><div class="wrap"><h2>'.$headline.'</h2><div class="grid">'.$cards.'</div></div></section>'."\n";
    }

    /**
     * @param  array<string, mixed>  $props
     */
    private function footer(array $props): string
    {
        $brand = $this->esc($this->str($props['headline'] ?? '') ?: 'Brand');
        $subline = $this->esc($this->str($props['subline'] ?? ''));

        $links = '';
        foreach ($this->items($props) as $item) {
            $links .= '<a href="'.$this->esc($this->str($item['href'] ?? '#') ?: '#').'">'
                .$this->esc($this->str($item['label'] ?? '')).'</a>';
        }

        return '<footer><div class="wrap"><span class="brand">'.$brand.'</span>'
            .'<nav class="navlinks">'.$links.'</nav>'
            .'<span>'.$subline.'</span></div></footer>'."\n";
    }

    // ------------------------------------------------------------------
    // Document helpers
    // ------------------------------------------------------------------

    private function fontLink(string $display, string $body): string
    {
        $families = array_values(array_unique([$display, $body]));
        $query = implode('&', array_map(
            static fn (string $family): string => 'family='.urlencode($family).':wght@'.self::FONT_WEIGHTS,
            $families,
        ));

        return '<link rel="preconnect" href="https://fonts.googleapis.com">'."\n"
            .'<link rel="stylesheet" href="https://fonts.googleapis.com/css2?'.$query.'&display=swap">'."\n";
    }

    private function css(string $bg, string $surface, string $text, string $muted, string $accent, string $accent2, string $mode, int $radius, string $displayFont, string $bodyFont): string
    {
        $line = $mode === 'light' ? 'rgba(0,0,0,.10)' : 'rgba(255,255,255,.10)';

        return ':root{--bg:'.$bg.';--surface:'.$surface.';--text:'.$text.';--muted:'.$muted.';--accent:'.$accent.';--accent2:'.$accent2.';--radius:'.$radius.'px;--line:'.$line.'}'
            .'*{box-sizing:border-box;margin:0;padding:0}'
            .'body{background:var(--bg);color:var(--text);font-family:\''.$bodyFont.'\',system-ui,sans-serif;line-height:1.6;-webkit-font-smoothing:antialiased}'
            .'h1,h2,h3{font-family:\''.$displayFont.'\',system-ui,sans-serif;line-height:1.15;letter-spacing:-.01em}'
            .'a{color:inherit;text-decoration:none}'
            .'.wrap{max-width:1120px;margin:0 auto;padding:0 24px}'
            .'.wrap.narrow{max-width:760px}'
            .'section{padding:72px 0}'
            .'.hero{text-align:center;padding:104px 0}'
            .'.hero h1{font-size:clamp(36px,6vw,64px);margin:0 auto 16px;max-width:820px}'
            .'.sub{color:var(--muted);max-width:560px;margin:0 auto 28px;font-size:18px}'
            .'.sub.left{margin:0 0 28px}'
            .'.center{text-align:center}'
            .'.eyebrow{display:inline-block;font-size:13px;font-weight:600;color:var(--accent);border:1px solid var(--accent);border-radius:999px;padding:4px 14px;margin-bottom:18px}'
            .'h2{font-size:clamp(26px,4vw,40px);margin-bottom:24px}'
            .'.actions{display:flex;gap:12px;justify-content:center;flex-wrap:wrap}'
            .'.btn{display:inline-block;background:var(--accent);color:var(--bg);padding:12px 26px;border-radius:var(--radius);font-weight:600;border:1px solid var(--accent);cursor:pointer;font-family:inherit;font-size:16px}'
            .'.btn.small{padding:8px 18px;font-size:14px}'
            .'.btn.ghost{background:transparent;color:var(--text);border-color:var(--line)}'
            .'.btn.invert{background:#fff;color:var(--accent);border-color:#fff}'
            .'.topbar{position:sticky;top:0;z-index:10;background:var(--bg);border-bottom:1px solid var(--line)}'
            .'.topbar .wrap{display:flex;align-items:center;justify-content:space-between;gap:24px;height:64px}'
            .'.brand{font-family:\''.$displayFont.'\',system-ui,sans-serif;font-weight:700;font-size:18px}'
            .'.navlinks{display:flex;gap:20px;color:var(--muted);font-size:15px}'
            .'.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:24px}'
            .'.grid.two{grid-template-columns:repeat(2,1fr)}'
            .'.card{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:24px}'
            .'.card h3{font-size:18px;margin-bottom:8px}'
            .'.card p{color:var(--muted);font-size:15px}'
            .'.stat{text-align:center;padding:8px}'
            .'.stat .value{font-size:44px;font-weight:700;color:var(--accent);font-family:\''.$displayFont.'\',system-ui,sans-serif}'
            .'.stat .label{color:var(--muted);font-size:14px;margin-top:4px}'
            .'.quote{font-size:17px;margin-bottom:16px}'
            .'.author{font-weight:600}'
            .'.role{color:var(--muted);font-size:14px}'
            .'.logos{padding:32px 0}'
            .'.logos-head{color:var(--muted);font-size:13px;text-align:center;text-transform:uppercase;letter-spacing:.08em;margin-bottom:16px}'
            .'.logostrip{display:flex;gap:36px;justify-content:center;flex-wrap:wrap;color:var(--muted);font-weight:600;letter-spacing:.04em}'
            .'.cta-section{padding:48px 0}'
            .'.ctapanel{background:linear-gradient(135deg,var(--accent),var(--accent2));border-radius:var(--radius);padding:56px 32px;text-align:center;color:#fff}'
            .'.ctapanel h2{color:#fff}'
            .'.ctapanel p{opacity:.9;margin-bottom:24px}'
            .'.badge{display:inline-block;font-size:13px;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:2px 12px}'
            .'.badge.big{font-size:15px;padding:10px 22px;border-color:var(--accent);color:var(--accent);font-weight:600}'
            .'.media-art{height:140px;border-radius:calc(var(--radius) - 4px);background:linear-gradient(135deg,var(--accent),var(--accent2));opacity:.85;margin-bottom:16px}'
            .'.tier-name{font-weight:600;margin-bottom:8px}'
            .'.tier .price{font-size:32px;font-weight:700;font-family:\''.$displayFont.'\',system-ui,sans-serif}'
            .'.tier .price small{font-size:14px;color:var(--muted);font-weight:400}'
            .'.tier ul{list-style:none;margin:16px 0 0;color:var(--muted);font-size:14px}'
            .'.tier li{padding:7px 0;border-top:1px solid var(--line)}'
            .'.tier.highlighted{border-color:var(--accent);border-width:2px}'
            .'details{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:16px 20px;margin-bottom:12px}'
            .'summary{font-weight:600;cursor:pointer}'
            .'details p{color:var(--muted);margin-top:10px;font-size:15px}'
            .'.contact-form{max-width:480px;display:grid;gap:14px}'
            .'.contact-form input,.contact-form textarea{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:12px 14px;color:var(--text);font:inherit}'
            .'.contact-form button{justify-self:start}'
            .'footer{border-top:1px solid var(--line);padding:40px 0;color:var(--muted);font-size:14px}'
            .'footer .wrap{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:16px}'
            .'@media(max-width:820px){.grid{grid-template-columns:1fr}.grid.two{grid-template-columns:1fr}.navlinks{display:none}}';
    }

    // ------------------------------------------------------------------
    // Escaping helpers
    // ------------------------------------------------------------------

    /**
     * @param  array<string, mixed>  $props
     * @return list<array<string, mixed>>
     */
    private function items(array $props): array
    {
        $items = is_array($props['items'] ?? null) ? $props['items'] : [];

        $list = [];
        foreach ($items as $item) {
            if (is_array($item)) {
                $list[] = $item;
            }
        }

        return $list;
    }

    private function esc(string $value): string
    {
        return htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
    }

    private function str(mixed $value): string
    {
        return is_string($value) ? $value : (is_scalar($value) ? (string) $value : '');
    }

    private function color(mixed $value, string $fallback): string
    {
        $candidate = $this->str($value);

        return preg_match('/^#[0-9A-Fa-f]{3,8}$/', $candidate) === 1 ? $candidate : $fallback;
    }
}
