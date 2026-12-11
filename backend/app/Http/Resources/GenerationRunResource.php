<?php

namespace App\Http\Resources;

use App\Models\GenerationEvent;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class GenerationRunResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'mode' => $this->mode,
            'prompt' => $this->prompt,
            'style_direction' => $this->style_direction,
            'language' => $this->language,
            'status' => $this->status,
            'driver' => $this->driver,
            'stages' => $this->stages,
            'result_pages' => $this->result_pages,
            'result_manifest' => $this->when($this->result_manifest !== null, $this->result_manifest),
            'tokens_in' => (int) $this->tokens_in,
            'tokens_out' => (int) $this->tokens_out,
            'credits_spent' => (int) $this->credits_spent,
            'error' => $this->error,
            'preview_url' => $this->when(
                filled($this->preview_token),
                fn (): string => url("/api/v1/preview/{$this->preview_token}"),
            ),
            'events' => $this->when(
                $this->relationLoaded('events'),
                fn (): array => $this->events->map(
                    fn (GenerationEvent $event): array => [
                        'id' => $event->id,
                        'stage' => $event->stage,
                        'message' => $event->message,
                        'level' => $event->level,
                        'payload' => $event->payload,
                        'created_at' => $event->created_at?->toISOString(),
                    ],
                )->all(),
            ),
            'created_at' => $this->created_at?->toISOString(),
        ];
    }
}
