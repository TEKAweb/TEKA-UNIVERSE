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

        $message = mb_substr(self::sanitizeUtf8($message), 0, 240);
        $payload = self::sanitizeUtf8($payload);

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
     * Defensive UTF-8 scrub — a single malformed byte must never break the
     * event feed's JSON encoding (GenerationEvent payload cast). Values that
     * are already valid UTF-8 pass through byte-for-byte.
     */
    private static function sanitizeUtf8(mixed $value): mixed
    {
        if (is_string($value)) {
            $scrubbed = @iconv('UTF-8', 'UTF-8//IGNORE', $value);

            return $scrubbed === false ? (string) preg_replace('/[^\x20-\x7E\x0A\x0D]/u', '', $value) : $scrubbed;
        }

        if (is_array($value)) {
            return array_map(static fn (mixed $v): mixed => self::sanitizeUtf8($v), $value);
        }

        return $value;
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
