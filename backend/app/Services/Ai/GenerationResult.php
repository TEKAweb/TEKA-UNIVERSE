<?php

namespace App\Services\Ai;

/**
 * Plain output DTO produced by a driver. The Gateway re-validates the
 * manifest before persisting anything (never fabricate a successful run).
 */
final class GenerationResult
{
    public function __construct(
        public array $manifest,
        public array $pages,
        public string $driver,
        public array $stages = [],
        public int $tokensIn = 0,
        public int $tokensOut = 0,
    ) {
    }
}
