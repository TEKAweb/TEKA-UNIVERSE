<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class StoreGenerationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        return [
            'mode' => ['required', 'string', 'in:prompt_to_website,prompt_to_component,prompt_to_section,prompt_to_layout,ai_redesign,ai_refactor,ai_bug_fix,content_generation'],
            'prompt' => ['required', 'string', 'max:8192'],
            'style_direction' => ['nullable', 'string', 'max:40'],
            'language' => ['sometimes', 'nullable', 'string', 'in:en,fa'],
        ];
    }
}
