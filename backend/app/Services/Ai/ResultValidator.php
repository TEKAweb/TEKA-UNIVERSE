<?php

namespace App\Services\Ai;

use App\Services\Ai\Local\DesignRegistry;
use InvalidArgumentException;

/**
 * Structural + allowlist validation. The Gateway never marks a run
 * `succeeded` without passing this check (docs/AI-ORCHESTRATION.md §6).
 */
final class ResultValidator
{
    /**
     * @param  array<string, mixed>  $manifest
     *
     * @throws InvalidArgumentException with an actionable message
     */
    public function validate(array $manifest): void
    {
        if (! isset($manifest['version']) || (int) $manifest['version'] !== 1) {
            throw new InvalidArgumentException('Manifest validation failed: "version" must be 1.');
        }

        $theme = $manifest['theme'] ?? null;
        if (! is_array($theme)) {
            throw new InvalidArgumentException('Manifest validation failed: "theme" object is required.');
        }

        $palette = $theme['palette'] ?? null;
        if (! is_array($palette) || ! isset($palette['bg'], $palette['surface'], $palette['text'], $palette['accent'])) {
            throw new InvalidArgumentException('Manifest validation failed: theme.palette must include bg, surface, text and accent tokens.');
        }

        $fonts = $theme['fonts'] ?? null;
        if (! is_array($fonts) || empty($fonts['display']) || empty($fonts['body'])) {
            throw new InvalidArgumentException('Manifest validation failed: theme.fonts must include display and body families.');
        }

        $pages = $manifest['pages'] ?? null;
        if (! is_array($pages) || $pages === []) {
            throw new InvalidArgumentException('Manifest validation failed: at least one page is required.');
        }

        $blockIds = [];

        foreach ($pages as $pageIndex => $page) {
            if (! is_array($page)) {
                throw new InvalidArgumentException(sprintf('Manifest validation failed: page at index %d must be an object.', $pageIndex));
            }

            if (empty($page['id']) || ! is_string($page['id'])) {
                throw new InvalidArgumentException(sprintf('Manifest validation failed: page at index %d is missing a string "id".', $pageIndex));
            }

            if (empty($page['name']) || ! is_string($page['name'])) {
                throw new InvalidArgumentException(sprintf('Manifest validation failed: page "%s" is missing a "name".', $page['id']));
            }

            if (! isset($page['path']) || ! is_string($page['path'])) {
                throw new InvalidArgumentException(sprintf('Manifest validation failed: page "%s" is missing a "path".', $page['id']));
            }

            $blocks = $page['blocks'] ?? null;
            if (! is_array($blocks)) {
                throw new InvalidArgumentException(sprintf('Manifest validation failed: page "%s" must contain a "blocks" array.', $page['id']));
            }

            foreach ($blocks as $blockIndex => $block) {
                if (! is_array($block)) {
                    throw new InvalidArgumentException(sprintf('Manifest validation failed: page "%s" block #%d must be an object.', $page['id'], $blockIndex));
                }

                $type = $block['type'] ?? null;
                if (! is_string($type) || ! in_array($type, DesignRegistry::BLOCK_TYPES, true)) {
                    throw new InvalidArgumentException(sprintf(
                        'Manifest validation failed: block type "%s" on page "%s" is not in the allowed registry (%s).',
                        is_string($type) ? $type : 'missing',
                        $page['id'],
                        implode(', ', DesignRegistry::BLOCK_TYPES),
                    ));
                }

                $blockId = $block['id'] ?? null;
                if (! is_string($blockId) || $blockId === '') {
                    throw new InvalidArgumentException(sprintf('Manifest validation failed: "%s" block #%d on page "%s" is missing a unique "id".', $type, $blockIndex, $page['id']));
                }

                if (isset($blockIds[$blockId])) {
                    throw new InvalidArgumentException(sprintf('Manifest validation failed: duplicate block id "%s" (also used on page "%s").', $blockId, $blockIds[$blockId]));
                }
                $blockIds[$blockId] = $page['id'];

                if (! is_array($block['props'] ?? null)) {
                    throw new InvalidArgumentException(sprintf('Manifest validation failed: block "%s" ("%s") is missing a "props" object.', $blockId, $type));
                }
            }
        }
    }
}
