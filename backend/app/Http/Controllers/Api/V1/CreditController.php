<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Concerns\InteractsWithPagination;
use App\Http\Controllers\Controller;
use App\Models\CreditTransaction;
use App\Services\Credits\CreditLedger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CreditController extends Controller
{
    use InteractsWithPagination;

    public function __construct(private readonly CreditLedger $credits)
    {
    }

    public function show(Request $request): JsonResponse
    {
        // Reading the wallet applies the lazy monthly allowance reset
        // (docs/DATABASE.md integrity rule 3 — reset on wallet read).
        $wallet = $this->credits->ensureWallet($request->user());

        return response()->json([
            'balance' => (int) $wallet->balance,
            'monthly_allowance' => (int) $wallet->monthly_allowance,
            'resets_at' => $wallet->allowance_reset_at?->toDateString(),
        ]);
    }

    public function transactions(Request $request): JsonResponse
    {
        $wallet = $this->credits->ensureWallet($request->user());

        $items = $wallet->transactions()->paginate($this->perPage($request, 25));

        $rows = collect($items->items())->map(fn (CreditTransaction $transaction): array => [
            'id' => $transaction->id,
            'amount' => (int) $transaction->amount,
            'balance_after' => (int) $transaction->balance_after,
            'reason' => $transaction->reason,
            'meta' => $transaction->meta,
            'created_at' => $transaction->created_at?->toISOString(),
        ])->values()->all();

        return response()->json([
            'data' => $rows,
            'meta' => $this->paginationMeta($items),
        ]);
    }
}
