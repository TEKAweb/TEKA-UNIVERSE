<?php

use App\Exceptions\InsufficientCreditsException;
use App\Exceptions\QuotaExceededException;
use App\Http\Middleware\EnsureJsonAccept;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->statefulApi();

        // First thing in the API group so every error payload is JSON,
        // even for clients that omit the Accept header.
        $middleware->api(prepend: [
            EnsureJsonAccept::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->render(function (AuthenticationException $e, Request $request) {
            return response()->json([
                'message' => 'Unauthenticated.',
            ], 401);
        });

        $exceptions->render(function (InsufficientCreditsException $e, Request $request) {
            return response()->json([
                'message' => $e->getMessage(),
                'code' => 'insufficient_credits',
            ], 402);
        });

        $exceptions->render(function (QuotaExceededException $e, Request $request) {
            return response()->json([
                'message' => $e->getMessage(),
                'code' => 'quota_exceeded',
            ], 422);
        });

        $exceptions->render(function (NotFoundHttpException $e, Request $request) {
            if ($request->is('api/*')) {
                return response()->json([
                    'message' => 'Resource not found.',
                ], 404);
            }
        });
    })
    ->create();
