<?php

namespace Tests\Feature;

use App\Models\CreditWallet;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuthFlowTest extends TestCase
{
    use RefreshDatabase;

    public function test_register_returns_token_grants_signup_bonus_and_creates_free_subscription(): void
    {
        $this->seedPlans();

        $response = $this->postJson('/api/v1/auth/register', [
            'name' => 'Nova Operator',
            'email' => 'nova@teka.test',
            'password' => 'Password123!',
            'password_confirmation' => 'Password123!',
        ]);

        $response->assertCreated();

        $user = User::query()->where('email', 'nova@teka.test')->firstOrFail();

        // Token present (Sanctum personal access token).
        $token = (string) $response->json('token');
        $this->assertNotSame('', $token);

        // Wallet balance equals the configured signup bonus (150).
        $signupBonus = (int) config('teka.credits.signup_bonus');

        $this->assertSame($signupBonus, (int) CreditWallet::query()->where('user_id', $user->id)->value('balance'));

        $wallet = $this->getJson('/api/v1/credits', $this->bearer($token));
        $wallet->assertOk()->assertJsonPath('balance', $signupBonus);

        // The ledger has the signup_bonus row.
        $this->assertDatabaseHas('credit_transactions', [
            'reason' => 'signup_bonus',
            'amount' => $signupBonus,
            'balance_after' => $signupBonus,
        ]);

        // Subscription exists and points at the free plan.
        $subscription = Subscription::query()
            ->where('user_id', $user->id)
            ->where('status', 'active')
            ->firstOrFail();

        $this->assertSame(
            'free',
            Plan::query()->whereKey($subscription->plan_id)->value('code'),
        );
    }

    public function test_register_rejects_short_password_with_field_errors(): void
    {
        $this->seedPlans();

        $response = $this->postJson('/api/v1/auth/register', [
            'name' => 'Nova Operator',
            'email' => 'nova@teka.test',
            'password' => 'short',
            'password_confirmation' => 'short',
        ]);

        $response->assertStatus(422);
        $response->assertJsonStructure(['errors' => ['password']]);

        $errors = $response->json('errors');
        $this->assertNotEmpty($errors['password']);
        $this->assertIsArray($errors['password']);

        // No user row was created for a failed registration.
        $this->assertSame(0, User::query()->where('email', 'nova@teka.test')->count());
    }

    public function test_login_returns_token_with_correct_password(): void
    {
        $this->seedPlans();

        ['user' => $user] = $this->registerUser('Nova Operator', 'nova@teka.test');

        $response = $this->postJson('/api/v1/auth/login', [
            'email' => $user->email,
            'password' => 'Password123!',
        ]);

        $response->assertOk();
        $this->assertNotSame('', (string) $response->json('token'));
        $this->assertSame($user->email, $response->json('user.email'));
    }

    public function test_login_fails_with_wrong_password(): void
    {
        $this->seedPlans();

        ['user' => $user] = $this->registerUser('Nova Operator', 'nova@teka.test');

        $response = $this->postJson('/api/v1/auth/login', [
            'email' => $user->email,
            'password' => 'wrong-password',
        ]);

        $response->assertStatus(422);
        $this->assertSame('Invalid credentials.', $response->json('message'));
    }

    public function test_me_is_unauthenticated_without_a_token(): void
    {
        $response = $this->getJson('/api/v1/auth/me');

        $response->assertStatus(401);
        $response->assertJsonPath('message', 'Unauthenticated.');
    }

    public function test_me_returns_user_wallet_and_subscription_for_the_bearer_token(): void
    {
        $this->seedPlans();

        ['token' => $token] = $this->registerUser('Nova Operator', 'nova@teka.test');

        $response = $this->getJson('/api/v1/auth/me', $this->bearer($token));

        $response->assertOk();
        $response->assertJsonStructure([
            'user' => ['id', 'name', 'email'],
            'wallet' => ['balance', 'monthly_allowance', 'allowance_reset_at'],
            'subscription' => ['status', 'plan' => ['code']],
        ]);

        $this->assertSame('nova@teka.test', $response->json('user.email'));
        $this->assertSame((int) config('teka.credits.signup_bonus'), $response->json('wallet.balance'));
        $this->assertSame('active', $response->json('subscription.status'));
        $this->assertSame('free', $response->json('subscription.plan.code'));
        $this->assertSame('free', $response->json('plan.code'));
    }

    public function test_logout_revokes_the_current_token(): void
    {
        $this->seedPlans();

        ['token' => $token] = $this->registerUser('Nova Operator', 'nova@teka.test');
        $tokenId = \Laravel\Sanctum\PersonalAccessToken::findToken($token)->id;

        $logout = $this->postJson('/api/v1/auth/logout', [], $this->bearer($token));
        $logout->assertOk();
        $logout->assertJsonPath('message', 'Logged out.');

        // Note: a second in-process request would hit Laravel's RequestGuard
        // memoization (the guard instance is cached per test application), so
        // the revocation is asserted at the source of truth: the token row.
        $this->assertDatabaseMissing('personal_access_tokens', ['id' => $tokenId]);
    }
}
