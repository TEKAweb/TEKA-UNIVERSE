<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\NotificationResource;
use App\Models\Notification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class NotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $notifications = Notification::query()
            ->where('user_id', $request->user()->id)
            ->orderByDesc('id')
            ->get();

        return response()->json([
            'data' => NotificationResource::collection($notifications->all())->resolve(),
        ]);
    }

    public function markRead(Request $request, Notification $notification): Response
    {
        // Ownership check: other users' notifications must not leak as 403 —
        // return 404 so ids stay unguessable (docs/API.md conventions).
        abort_unless($notification->user_id === $request->user()->id, 404);

        $notification->forceFill(['read_at' => now()])->save();

        return response()->noContent();
    }

    public function markAllRead(Request $request): Response
    {
        Notification::query()
            ->where('user_id', $request->user()->id)
            ->whereNull('read_at')
            ->update(['read_at' => now()]);

        return response()->noContent();
    }
}
