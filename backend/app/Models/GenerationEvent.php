<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

final class GenerationEvent extends Model
{
    public const UPDATED_AT = null; // append-only event feed: created_at only

    /** @var list<string> */
    protected $fillable = [
        'run_id',
        'stage',
        'message',
        'level',
        'payload',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'payload' => 'array',
        ];
    }

    public function run(): BelongsTo
    {
        return $this->belongsTo(GenerationRun::class, 'run_id');
    }
}
