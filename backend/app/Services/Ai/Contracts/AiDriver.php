<?php

namespace App\Services\Ai\Contracts;

use App\Services\Ai\GenerationRequest;
use App\Services\Ai\GenerationResult;
use App\Services\Ai\StageReporter;

/**
 * Driver contract (docs/AI-ORCHESTRATION.md §1):
 * `name()`, `isAvailable()`, `run(GenerationRequest, StageReporter): GenerationResult`.
 */
interface AiDriver
{
    public function name(): string;

    public function isAvailable(): bool;

    public function run(GenerationRequest $request, StageReporter $reporter): GenerationResult;
}
