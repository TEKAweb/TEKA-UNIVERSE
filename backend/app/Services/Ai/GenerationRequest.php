<?php

namespace App\Services\Ai;

/**
 * Plain input DTO for a generation pipeline execution.
 */
final class GenerationRequest
{
    public function __construct(
        public readonly string $mode,
        public readonly string $prompt,
        public readonly ?string $styleDirection = null,
        public readonly string $language = 'en',
        public readonly ?array $contextManifest = null,
    ) {
    }
}
