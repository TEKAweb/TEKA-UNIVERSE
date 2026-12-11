<?php

namespace App\Services\Ai;

use App\Models\GenerationEvent;
use App\Models\GenerationRun;

/**
 * Stage reporting bridge: every pipeline stage appends a GenerationEvent
 * (the streaming-friendly feed) and records {key, status, ms} timing on the
 * run's stages column.
 */
final class StageReporter
{
    private float $lastTimestamp;

    public function __construct(private readonly GenerationRun $run)
    {
        $this->lastTimestamp = microtime(true);
    }

    public function stage(string $key, string $message, array $payload = [], string $level = 'info'): void
    {
        $now = microtime(true);
        $ms = (int) round(($now - $this->lastTimestamp) * 1000);
        $this->lastTimestamp = $now;

        $message = mb_substr($message, 0, 240);

        $this->run->addEvent($key, $message, $level, $payload !== [] ? $payload : null);

        $stages = is_array($this->run->stages) ? $this->run->stages : [];
        $stages[] = [
            'key' => $key,
            'status' => $level === 'error' ? 'error' : 'done',
            'ms' => $ms,
        ];

        $this->run->stages = $stages;
        $this->run->save();
    }

    /**
     * Snapshot of the timings recorded so far.
     *
     * @return list<array<string, mixed>>
     */
    public function snapshot(): array
    {
        return is_array($this->run->stages) ? $this->run->stages : [];
    }
}
