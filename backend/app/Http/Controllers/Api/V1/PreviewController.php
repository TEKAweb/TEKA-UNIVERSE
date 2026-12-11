<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\GenerationRun;
use App\Models\Project;
use App\Services\Projects\PreviewPublisher;
use Illuminate\Http\Response;

/**
 * Public (unauthenticated) preview serving: GET /api/v1/preview/{token}.
 * Generated artifacts are static HTML rendered with a strict CSP — nothing
 * under the previews disk is ever executed server-side (docs/ARCHITECTURE §6).
 */
final class PreviewController extends Controller
{
    public function __invoke(string $token, PreviewPublisher $publisher): Response
    {
        $run = GenerationRun::query()->where('preview_token', $token)->first();

        $model = $run ?? Project::query()->where('preview_token', $token)->first();

        abort_unless($model !== null, 404, 'Preview not found.');

        $html = $publisher->render($model);

        abort_if($html === '', 404, 'Preview not found.');

        return response($html, 200, [
            'Content-Type' => 'text/html; charset=UTF-8',
            'Content-Security-Policy' => (string) config('teka.preview.csp'),
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
