<?php

namespace Tests\Feature;

use App\Models\GenerationRun;
use App\Models\Project;
use App\Models\User;
use App\Services\Projects\PreviewPublisher;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Public preview serving: GET /api/v1/preview/{token} returns the published
 * static HTML artifact with a strict CSP (config/teka.php preview.csp starts
 * with "default-src 'none'") and nosniff. Wrong tokens are 404 JSON.
 */
class PreviewTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seedPlans();
    }

    public function test_generation_preview_is_served_as_html_with_strict_csp(): void
    {
        Storage::fake('previews');

        ['token' => $token] = $this->registerUser('Nova Operator', 'nova@teka.test');

        $create = $this->postJson('/api/v1/generations', [
            'mode' => 'prompt_to_website',
            'prompt' => 'A futuristic SaaS website for Nova',
        ], $this->bearer($token));

        $create->assertCreated();

        $run = GenerationRun::query()->findOrFail((string) $create->json('id'));
        $this->assertSame('succeeded', $run->status);
        $this->assertNotNull($run->preview_token);

        $response = $this->getJson('/api/v1/preview/'.$run->preview_token);

        $response->assertOk();
        $this->assertSame('text/html; charset=UTF-8', $response->headers->get('Content-Type'));
        $this->assertStringContainsString("default-src 'none'", (string) $response->headers->get('Content-Security-Policy'));
        $this->assertSame('nosniff', $response->headers->get('X-Content-Type-Options'));

        // The published artifact itself is served (starts as an HTML document).
        $this->assertStringStartsWith('<!DOCTYPE html>', (string) $response->getContent());
        $this->assertStringContainsString('<h1>', (string) $response->getContent());
    }

    public function test_project_preview_is_served_from_the_published_artifact(): void
    {
        Storage::fake('previews');

        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $project = Project::factory()->create(['user_id' => $user->id]);

        $token = 'projpreview'.bin2hex(random_bytes(8));
        $project->forceFill(['preview_token' => $token])->save();

        // Publish through the real service API (writes {token}.html to the previews disk).
        app(PreviewPublisher::class)->publish('<h1>ok</h1>', $token);

        $response = $this->getJson('/api/v1/preview/'.$token);

        $response->assertOk();
        $this->assertSame('text/html; charset=UTF-8', $response->headers->get('Content-Type'));
        $this->assertStringContainsString("default-src 'none'", (string) $response->headers->get('Content-Security-Policy'));
        $this->assertSame('nosniff', $response->headers->get('X-Content-Type-Options'));
        $this->assertSame('<h1>ok</h1>', (string) $response->getContent());
    }

    public function test_unknown_token_returns_404_json(): void
    {
        $response = $this->getJson('/api/v1/preview/definitely-not-a-real-token');

        $response->assertStatus(404);
        $response->assertJsonStructure(['message']);
    }
}
