<?php

use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\CreditController;
use App\Http\Controllers\Api\V1\GenerationRunController;
use App\Http\Controllers\Api\V1\MeController;
use App\Http\Controllers\Api\V1\NotificationController;
use App\Http\Controllers\Api\V1\PlanController;
use App\Http\Controllers\Api\V1\PreviewController;
use App\Http\Controllers\Api\V1\ProjectController;
use App\Http\Controllers\Api\V1\ProjectVersionController;
use App\Http\Controllers\Api\V1\SubscriptionController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| TEKA UNIVERSE API (v1)
|--------------------------------------------------------------------------
| Contract: docs/API.md. The `api` middleware group (throttle:api 60/min,
| EnsureJsonAccept) is applied automatically by bootstrap/app.php. Auth
| endpoints add a tighter 10/min limiter, preview serving 120/min and
| generation creation 10/min (limiters defined in AppServiceProvider).
*/

Route::prefix('v1')->group(function (): void {

    // --- Public: auth (10/min per IP) ------------------------------------------
    Route::middleware('throttle:auth')->group(function (): void {
        Route::post('/auth/register', [AuthController::class, 'register']);
        Route::post('/auth/login', [AuthController::class, 'login']);
    });

    // --- Public: plans & preview -------------------------------------------------
    Route::get('/plans', [PlanController::class, 'index']);
    Route::get('/preview/{token}', PreviewController::class)->middleware('throttle:preview');

    // --- Authenticated -----------------------------------------------------------
    Route::middleware('auth:sanctum')->group(function (): void {

        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::get('/auth/me', [AuthController::class, 'me']);

        Route::get('/me', [MeController::class, 'index']);
        Route::patch('/me', [MeController::class, 'update']);
        Route::get('/me/stats', [MeController::class, 'stats']);

        Route::get('/me/subscription', [SubscriptionController::class, 'show']);
        Route::post('/me/subscription', [SubscriptionController::class, 'subscribe']);

        Route::get('/credits', [CreditController::class, 'show']);
        Route::get('/credits/transactions', [CreditController::class, 'transactions']);

        Route::apiResource('projects', ProjectController::class);
        Route::post('/projects/{project}/duplicate', [ProjectController::class, 'duplicate']);
        Route::post('/projects/{project}/archive', [ProjectController::class, 'archive']);
        Route::post('/projects/{project}/unarchive', [ProjectController::class, 'unarchive']);
        Route::post('/projects/{project}/touch', [ProjectController::class, 'touch']);

        Route::get('/projects/{project}/versions', [ProjectVersionController::class, 'index']);
        Route::post('/projects/{project}/versions', [ProjectVersionController::class, 'store']);
        Route::post('/projects/{project}/versions/{version}/restore', [ProjectVersionController::class, 'restore']);

        Route::get('/generations', [GenerationRunController::class, 'index']);
        Route::post('/generations', [GenerationRunController::class, 'store'])->middleware('throttle:generations');
        Route::get('/generations/{generationRun}', [GenerationRunController::class, 'show']);
        Route::post('/generations/{generationRun}/cancel', [GenerationRunController::class, 'cancel']);
        Route::post('/generations/{generationRun}/accept', [GenerationRunController::class, 'accept']);

        Route::get('/notifications', [NotificationController::class, 'index']);
        Route::post('/notifications/{notification}/read', [NotificationController::class, 'markRead']);
        Route::post('/notifications/read-all', [NotificationController::class, 'markAllRead']);
    });
});
