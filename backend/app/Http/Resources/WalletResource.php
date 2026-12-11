<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class WalletResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'balance' => (int) $this->balance,
            'monthly_allowance' => (int) $this->monthly_allowance,
            'allowance_reset_at' => $this->allowance_reset_at?->toDateString(),
        ];
    }
}
