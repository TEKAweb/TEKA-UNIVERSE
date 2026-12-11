<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

final class User extends Authenticatable
{
    use HasApiTokens, HasFactory, HasUlids, Notifiable;

    /** @var list<string> */
    protected $fillable = [
        'name',
        'email',
        'password',
        'locale',
        'theme',
        'avatar_color',
        'is_admin',
        'last_seen_at',
    ];

    /** @var list<int|string> */
    protected $hidden = [
        'password',
        'remember_token',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_admin' => 'boolean',
            'last_seen_at' => 'datetime',
        ];
    }

    public function getRouteKeyName(): string
    {
        return 'id'; // ULID
    }

    public static function newFactory(): UserFactory
    {
        return UserFactory::new();
    }

    // --- Relationships ---------------------------------------------------------

    public function wallet(): HasOne
    {
        return $this->hasOne(CreditWallet::class);
    }

    public function projects(): HasMany
    {
        return $this->hasMany(Project::class);
    }

    public function subscriptions(): HasMany
    {
        return $this->hasMany(Subscription::class);
    }

    public function subscription(): HasOne
    {
        return $this->hasOne(Subscription::class)
            ->where('status', 'active')
            ->latestOfMany('created_at');
    }

    public function generationRuns(): HasMany
    {
        return $this->hasMany(GenerationRun::class);
    }

    // --- Helpers ---------------------------------------------------------------

    /**
     * Return the user's wallet, creating it lazily (with monthly-allowance
     * metadata) when it does not exist yet. Balance mutations still go
     * exclusively through App\Services\Credits\CreditLedger.
     */
    public function walletOrFail(): CreditWallet
    {
        $wallet = $this->wallet()->first();

        if ($wallet !== null) {
            return $wallet;
        }

        $wallet = new CreditWallet();
        $wallet->user_id = $this->id;
        $wallet->balance = 0;
        $wallet->monthly_allowance = $this->activePlan()?->credits_monthly ?? 0;
        $wallet->allowance_reset_at = now()->addDays((int) config('teka.credits.allowance_reset_days', 30))->toDateString();
        $wallet->save();

        return $wallet;
    }

    /**
     * The user's active subscription plan, if any.
     */
    public function activePlan(): ?Plan
    {
        return $this->subscription()->with('plan')->first()?->plan;
    }
}
