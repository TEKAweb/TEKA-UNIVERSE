<?php

namespace Tests\Feature;

use App\Models\GenerationRun;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CreditsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seedPlans();
    }

    public function test_generation_without_credits_returns_402_and_charges_nothing(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        // Zero balance set directly on the wallet model (allowance reset date
        // stays in the future, so the lazy reset cannot sneak credits in).
        $wallet = $user->walletOrFail();
        $wallet->forceFill(['balance' => 0])->save();

        $response = $this->postJson('/api/v1/generations', [
            'mode' => 'prompt_to_website',
            'prompt' => 'A tiny dashboard for tracking coffee brews',
        ]);

        $response->assertStatus(402);
        $response->assertJsonPath('code', 'insufficient_credits');
        $this->assertStringContainsString('Insufficient credits', (string) $response->json('message'));

        // No orphan run, no charge, balance untouched.
        $this->assertSame(0, GenerationRun::query()->where('user_id', $user->id)->count());
        $this->assertSame(0, (int) $wallet->fresh()->balance);
        $this->assertSame(0, $user->wallet()->firstOrFail()->transactions()->count());
    }

    public function test_transactions_endpoint_returns_the_ledger_paginated(): void
    {
        ['user' => $user, 'token' => $token] = $this->registerUser('Nova Operator', 'nova@teka.test');

        $response = $this->getJson('/api/v1/credits/transactions', [
            'Authorization' => 'Bearer '.$token,
        ]);

        $response->assertOk();
        $response->assertJsonStructure([
            'data',
            'meta' => ['current_page', 'last_page', 'per_page', 'total'],
        ]);

        $signupBonus = (int) config('teka.credits.signup_bonus');

        $this->assertSame(1, $response->json('meta.total'));
        $this->assertSame('signup_bonus', $response->json('data.0.reason'));
        $this->assertSame($signupBonus, $response->json('data.0.amount'));
        $this->assertSame($signupBonus, $response->json('data.0.balance_after'));
    }
}
