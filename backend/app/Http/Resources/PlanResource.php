<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class PlanResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'code' => $this->code,
            'name' => $this->name,
            'description' => $this->description,
            'price_monthly' => $this->price_monthly !== null ? (float) $this->price_monthly : null,
            'pricing_status' => $this->pricing_status,
            'credits_monthly' => (int) $this->credits_monthly,
            'max_projects' => (int) $this->max_projects,
            'features' => $this->features ?? [],
        ];
    }
}
