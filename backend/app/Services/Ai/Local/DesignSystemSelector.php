<?php

namespace App\Services\Ai\Local;

/**
 * Stage 4 of the local pipeline: palette + font pair + radius selection.
 * Always from the token registry — never arbitrary colors or fonts.
 */
final class DesignSystemSelector
{
    /**
     * @return array{direction: string, palette_key: string, palette: array<string, string>, fonts: array{display: string, body: string, pair: string}, radius: int, mode: string, dir: string}
     */
    public function select(?string $styleDirection, string $language, string $industry): array
    {
        $style = $styleDirection !== null && $styleDirection !== '' && isset(DesignRegistry::STYLE_DIRECTIONS[$styleDirection])
            ? $styleDirection
            : 'futuristic';

        $paletteKey = DesignRegistry::STYLE_TO_PALETTE[$style][0] ?? 'obsidian';
        $fontPairKey = DesignRegistry::STYLE_TO_FONTS[$style][0] ?? 'space-modern';
        $dir = 'ltr';

        if ($language === 'fa' && isset(DesignRegistry::LANGUAGE_OVERRIDE['fa'])) {
            $override = DesignRegistry::LANGUAGE_OVERRIDE['fa'];
            $fontPairKey = $override['font_pair'];
            $dir = $override['dir'];
        }

        $palette = DesignRegistry::PALETTES[$paletteKey] ?? DesignRegistry::PALETTES['obsidian'];
        $fonts = DesignRegistry::FONT_PAIRS[$fontPairKey] ?? DesignRegistry::FONT_PAIRS['space-modern'];

        return [
            'direction' => $style,
            'palette_key' => $paletteKey,
            'palette' => [
                'bg' => $palette['bg'],
                'surface' => $palette['surface'],
                'text' => $palette['text'],
                'muted' => $palette['muted'],
                'accent' => $palette['accent'],
                'accent2' => $palette['accent2'],
                'mode' => $palette['mode'],
            ],
            'fonts' => [
                'display' => $fonts['display'],
                'body' => $fonts['body'],
                'pair' => $fontPairKey,
            ],
            'radius' => (int) (DesignRegistry::STYLE_DIRECTIONS[$style]['radius'] ?? 16),
            'mode' => $palette['mode'],
            'dir' => $dir,
        ];
    }
}
