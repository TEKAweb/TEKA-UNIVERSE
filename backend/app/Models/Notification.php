<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Product notifications (welcome, generation finished, …).
 *
 * Note: this is TEKA's own notifications table (docs/DATABASE.md) — it is not
 * Laravel's database notification channel table. Create rows directly via
 * this model instead of calling $user->notify().
 */
final class Notification extends Model
{
    use HasUlids;

    public const UPDATED_AT = null;

    /** @var list<string> */
    protected $fillable = [
        'user_id',
        'type',
        'title',
        'body',
        'data',
        'read_at',
    ];

    protected $table = 'notifications';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'data' => 'array',
            'read_at' => 'datetime',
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
}
