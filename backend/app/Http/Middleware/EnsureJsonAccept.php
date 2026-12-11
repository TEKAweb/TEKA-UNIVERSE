<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * API clients that omit the Accept header (raw sockets, curl defaults) still
 * deserve JSON error payloads instead of redirects — set it on the request
 * before routing/validation runs (docs/API.md §Conventions).
 */
final class EnsureJsonAccept
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->headers->has('Accept') || trim((string) $request->headers->get('Accept')) === '') {
            $request->headers->set('Accept', 'application/json');
        }

        return $next($request);
    }
}
