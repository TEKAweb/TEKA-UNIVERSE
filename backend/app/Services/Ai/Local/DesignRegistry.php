<?php

namespace App\Services\Ai\Local;

/**
 * The single source of truth for style directions, palettes and typography
 * pairs — a PHP port of docs/DESIGN-UNIVERSE.json. Both the TypeScript engine
 * (frontend) and the PHP LocalTemplateDriver (backend) consume this registry.
 * No generator may invent colors outside these tokens.
 */
final class DesignRegistry
{
    public const INDUSTRIES = [
        'saas', 'restaurant', 'portfolio', 'agency', 'shop', 'education',
        'medical', 'realestate', 'fitness', 'music', 'news', 'personal',
    ];

    /**
     * @var array<string, array{label: string, radius: int, border: string, shadow: string, density: string}>
     */
    public const STYLE_DIRECTIONS = [
        'minimal' => ['label' => 'Minimal', 'radius' => 12, 'border' => 'hairline', 'shadow' => 'none', 'density' => 'airy'],
        'luxury' => ['label' => 'Luxury', 'radius' => 2, 'border' => 'hairline', 'shadow' => 'soft', 'density' => 'airy'],
        'editorial' => ['label' => 'Editorial', 'radius' => 0, 'border' => 'hairline', 'shadow' => 'none', 'density' => 'reading'],
        'brutalist' => ['label' => 'Brutalist', 'radius' => 0, 'border' => 'thick', 'shadow' => 'hard', 'density' => 'dense'],
        'futuristic' => ['label' => 'Futuristic', 'radius' => 16, 'border' => 'glow', 'shadow' => 'glow', 'density' => 'balanced'],
        'glassmorphism' => ['label' => 'Glassmorphism', 'radius' => 20, 'border' => 'hairline', 'shadow' => 'soft', 'density' => 'balanced'],
        'neobrutalism' => ['label' => 'Neo-brutalism', 'radius' => 8, 'border' => 'thick', 'shadow' => 'offset', 'density' => 'dense'],
        'corporate' => ['label' => 'Corporate', 'radius' => 10, 'border' => 'hairline', 'shadow' => 'soft', 'density' => 'balanced'],
        'creative' => ['label' => 'Creative', 'radius' => 18, 'border' => 'hairline', 'shadow' => 'soft', 'density' => 'balanced'],
        'experimental' => ['label' => 'Experimental', 'radius' => 4, 'border' => 'glow', 'shadow' => 'glow', 'density' => 'dense'],
        'immersive3d' => ['label' => '3D Immersive', 'radius' => 16, 'border' => 'glow', 'shadow' => 'glow', 'density' => 'airy'],
        'retrofuture' => ['label' => 'Retro Future', 'radius' => 6, 'border' => 'thick', 'shadow' => 'offset', 'density' => 'balanced'],
    ];

    /**
     * @var array<string, array{bg: string, surface: string, text: string, muted: string, accent: string, accent2: string, mode: string}>
     */
    public const PALETTES = [
        'obsidian' => ['bg' => '#08090F', 'surface' => '#101321', 'text' => '#F5F5FA', 'muted' => '#A7A2BC', 'accent' => '#8657FF', 'accent2' => '#4B9DFF', 'mode' => 'dark'],
        'midnight' => ['bg' => '#0B0E1A', 'surface' => '#141A2E', 'text' => '#EDF0FA', 'muted' => '#8E97B5', 'accent' => '#4B9DFF', 'accent2' => '#8657FF', 'mode' => 'dark'],
        'ivory' => ['bg' => '#FAF7F2', 'surface' => '#FFFFFF', 'text' => '#1A1721', 'muted' => '#6E687F', 'accent' => '#2E2A5C', 'accent2' => '#C96F4A', 'mode' => 'light'],
        'porcelain' => ['bg' => '#F5F6F8', 'surface' => '#FFFFFF', 'text' => '#101321', 'muted' => '#5C6273', 'accent' => '#1E66F5', 'accent2' => '#0BA47A', 'mode' => 'light'],
        'noir' => ['bg' => '#0C0C0C', 'surface' => '#161616', 'text' => '#F2EFE6', 'muted' => '#9B968A', 'accent' => '#D8B36A', 'accent2' => '#7A5C2E', 'mode' => 'dark'],
        'crimson' => ['bg' => '#120A0E', 'surface' => '#1D1016', 'text' => '#FAF0F2', 'muted' => '#B58E9A', 'accent' => '#E5486B', 'accent2' => '#FF8A5C', 'mode' => 'dark'],
        'verdant' => ['bg' => '#07120D', 'surface' => '#0F1F18', 'text' => '#EEF7F0', 'muted' => '#8FB3A0', 'accent' => '#2ECC8F', 'accent2' => '#A0E565', 'mode' => 'dark'],
        'sandstone' => ['bg' => '#F4EFE6', 'surface' => '#FFFFFF', 'text' => '#2B2118', 'muted' => '#7A6B5C', 'accent' => '#B4653A', 'accent2' => '#3E5C48', 'mode' => 'light'],
        'graphite' => ['bg' => '#111214', 'surface' => '#1B1D21', 'text' => '#E8EAEE', 'muted' => '#9AA0AC', 'accent' => '#F5C518', 'accent2' => '#5C7CFA', 'mode' => 'dark'],
        'candy' => ['bg' => '#FFF4F8', 'surface' => '#FFFFFF', 'text' => '#22101C', 'muted' => '#8A6276', 'accent' => '#F0428C', 'accent2' => '#8657FF', 'mode' => 'light'],
    ];

    /**
     * @var array<string, array{display: string, body: string, weights: array<string, list<int>>}>
     */
    public const FONT_PAIRS = [
        'space-modern' => ['display' => 'Space Grotesk', 'body' => 'Inter', 'weights' => ['display' => [500, 700], 'body' => [400, 500]]],
        'editorial' => ['display' => 'Playfair Display', 'body' => 'Source Sans 3', 'weights' => ['display' => [600, 700], 'body' => [400, 600]]],
        'mono-tech' => ['display' => 'JetBrains Mono', 'body' => 'Inter', 'weights' => ['display' => [600], 'body' => [400, 500]]],
        'classic-lux' => ['display' => 'Cormorant Garamond', 'body' => 'Jost', 'weights' => ['display' => [600], 'body' => [400, 500]]],
        'bold-brutal' => ['display' => 'Archivo Black', 'body' => 'Space Grotesk', 'weights' => ['display' => [400], 'body' => [400, 700]]],
        'humanist' => ['display' => 'Sora', 'body' => 'Inter', 'weights' => ['display' => [600, 700], 'body' => [400, 500]]],
        'persian' => ['display' => 'Vazirmatn', 'body' => 'Vazirmatn', 'weights' => ['display' => [700, 900], 'body' => [400, 500]]],
    ];

    /**
     * @var array<string, list<string>>
     */
    public const STYLE_TO_PALETTE = [
        'minimal' => ['porcelain', 'ivory'],
        'luxury' => ['noir', 'ivory'],
        'editorial' => ['ivory', 'porcelain'],
        'brutalist' => ['graphite', 'porcelain'],
        'futuristic' => ['obsidian', 'midnight'],
        'glassmorphism' => ['midnight', 'obsidian'],
        'neobrutalism' => ['candy', 'sandstone'],
        'corporate' => ['porcelain', 'midnight'],
        'creative' => ['candy', 'obsidian'],
        'experimental' => ['graphite', 'crimson'],
        'immersive3d' => ['obsidian', 'verdant'],
        'retrofuture' => ['crimson', 'graphite'],
    ];

    /**
     * @var array<string, list<string>>
     */
    public const STYLE_TO_FONTS = [
        'minimal' => ['space-modern', 'humanist'],
        'luxury' => ['classic-lux', 'editorial'],
        'editorial' => ['editorial'],
        'brutalist' => ['bold-brutal'],
        'futuristic' => ['space-modern', 'mono-tech'],
        'glassmorphism' => ['space-modern'],
        'neobrutalism' => ['bold-brutal'],
        'corporate' => ['humanist', 'space-modern'],
        'creative' => ['space-modern', 'bold-brutal'],
        'experimental' => ['mono-tech'],
        'immersive3d' => ['space-modern'],
        'retrofuture' => ['mono-tech', 'bold-brutal'],
    ];

    /**
     * @var array<string, array{font_pair: string, dir: string}>
     */
    public const LANGUAGE_OVERRIDE = [
        'fa' => ['font_pair' => 'persian', 'dir' => 'rtl'],
    ];

    /** @var list<string> */
    public const DEFAULT_BLOCKS_HOME = ['nav', 'hero', 'logos', 'features', 'stats', 'testimonials', 'cta', 'footer'];

    /** @var list<string> */
    public const OPTIONAL_BLOCKS = ['about', 'gallery', 'pricing', 'faq', 'team', 'bloglist', 'contact', 'video'];

    /**
     * Full output allowlist — every block type a generated site may contain
     * (docs/SECURITY.md §3, docs/AI-ORCHESTRATION.md §6).
     *
     * @var list<string>
     */
    public const BLOCK_TYPES = [
        'nav', 'hero', 'logos', 'features', 'stats', 'testimonials', 'cta', 'about',
        'gallery', 'pricing', 'faq', 'team', 'bloglist', 'contact', 'video', 'footer',
    ];

    /**
     * @var list<string>
     */
    public const STAGES = [
        'intent', 'requirements', 'page_plan', 'design_system', 'components',
        'codegen', 'dependency_validation', 'compile', 'error_detection', 'refinement',
    ];
}
