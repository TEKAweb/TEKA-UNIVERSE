<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Http\Request;

/**
 * Append-only audit trail (docs/DATABASE.md). No updates, no deletes.
 * Never log raw prompts — only run metadata (privacy, docs/SECURITY.md §8).
 */
final class ActivityLog extends Model
{
    public const UPDATED_AT = null;

    /** @var list<string> */
    protected $fillable = [
        'user_id',
        'action',
        'subject_type',
        'subject_id',
        'meta',
        'ip',
        'user_agent',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'meta' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    public static function logAction(string $action, ?Model $subject = null, array $meta = [], ?User $user = null): self
    {
        /** @var Request|null $request */
        $request = app()->bound('request') ? request() : null;

        return static::create([
            'user_id' => $user?->id ?? auth()->id(),
            'action' => $action,
            'subject_type' => $subject !== null ? $subject->getMorphClass() : null,
            'subject_id' => $subject?->getKey(),
            'meta' => $meta !== [] ? $meta : null,
            'ip' => $request?->ip(),
            'user_agent' => mb_substr((string) ($request?->userAgent() ?? ''), 0, 500),
        ]);
    }
}
