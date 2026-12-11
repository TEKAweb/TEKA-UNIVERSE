<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

final class GenerationRun extends Model
{
    use HasUlids;

    /** @var list<string> */
    protected $fillable = [
        'user_id',
        'project_id',
        'mode',
        'prompt',
        'style_direction',
        'language',
        'status',
        'driver',
        'stages',
        'result_manifest',
        'result_pages',
        'tokens_in',
        'tokens_out',
        'credits_spent',
        'error',
        'preview_token',
        'started_at',
        'finished_at',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'stages' => 'array',
            'result_manifest' => 'array',
            'result_pages' => 'array',
            'tokens_in' => 'integer',
            'tokens_out' => 'integer',
            'credits_spent' => 'integer',
            'started_at' => 'datetime',
            'finished_at' => 'datetime',
        ];
    }

    public function getRouteKeyName(): string
    {
        return 'id'; // ULID
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function events(): HasMany
    {
        return $this->hasMany(GenerationEvent::class, 'run_id')->orderBy('id');
    }

    /**
     * Append a pipeline event (the streaming-friendly feed consumed by the
     * generate wizard) and return it.
     */
    public function addEvent(string $stage, string $message, string $level = 'info', ?array $payload = null): GenerationEvent
    {
        return $this->events()->create([
            'stage' => $stage,
            'message' => $message,
            'level' => $level,
            'payload' => $payload,
        ]);
    }
}
