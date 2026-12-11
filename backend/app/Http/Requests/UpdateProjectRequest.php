<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

final class UpdateProjectRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if ($this->has('name')) {
            $this->merge(['name' => trim((string) $this->input('name'))]);
        }
    }

    /**
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'string', 'min:2', 'max:80'],
            'description' => ['sometimes', 'nullable', 'string', 'max:500'],
            'category' => ['sometimes', 'string', 'in:website,landing,portfolio,shop,dashboard,blog,other'],
            'status' => ['sometimes', 'string', 'in:draft,published,archived'],
            'manifest' => ['sometimes', 'array'],
            'manifest.version' => ['sometimes', 'in:1'],
        ];
    }
}
