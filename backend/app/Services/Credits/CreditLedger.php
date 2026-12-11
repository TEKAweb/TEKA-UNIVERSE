<?php

namespace App\Services\Credits;

use App\Exceptions\InsufficientCreditsException;
use App\Models\CreditTransaction;
use App\Models\CreditWallet;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * The ONLY place wallet balances are mutated (docs/SECURITY.md §9):
 * row-locked DB transaction, ledger row + balance update applied atomically.
 * Monthly allowance reset is applied lazily before any balance check.
 */
final class CreditLedger
{
    /**
     * Return the user's wallet, creating it if needed, and apply the lazy
     * monthly allowance reset. Used by read endpoints too (docs/DATABASE.md
     * integrity rule 3 — reset on wallet read, no cron dependency).
     */
    public function ensureWallet(User $user): CreditWallet
    {
        return DB::transaction(function () use ($user): CreditWallet {
            $wallet = $this->lockedWallet($user);
            $this->applyAllowanceReset($user, $wallet);

            return $wallet;
        });
    }

    /**
     * Add credits. Returns the new balance.
     */
    public function grant(User $user, int $amount, string $reason, ?string $referenceType = null, ?string $referenceId = null, array $meta = []): int
    {
        if ($amount <= 0) {
            throw new \InvalidArgumentException('Grant amount must be positive.');
        }

        return DB::transaction(function () use ($user, $amount, $reason, $referenceType, $referenceId, $meta): int {
            $wallet = $this->lockedWallet($user);
            $this->applyAllowanceReset($user, $wallet);

            $wallet->balance += $amount;
            $wallet->save();

            $this->recordTransaction($wallet, $amount, $reason, $referenceType, $referenceId, $meta);

            return (int) $wallet->balance;
        });
    }

    /**
     * Reserve credits for an action. Throws InsufficientCreditsException
     * when the balance (after any due allowance reset) is below $amount.
     * Returns the new balance.
     */
    public function charge(User $user, int $amount, string $reason, ?string $referenceType = null, ?string $referenceId = null, array $meta = []): int
    {
        if ($amount <= 0) {
            throw new \InvalidArgumentException('Charge amount must be positive.');
        }

        return DB::transaction(function () use ($user, $amount, $reason, $referenceType, $referenceId, $meta): int {
            $wallet = $this->lockedWallet($user);
            $this->applyAllowanceReset($user, $wallet);

            if ((int) $wallet->balance < $amount) {
                throw new InsufficientCreditsException(sprintf(
                    'Insufficient credits: this action costs %d credits but your balance is %d.',
                    $amount,
                    (int) $wallet->balance,
                ));
            }

            $wallet->balance -= $amount;
            $wallet->save();

            $this->recordTransaction($wallet, -$amount, $reason, $referenceType, $referenceId, $meta);

            return (int) $wallet->balance;
        });
    }

    /**
     * Refund previously charged credits (generation failure / cancellation).
     * Returns the new balance.
     */
    public function refund(User $user, int $amount, string $reason = 'generation_refund', ?string $referenceType = null, ?string $referenceId = null, array $meta = []): int
    {
        if ($amount <= 0) {
            return (int) $this->ensureWallet($user)->balance;
        }

        return $this->grant($user, $amount, $reason, $referenceType, $referenceId, $meta);
    }

    // -------------------------------------------------------------------------

    private function lockedWallet(User $user): CreditWallet
    {
        $wallet = CreditWallet::query()
            ->where('user_id', $user->id)
            ->lockForUpdate()
            ->first();

        if ($wallet !== null) {
            return $wallet;
        }

        $wallet = new CreditWallet();
        $wallet->user_id = $user->id;
        $wallet->balance = 0;
        $wallet->monthly_allowance = $this->monthlyAllowanceFor($user);
        $wallet->allowance_reset_at = now()
            ->addDays((int) config('teka.credits.allowance_reset_days', 30))
            ->toDateString();
        $wallet->save();

        return $wallet;
    }

    /**
     * Lazy monthly allowance reset: when the reset date is missing or in the
     * past, credit the plan's monthly allowance and push the reset date out.
     */
    private function applyAllowanceReset(User $user, CreditWallet $wallet): void
    {
        $today = now()->startOfDay();
        $resetAt = $wallet->allowance_reset_at?->copy()->startOfDay();

        $due = $resetAt === null || $resetAt->lessThan($today);

        if (! $due) {
            return;
        }

        $allowance = $this->monthlyAllowanceFor($user);

        if ($allowance > 0) {
            $wallet->monthly_allowance = $allowance;
            $wallet->balance += $allowance;
            $this->recordTransaction($wallet, $allowance, 'monthly_allowance');
        }

        $wallet->allowance_reset_at = $today
            ->copy()
            ->addDays((int) config('teka.credits.allowance_reset_days', 30))
            ->toDateString();
        $wallet->save();
    }

    private function monthlyAllowanceFor(User $user): int
    {
        $plan = $user->activePlan();

        return (int) ($plan?->credits_monthly ?? config('teka.plans.free.credits_monthly', 200));
    }

    private function recordTransaction(CreditWallet $wallet, int $amount, string $reason, ?string $referenceType = null, ?string $referenceId = null, array $meta = []): void
    {
        CreditTransaction::create([
            'wallet_id' => $wallet->id,
            'amount' => $amount,
            'balance_after' => (int) $wallet->balance,
            'reason' => $reason,
            'reference_type' => $referenceType,
            'reference_id' => $referenceId,
            'meta' => $meta !== [] ? $meta : null,
        ]);
    }
}
