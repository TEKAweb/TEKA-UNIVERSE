<?php

namespace Tests\Unit;

use App\Support\ManifestBlueprint;
use PHPUnit\Framework\TestCase;

class ManifestBlueprintTest extends TestCase
{
    public function test_minimal_returns_a_valid_manifest_shape(): void
    {
        $manifest = ManifestBlueprint::minimal();

        $this->assertSame(1, $manifest['version']);

        $this->assertArrayHasKey('theme', $manifest);
        foreach (['direction', 'palette', 'fonts', 'radius', 'mode'] as $key) {
            $this->assertArrayHasKey($key, $manifest['theme']);
        }
        $this->assertSame('futuristic', $manifest['theme']['direction']);

        foreach (['bg', 'surface', 'text', 'muted', 'accent', 'accent2', 'mode'] as $token) {
            $this->assertArrayHasKey($token, $manifest['theme']['palette']);
        }
        foreach (['display', 'body'] as $slot) {
            $this->assertArrayHasKey($slot, $manifest['theme']['fonts']);
        }

        $this->assertNotEmpty($manifest['pages']);
        $page = $manifest['pages'][0];
        $this->assertArrayHasKey('id', $page);
        $this->assertArrayHasKey('name', $page);
        $this->assertArrayHasKey('path', $page);
        $this->assertNotEmpty($page['blocks']);

        $block = $page['blocks'][0];
        $this->assertSame('hero', $block['type']);
        $this->assertIsArray($block['props']);
    }

    public function test_minimal_project_titles_the_hero_after_the_project_name(): void
    {
        $manifest = ManifestBlueprint::minimalProject('Nova Base');

        $this->assertSame(1, $manifest['version']);
        $this->assertArrayHasKey('theme', $manifest);
        $this->assertCount(1, $manifest['pages']);
        $this->assertNotEmpty($manifest['pages'][0]['blocks']);

        $hero = $manifest['pages'][0]['blocks'][0];
        $this->assertSame('hero', $hero['type']);
        $this->assertSame('Nova Base', $hero['props']['headline']);
        $this->assertSame('Nova Base', $manifest['pages'][0]['blocks'][0]['props']['headline']);
    }

    public function test_with_headline_replaces_the_first_hero_headline(): void
    {
        $manifest = ManifestBlueprint::minimalProject('Nova Base');

        $updated = ManifestBlueprint::withHeadline($manifest, 'Work that speaks quietly', 'Selected projects');

        $hero = $updated['pages'][0]['blocks'][0];
        $this->assertSame('Work that speaks quietly', $hero['props']['headline']);
        $this->assertSame('Selected projects', $hero['props']['subline']);
    }
}
