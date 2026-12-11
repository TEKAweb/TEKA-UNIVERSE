<?php

namespace App\Services\Ai\Local;

/**
 * Stage 6 of the local pipeline: turns the intent, the composed blocks and
 * the selected theme into the versioned manifest consumed by the frontend
 * renderer, the preview publisher and ResultValidator (docs/AI-ORCHESTRATION.md §2).
 *
 * Manifest shape:
 * {
 *   version: 1,
 *   theme: {direction, palette: {bg,surface,text,muted,accent,accent2,mode}, fonts: {display,body}, radius, mode, dir},
 *   pages: [{id, name, path, blocks: [{id, type, props, styles: {paddingY}, animation}]}],
 *   assets: [],
 * }
 */
final class ManifestAssembler
{
    /**
     * Motion Lab preset defaults per block type (frontend parity). Everything
     * not listed animates with null.
     *
     * @var array<string, string>
     */
    private const ANIMATION_BY_TYPE = [
        'hero' => 'cinematic',
        'features' => 'revealUp',
        'stats' => 'blurReveal',
        'testimonials' => 'slideSwap',
        'cta' => 'parallaxDrift',
        'gallery' => 'elasticPop',
    ];

    /**
     * Localized page titles (PagePlanner emits English names).
     *
     * @var array<string, string>
     */
    private const PAGE_NAMES_FA = [
        'Home' => 'خانه',
        'About' => 'درباره ما',
        'Pricing' => 'تعرفه‌ها',
        'Blog' => 'وبلاگ',
        'Contact' => 'تماس',
    ];

    /**
     * @param  array<string, mixed>  $intent  {industry, language, sections, brand, ...}
     * @param  array<string, array{type: string, props: array<string, mixed>}>  $blocksByType  ComponentComposer output
     * @param  array<string, mixed>  $theme  DesignSystemSelector output
     * @return array<string, mixed>
     */
    public function assemble(array $intent, array $blocksByType, array $theme): array
    {
        $language = ($intent['language'] ?? 'en') === 'fa' ? 'fa' : 'en';
        $industry = is_string($intent['industry'] ?? null) && $intent['industry'] !== '' ? $intent['industry'] : 'saas';
        $sections = is_array($intent['sections'] ?? null) ? array_values(array_map('strval', $intent['sections'])) : [];
        $brand = isset($intent['brand']) && is_string($intent['brand']) && $intent['brand'] !== '' ? $intent['brand'] : null;

        $plan = (new PagePlanner())->plan($industry, $sections, $brand);

        // Deterministic, uniqid-style ids: pg_<time-hex><pageCounter>.
        $timeHex = dechex(time());
        $pageCounter = 0;
        $blockCounter = 0;
        $pages = [];

        foreach ($plan as $planned) {
            $pageCounter++;
            $blocks = [];

            foreach ((array) ($planned['blocks'] ?? []) as $type) {
                $type = (string) $type;
                $composed = $blocksByType[$type] ?? null;

                if (! is_array($composed) || ! is_array($composed['props'] ?? null)) {
                    continue;
                }

                $blockCounter++;
                $blocks[] = [
                    'id' => 'bl_'.$blockCounter,
                    'type' => $type,
                    'props' => $composed['props'],
                    'styles' => ['paddingY' => $type === 'hero' ? 104 : 72],
                    'animation' => self::ANIMATION_BY_TYPE[$type] ?? null,
                ];
            }

            $name = (string) ($planned['name'] ?? 'Home');
            if ($language === 'fa') {
                $name = self::PAGE_NAMES_FA[$name] ?? $name;
            }

            $pages[] = [
                'id' => 'pg_'.$timeHex.$pageCounter,
                'name' => $name,
                'path' => (string) ($planned['path'] ?? '/'),
                'blocks' => $blocks,
            ];
        }

        // Invariant: a requested "about" section always yields a secondary
        // About page reusing the nav, about and footer blocks. PagePlanner
        // normally provides it; this guard keeps the brief's rule literal.
        $paths = array_column($pages, 'path');
        if (in_array('about', $sections, true) && ! in_array('/about', $paths, true)) {
            $pageCounter++;
            $blocks = [];

            foreach (['nav', 'about', 'footer'] as $type) {
                $composed = $blocksByType[$type] ?? null;

                if (! is_array($composed) || ! is_array($composed['props'] ?? null)) {
                    continue;
                }

                $blockCounter++;
                $blocks[] = [
                    'id' => 'bl_'.$blockCounter,
                    'type' => $type,
                    'props' => $composed['props'],
                    'styles' => ['paddingY' => $type === 'hero' ? 104 : 72],
                    'animation' => self::ANIMATION_BY_TYPE[$type] ?? null,
                ];
            }

            $pages[] = [
                'id' => 'pg_'.$timeHex.$pageCounter,
                'name' => $language === 'fa' ? 'درباره ما' : 'About',
                'path' => '/about',
                'blocks' => $blocks,
            ];
        }

        $paletteIn = is_array($theme['palette'] ?? null) ? $theme['palette'] : [];
        $fontsIn = is_array($theme['fonts'] ?? null) ? $theme['fonts'] : [];

        return [
            'version' => 1,
            'theme' => [
                'direction' => (string) ($theme['direction'] ?? 'futuristic'),
                'palette' => [
                    'bg' => (string) ($paletteIn['bg'] ?? '#08090F'),
                    'surface' => (string) ($paletteIn['surface'] ?? '#101321'),
                    'text' => (string) ($paletteIn['text'] ?? '#F5F5FA'),
                    'muted' => (string) ($paletteIn['muted'] ?? '#A7A2BC'),
                    'accent' => (string) ($paletteIn['accent'] ?? '#8657FF'),
                    'accent2' => (string) ($paletteIn['accent2'] ?? '#4B9DFF'),
                    'mode' => (string) ($paletteIn['mode'] ?? 'dark'),
                ],
                'fonts' => [
                    'display' => (string) ($fontsIn['display'] ?? 'Space Grotesk'),
                    'body' => (string) ($fontsIn['body'] ?? 'Inter'),
                ],
                'radius' => (int) ($theme['radius'] ?? 16),
                'mode' => (string) ($theme['mode'] ?? 'dark'),
                'dir' => (string) ($theme['dir'] ?? 'ltr'),
            ],
            'pages' => $pages,
            'assets' => [],
        ];
    }

    /**
     * Structural + allowlist checks returning error strings (empty = valid).
     *
     * Note: ResultValidator::validate() enforces the same invariants but
     * reports by throwing InvalidArgumentException instead of returning a
     * list, so this method implements the checks inline in report form —
     * the driver calls both.
     *
     * @param  array<string, mixed>  $manifest
     * @return list<string>
     */
    public function validate(array $manifest): array
    {
        $errors = [];

        if (! isset($manifest['version']) || (int) $manifest['version'] !== 1) {
            $errors[] = 'Manifest validation failed: "version" must be 1.';
        }

        if (! is_array($manifest['theme'] ?? null)) {
            $errors[] = 'Manifest validation failed: "theme" object is required.';
        }

        $pages = $manifest['pages'] ?? null;
        if (! is_array($pages) || $pages === []) {
            $errors[] = 'Manifest validation failed: at least one page is required.';

            return array_values(array_unique($errors));
        }

        $blockIds = [];

        foreach (array_values($pages) as $pageIndex => $page) {
            if (! is_array($page)) {
                $errors[] = sprintf('Manifest validation failed: page at index %d must be an object.', $pageIndex);
                continue;
            }

            $pageId = is_string($page['id'] ?? null) && $page['id'] !== '' ? $page['id'] : (string) $pageIndex;

            foreach (['id', 'name', 'path'] as $field) {
                if (empty($page[$field]) || ! is_string($page[$field])) {
                    $errors[] = sprintf('Manifest validation failed: page "%s" is missing a string "%s".', $pageId, $field);
                }
            }

            $blocks = $page['blocks'] ?? null;
            if (! is_array($blocks)) {
                $errors[] = sprintf('Manifest validation failed: page "%s" must contain a "blocks" array.', $pageId);
                continue;
            }

            foreach (array_values($blocks) as $blockIndex => $block) {
                if (! is_array($block)) {
                    $errors[] = sprintf('Manifest validation failed: page "%s" block #%d must be an object.', $pageId, $blockIndex);
                    continue;
                }

                $type = $block['type'] ?? null;
                if (! is_string($type) || ! in_array($type, DesignRegistry::BLOCK_TYPES, true)) {
                    $errors[] = sprintf(
                        'Manifest validation failed: block type "%s" on page "%s" is not in the allowed registry.',
                        is_string($type) ? $type : 'missing',
                        $pageId,
                    );
                }

                $blockId = $block['id'] ?? null;
                if (! is_string($blockId) || $blockId === '') {
                    $errors[] = sprintf('Manifest validation failed: block #%d on page "%s" is missing a unique "id".', $blockIndex, $pageId);
                } elseif (isset($blockIds[$blockId])) {
                    $errors[] = sprintf('Manifest validation failed: duplicate block id "%s" (also used on page "%s").', $blockId, $blockIds[$blockId]);
                } else {
                    $blockIds[$blockId] = $pageId;
                }

                if (! is_array($block['props'] ?? null)) {
                    $errors[] = sprintf(
                        'Manifest validation failed: block "%s" ("%s") is missing a "props" object.',
                        is_string($blockId) ? $blockId : 'unknown',
                        is_string($type) ? $type : 'unknown',
                    );
                }
            }
        }

        return array_values(array_unique($errors));
    }
}
