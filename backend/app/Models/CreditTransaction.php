<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

final class CreditTransaction extends Model
{
    public const UPDATED_AT = null; // append-only ledger: created_at only

    /** @var list<string> */
    protected $fillable = [
        'wallet_id',
        'amount',
        'balance_after',
        'reason',
        'reference_type',
        'reference_id',
        'meta',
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

    public function wallet(): BelongsTo
    {
        return $this->belongsTo(CreditWallet::class, 'wallet_id');
    }
}
