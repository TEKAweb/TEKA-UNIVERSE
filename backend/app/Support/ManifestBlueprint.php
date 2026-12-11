<?php

namespace App\Support;

/**
 * Minimal valid manifest blueprints (docs/ARCHITECTURE §4 shape).
 * Used when a project is created without a manifest and as the baseline for
 * tests and the seeder.
 */
final class ManifestBlueprint
{
    /**
     * The smallest valid manifest, exactly as specified in the product contract.
     *
     * @return array<string, mixed>
     */
    public static function minimal(): array
    {
        return [
            'version' => 1,
            'theme' => [
                'direction' => 'futuristic',
                'palette' => [
                    'bg' => '#08090F',
                    'surface' => '#101321',
                    'text' => '#F5F5FA',
                    'muted' => '#A7A2BC',
                    'accent' => '#8657FF',
                    'accent2' => '#4B9DFF',
                    'mode' => 'dark',
                ],
                'fonts' => [
                    'display' => 'Space Grotesk',
                    'body' => 'Inter',
                ],
                'radius' => 16,
                'mode' => 'dark',
            ],
            'pages' => [
                [
                    'id' => 'pg_home',
                    'name' => 'Home',
                    'path' => '/',
                    'blocks' => [
                        [
                            'id' => 'bl_hero1',
                            'type' => 'hero',
                            'props' => [
                                'headline' => 'Build at the speed of thought',
                                'subline' => 'AI-generated sites with editorial precision',
                                'cta' => 'Start exploring',
                            ],
                            'styles' => [],
                            'animation' => 'revealUp',
                        ],
                    ],
                ],
            ],
            'assets' => [],
        ];
    }

    /**
     * Baseline manifest for a freshly created project: one home page with a
     * nav, hero and footer, titled after the project name.
     *
     * @return array<string, mixed>
     */
    public static function minimalProject(string $name): array
    {
        $manifest = self::minimal();
        $manifest['pages'][0]['name'] = 'Home';
        $manifest['pages'][0]['blocks'] = [
            [
                'id' => 'bl_hero1',
                'type' => 'hero',
                'props' => [
                    'headline' => $name,
                    'subline' => 'A new site created with TEKA UNIVERSE.',
                    'cta' => 'Explore',
                ],
                'styles' => ['paddingY' => 96],
                'animation' => 'revealUp',
            ],
        ];

        return $manifest;
    }

    /**
     * Replace the first hero headline/subline of a manifest (used by the
     * seeder to produce distinct sample projects from one blueprint).
     *
     * @param  array<string, mixed>  $manifest
     * @return array<string, mixed>
     */
    public static function withHeadline(array $manifest, string $headline, ?string $subline = null): array
    {
        foreach ($manifest['pages'] ?? [] as $pageIndex => $page) {
            foreach ($page['blocks'] ?? [] as $blockIndex => $block) {
                if (($block['type'] ?? null) === 'hero') {
                    $manifest['pages'][$pageIndex]['blocks'][$blockIndex]['props']['headline'] = $headline;
                    if ($subline !== null) {
                        $manifest['pages'][$pageIndex]['blocks'][$blockIndex]['props']['subline'] = $subline;
                    }

                    return $manifest;
                }
            }
        }

        return $manifest;
    }
}
