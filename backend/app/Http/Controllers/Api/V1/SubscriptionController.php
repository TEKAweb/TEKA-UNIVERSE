<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\PlanResource;
use App\Http\Resources\SubscriptionResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class SubscriptionController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        $subscription = $request->user()->subscription()->with('plan')->first();

        return response()->json([
            'subscription' => $subscription !== null ? new SubscriptionResource($subscription) : null,
            'plan' => $subscription?->plan !== null ? new PlanResource($subscription->plan) : null,
        ]);
    }

    /**
     * Plan switching requires a payment provider — deliberately not faked
     * (docs/API.md: "explicit, never faked").
     */
    public function subscribe(): JsonResponse
    {
        return response()->json([
            'code' => 'payments_pending_integration',
            'message' => 'Payment provider integration is pending. Plan switching will be enabled with checkout.',
        ], 501);
    }
}
