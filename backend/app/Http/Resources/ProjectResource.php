<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;

final class ProjectResource extends ProjectCardResource
{
    /**
     * Card fields + the full manifest.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return array_merge(parent::toArray($request), [
            'manifest' => $this->manifest ?? [],
            'created_at' => $this->created_at?->toISOString(),
        ]);
    }
}
