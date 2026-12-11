<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\UpdateProfileRequest;
use App\Http\Resources\ActivityResource;
use App\Http\Resources\UserResource;
use App\Models\ActivityLog;
use App\Models\GenerationRun;
use App\Models\Project;
use App\Services\Credits\CreditLedger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class MeController extends Controller
{
    public function __construct(private readonly CreditLedger $credits)
    {
    }

    public function index(Request $request): JsonResponse
    {
        return response()->json([
            'user' => new UserResource($request->user()),
        ]);
    }

    public function update(UpdateProfileRequest $request): JsonResponse
    {
        $user = $request->user();

        $user->fill($request->validated());
        $user->save();

        return response()->json([
            'user' => new UserResource($user->fresh()),
        ]);
    }

    public function stats(Request $request): JsonResponse
    {
        $user = $request->user();

        $wallet = $this->credits->ensureWallet($user);

        $storageBytes = (int) Project::query()
            ->where('user_id', $user->id)
            ->get(['manifest'])
            ->sum(fn (Project $project): int => strlen((string) json_encode($project->manifest)));

        $recentActivity = ActivityLog::query()
            ->where('user_id', $user->id)
            ->orderByDesc('id')
            ->limit(8)
            ->get();

        return response()->json([
            'stats' => [
                'projects_count' => Project::query()->where('user_id', $user->id)->count(),
                'generations_this_month' => GenerationRun::query()
                    ->where('user_id', $user->id)
                    ->where('created_at', '>=', now()->startOfMonth())
                    ->count(),
                'credits_balance' => (int) $wallet->balance,
                'storage_used_kb' => (int) ($storageBytes / 1024),
                'recent_activity' => ActivityResource::collection($recentActivity->all())->resolve(),
            ],
        ]);
    }
}
