<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class ProjectCardResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'slug' => $this->slug,
            'description' => $this->description,
            'category' => $this->category,
            'status' => $this->status,
            'tech_stack' => $this->tech_stack ?? [],
            'updated_at' => $this->updated_at?->toISOString(),
            'last_opened_at' => $this->last_opened_at?->toISOString(),
            'preview_url' => filled($this->preview_token)
                ? url("/api/v1/preview/{$this->preview_token}")
                : null,
            'theme_direction' => $this->manifest['theme']['direction'] ?? null,
            'page_count' => count($this->manifest['pages'] ?? []),
        ];
    }
}
