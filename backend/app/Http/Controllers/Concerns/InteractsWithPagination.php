<?php

namespace App\Http\Controllers\Concerns;

use Illuminate\Http\Request;

trait InteractsWithPagination
{
    /**
     * Resolve `per_page` from the query string, clamped to 1..50
     * (docs/API.md §Conventions: per_page ≤ 50).
     */
    protected function perPage(Request $request, int $default = 25): int
    {
        $perPage = (int) $request->query('per_page', (string) $default);

        return max(1, min($perPage, 50));
    }

    /**
     * Standard pagination meta block shared by all paginated list endpoints.
     *
     * @return array<string, int>
     */
    protected function paginationMeta(\Illuminate\Contracts\Pagination\LengthAwarePaginator $paginator): array
    {
        return [
            'current_page' => $paginator->currentPage(),
            'last_page' => $paginator->lastPage(),
            'per_page' => $paginator->perPage(),
            'total' => $paginator->total(),
        ];
    }
}
