<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\LoginRequest;
use App\Http\Requests\RegisterRequest;
use App\Http\Resources\PlanResource;
use App\Http\Resources\SubscriptionResource;
use App\Http\Resources\UserResource;
use App\Http\Resources\WalletResource;
use App\Models\Notification;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\User;
use App\Services\Credits\CreditLedger;
use App\Support\Audit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

final class AuthController extends Controller
{
    public function __construct(private readonly CreditLedger $credits)
    {
    }

    public function register(RegisterRequest $request): JsonResponse
    {
        $data = $request->validated();

        $user = User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'password' => $data['password'], // hashed by the model cast
        ]);

        $freePlan = Plan::query()->where('code', 'free')->first();

        if ($freePlan !== null) {
            Subscription::create([
                'user_id' => $user->id,
                'plan_id' => $freePlan->id,
                'status' => 'active',
                'current_period_start' => null,
                'current_period_end' => null,
            ]);
        }

        $signupBonus = (int) config('teka.credits.signup_bonus', 0);

        if ($signupBonus > 0) {
            $this->credits->grant($user, $signupBonus, 'signup_bonus');
        }

        Notification::create([
            'user_id' => $user->id,
            'type' => 'welcome',
            'title' => 'Welcome to TEKA UNIVERSE',
            'body' => 'Describe any site in a single prompt and the generator will plan, design and build it page by page. Your signup credits are already on your balance — open Generate to start.',
            'data' => null,
        ]);

        Audit::log('auth.register', $user, [], $user);

        return response()->json([
            'user' => new UserResource($user),
            'token' => $user->createToken('spa')->plainTextToken,
        ], 201);
    }

    public function login(LoginRequest $request): JsonResponse
    {
        $data = $request->validated();

        $user = User::query()->where('email', $data['email'])->first();

        if ($user === null || ! Hash::check((string) $data['password'], (string) $user->password)) {
            return response()->json([
                'message' => 'Invalid credentials.',
                'errors' => ['email' => ['Invalid credentials.']],
            ], 422);
        }

        Audit::log('auth.login', $user, [], $user);

        return response()->json([
            'user' => new UserResource($user),
            'token' => $user->createToken('spa')->plainTextToken,
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()?->delete();

        return response()->json([
            'message' => 'Logged out.',
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user();

        // Reading the wallet applies the lazy monthly allowance reset and
        // creates the wallet when missing (docs/DATABASE.md integrity rule 3).
        $wallet = $this->credits->ensureWallet($user);

        $subscription = $user->subscription()->with('plan')->first();

        if ($subscription === null) {
            $freePlan = Plan::query()->where('code', 'free')->first();

            if ($freePlan !== null) {
                $subscription = Subscription::create([
                    'user_id' => $user->id,
                    'plan_id' => $freePlan->id,
                    'status' => 'active',
                    'current_period_start' => null,
                    'current_period_end' => null,
                ]);
                $subscription->setRelation('plan', $freePlan);
            }
        }

        return response()->json([
            'user' => new UserResource($user),
            'wallet' => new WalletResource($wallet),
            'subscription' => $subscription !== null ? new SubscriptionResource($subscription) : null,
            'plan' => $subscription?->plan !== null ? new PlanResource($subscription->plan) : null,
        ]);
    }
}
