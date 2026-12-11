<?php

namespace App\Services\Ai\Local;

/**
 * Stage 3 of the local pipeline: choose pages and ordered block lists from
 * the Design Universe primitives.
 */
final class PagePlanner
{
    /**
     * Canonical block order for the home page. Default blocks are always
     * included; requested optional blocks are inserted at their canonical
     * position.
     *
     * @var list<string>
     */
    private const CANONICAL_ORDER = [
        'nav', 'hero', 'logos', 'features', 'about', 'stats', 'video',
        'gallery', 'testimonials', 'pricing', 'faq', 'team', 'bloglist',
        'cta', 'contact', 'footer',
    ];

    /**
     * Plan the page tree.
     *
     * @param  list<string>  $sections  requested optional sections
     * @return list<array{id: string, name: string, path: string, blocks: list<string>}>
     */
    public function plan(string $industry, array $sections, ?string $brand): array
    {
        $sections = array_values(array_intersect($sections, array_merge(
            DesignRegistry::OPTIONAL_BLOCKS,
            ['blog'], // "blog" request adds a bloglist block + a blog page
        )));

        $homeBlocks = $this->homeBlocks($sections);

        $pages = [
            ['id' => 'home', 'name' => 'Home', 'path' => '/', 'blocks' => $homeBlocks],
        ];

        $wantsAboutPage = in_array('about', $sections, true) || in_array($industry, ['agency', 'personal'], true);
        $wantsPricingPage = in_array('pricing', $sections, true);
        $wantsBlogPage = in_array('blog', $sections, true);
        $wantsContactPage = in_array('contact', $sections, true);

        if ($wantsAboutPage) {
            $aboutBlocks = ['nav', 'hero', 'about'];
            if (in_array('team', $sections, true)) {
                $aboutBlocks[] = 'team';
            }
            $aboutBlocks[] = 'cta';
            $aboutBlocks[] = 'footer';
            $pages[] = ['id' => 'about', 'name' => 'About', 'path' => '/about', 'blocks' => $aboutBlocks];
        }

        if ($wantsPricingPage) {
            $pricingBlocks = ['nav', 'hero', 'pricing'];
            if (in_array('faq', $sections, true)) {
                $pricingBlocks[] = 'faq';
            }
            $pricingBlocks[] = 'cta';
            $pricingBlocks[] = 'footer';
            $pages[] = ['id' => 'pricing', 'name' => 'Pricing', 'path' => '/pricing', 'blocks' => $pricingBlocks];
        }

        if ($wantsBlogPage) {
            $pages[] = ['id' => 'blog', 'name' => 'Blog', 'path' => '/blog', 'blocks' => ['nav', 'hero', 'bloglist', 'footer']];
        }

        if ($wantsContactPage) {
            $pages[] = ['id' => 'contact', 'name' => 'Contact', 'path' => '/contact', 'blocks' => ['nav', 'hero', 'contact', 'footer']];
        }

        return $pages;
    }

    /**
     * @param  list<string>  $sections
     * @return list<string>
     */
    private function homeBlocks(array $sections): array
    {
        $include = array_fill_keys(DesignRegistry::DEFAULT_BLOCKS_HOME, true);

        foreach ($sections as $section) {
            $block = $section === 'blog' ? 'bloglist' : $section;

            if (in_array($block, DesignRegistry::BLOCK_TYPES, true) && ! in_array($block, DesignRegistry::DEFAULT_BLOCKS_HOME, true)) {
                $include[$block] = true;
            }
        }

        $blocks = [];

        foreach (self::CANONICAL_ORDER as $block) {
            if (isset($include[$block])) {
                $blocks[] = $block;
            }
        }

        return $blocks;
    }
}
