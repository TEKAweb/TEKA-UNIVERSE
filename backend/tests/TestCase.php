<?php

namespace Tests;

use App\Models\Plan;
use App\Models\User;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Str;

abstract class TestCase extends BaseTestCase
{
    use CreatesApplication;

    /**
     * Seed the three plans exactly as DatabaseSeeder does (RefreshDatabase
     * runs migrations but never seeders). Register/subscription flows depend
     * on the `free` plan row existing.
     */
    protected function seedPlans(): void
    {
        $plans = [
            [
                'code' => 'free',
                'name' => 'Free',
                'description' => 'Everything you need to imagine your first universe.',
                'credits_monthly' => 200,
                'max_projects' => 3,
                'features' => ['exports' => 'basic', 'support' => 'community', 'custom_domains' => false],
                'sort' => 1,
            ],
            [
                'code' => 'pro',
                'name' => 'Pro',
                'description' => 'For builders shipping client work.',
                'credits_monthly' => 2000,
                'max_projects' => 50,
                'features' => ['exports' => 'full', 'support' => 'priority', 'custom_domains' => true],
                'sort' => 2,
            ],
            [
                'code' => 'business',
                'name' => 'Business',
                'description' => 'Studios and teams: the full universe.',
                'credits_monthly' => 6000,
                'max_projects' => 250,
                'features' => ['exports' => 'full', 'support' => 'dedicated', 'custom_domains' => true, 'team_seats' => 10],
                'sort' => 3,
            ],
        ];

        foreach ($plans as $plan) {
            Plan::create(array_merge($plan, [
                'price_monthly' => null, // pricing pending payment integration — never fabricated
                'pricing_status' => 'pending_integration',
                'is_active' => true,
            ]));
        }
    }

    /**
     * Register a user through the public API (so the signup bonus, wallet and
     * subscription wiring all run) and return the model + Bearer token.
     *
     * @return array{user: User, token: string}
     */
    protected function registerUser(string $name = 'Nova Operator', ?string $email = null, string $password = 'Password123!'): array
    {
        $email ??= Str::lower(Str::slug($name)).'-'.Str::lower(Str::random(8)).'@teka.test';

        $response = $this->postJson('/api/v1/auth/register', [
            'name' => $name,
            'email' => $email,
            'password' => $password,
            'password_confirmation' => $password,
        ]);

        $response->assertCreated();

        $user = User::query()->where('email', $email)->firstOrFail();

        return ['user' => $user, 'token' => (string) $response->json('token')];
    }

    /**
     * A Bearer-token auth header array for a real (persistent) token.
     *
     * @return array<string, string>
     */
    protected function bearer(string $token): array
    {
        return ['Authorization' => 'Bearer '.$token];
    }
}
