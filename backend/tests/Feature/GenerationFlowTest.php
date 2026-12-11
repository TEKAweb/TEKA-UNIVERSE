<?php

namespace Tests\Feature;

use App\Models\CreditTransaction;
use App\Models\GenerationEvent;
use App\Models\GenerationRun;
use App\Models\Project;
use App\Jobs\ProcessGeneration;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * The full local-engine generation pipeline. QUEUE_CONNECTION=sync in
 * phpunit.xml, so the ProcessGeneration job runs inline during POST
 * /generations. Note: with the sync driver the queued job serializes the run
 * model and executes on a fresh DB instance, so the POST response body can
 * still show the pre-dispatch state ("queued") even though the pipeline has
 * already finished — the authoritative state is read via
 * GET /generations/{id} and the database. The response shape itself is the
 * flat GenerationRunResource (no "run" wrapper) — asserted accordingly.
 */
class GenerationFlowTest extends TestCase
{
    use RefreshDatabase;

    protected $user;

    protected $token;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seedPlans();
        Storage::fake('previews'); // gateway artifacts must not leak to disk

        ['user' => $this->user, 'token' => $this->token] = $this->registerUser('Nova Operator', 'nova@teka.test');
    }

    public function test_prompt_to_website_run_succeeds_charges_credits_and_publishes_a_preview(): void
    {
        $cost = (int) config('teka.credits.costs.prompt_to_website');

        $create = $this->postJson('/api/v1/generations', [
            'mode' => 'prompt_to_website',
            'prompt' => 'A futuristic SaaS website for Nova',
        ], $this->bearer($this->token));

        $create->assertCreated();

        $runId = (string) $create->json('id');
        $this->assertNotSame('', $runId);
        $this->assertSame('prompt_to_website', $create->json('mode'));
        $this->assertSame($cost, $create->json('credits_spent'));

        // The run is finished by the time we poll it (sync dispatch).
        $show = $this->getJson("/api/v1/generations/{$runId}", $this->bearer($this->token));
        $show->assertOk();

        $run = (array) $show->json();

        $this->assertSame('succeeded', $run['status']);
        $this->assertSame('teka-local-v1', $run['driver']);
        $this->assertNotNull($run['result_manifest'] ?? null);
        $this->assertSame(1, $run['result_manifest']['version']);
        $this->assertNotEmpty($run['result_manifest']['pages']);
        $this->assertNotEmpty($run['result_manifest']['pages'][0]['blocks']);
        $this->assertSame('futuristic', $run['result_manifest']['theme']['direction']);

        // The event feed is included and populated by the 10-stage pipeline.
        $this->assertGreaterThanOrEqual(8, count($run['events']));

        // Preview artifact published with a token.
        $this->assertArrayHasKey('preview_url', $run);
        $this->assertStringContainsString('/api/v1/preview/', (string) $run['preview_url']);

        $runModel = GenerationRun::query()->findOrFail($runId);
        $this->assertNotNull($runModel->preview_token);
        Storage::disk('previews')->assertExists($runModel->preview_token.'.html');

        // Exactly the configured cost was charged from the wallet.
        $this->assertSame(
            (int) config('teka.credits.signup_bonus') - $cost,
            (int) $this->user->wallet()->firstOrFail()->balance,
        );

        $this->assertDatabaseHas('credit_transactions', [
            'reason' => 'generation_charge',
            'amount' => -$cost,
        ]);

        $this->assertGreaterThanOrEqual(
            8,
            GenerationEvent::query()->where('run_id', $runId)->count(),
        );
    }

    public function test_persian_prompt_generates_an_rtl_manifest_with_vazirmatn(): void
    {
        $create = $this->postJson('/api/v1/generations', [
            'mode' => 'prompt_to_website',
            'prompt' => 'یک وبسایت رستوران لوکس به نام رامینه',
            'language' => 'fa',
        ], $this->bearer($this->token));

        $create->assertCreated();
        $runId = (string) $create->json('id');

        $show = $this->getJson("/api/v1/generations/{$runId}", $this->bearer($this->token));
        $show->assertOk();

        // If the run failed, surface the driver's error and stage feed so the
        // CI diff shows the root cause, not just the status mismatch.
        $this->assertSame('succeeded', $show->json('status'), 'run diagnostics: '.json_encode([
            'status' => $show->json('status'),
            'error' => $show->json('error'),
            'driver' => $show->json('driver'),
            'events' => array_map(static fn (array $e): string => $e['stage'].': '.$e['message'], $show->json('events') ?? []),
        ], JSON_UNESCAPED_UNICODE));
        $this->assertSame('fa', $show->json('language'));
        $this->assertSame('rtl', $show->json('result_manifest.theme.dir'));
        $this->assertSame('Vazirmatn', $show->json('result_manifest.theme.fonts.display'));
    }

    public function test_accept_turns_a_succeeded_run_into_a_project(): void
    {
        $runId = $this->createSucceededRun();

        $run = GenerationRun::query()->findOrFail($runId);
        $this->assertSame('succeeded', $run->status);

        $response = $this->postJson("/api/v1/generations/{$runId}/accept", [
            'name' => 'Nova Site',
        ], $this->bearer($this->token));

        $response->assertCreated();
        $projectId = (string) $response->json('id');

        $project = Project::query()->findOrFail($projectId);
        $this->assertSame('Nova Site', $project->name);
        $this->assertSame($this->user->id, $project->user_id);
        $this->assertSame($run->result_manifest, $project->manifest);
        $this->assertNotEmpty($project->manifest['pages'][0]['blocks'] ?? []);

        // The run now points at the accepted project.
        $this->assertSame($projectId, (string) $run->fresh()->project_id);
    }

    public function test_cancel_refunds_the_reserved_credits(): void
    {
        Bus::fake([ProcessGeneration::class]);

        $cost = (int) config('teka.credits.costs.prompt_to_website');

        $create = $this->postJson('/api/v1/generations', [
            'mode' => 'prompt_to_website',
            'prompt' => 'A futuristic SaaS website for Nova',
        ], $this->bearer($this->token));

        $create->assertCreated();

        Bus::assertDispatched(ProcessGeneration::class);

        $runId = (string) $create->json('id');
        $this->assertSame('queued', $create->json('status'));

        // Credits were reserved at creation time.
        $this->assertSame(
            (int) config('teka.credits.signup_bonus') - $cost,
            (int) $this->user->wallet()->firstOrFail()->balance,
        );
        $this->assertDatabaseHas('credit_transactions', [
            'reason' => 'generation_charge',
            'amount' => -$cost,
        ]);

        $cancel = $this->postJson("/api/v1/generations/{$runId}/cancel", [], $this->bearer($this->token));
        $cancel->assertOk();
        $this->assertSame('canceled', $cancel->json('status'));

        $run = GenerationRun::query()->findOrFail($runId);
        $this->assertSame('canceled', $run->status);
        $this->assertNotNull($run->finished_at);

        // Wallet balance is back to the signup bonus and a refund row exists.
        $this->assertSame(
            (int) config('teka.credits.signup_bonus'),
            (int) $this->user->wallet()->firstOrFail()->balance,
        );

        $refund = CreditTransaction::query()
            ->where('reason', 'generation_refund')
            ->where('amount', $cost)
            ->first();
        $this->assertNotNull($refund);

        // The cancellation is recorded on the event feed.
        $this->assertSame(
            1,
            GenerationEvent::query()->where('run_id', $runId)->where('stage', 'cancel')->count(),
        );
    }

    /**
     * Run a real prompt_to_website generation and return the run id once the
     * pipeline has finished (QUEUE_CONNECTION=sync).
     */
    private function createSucceededRun(): string
    {
        $create = $this->postJson('/api/v1/generations', [
            'mode' => 'prompt_to_website',
            'prompt' => 'A futuristic SaaS website for Nova',
        ], $this->bearer($this->token));

        $create->assertCreated();

        $runId = (string) $create->json('id');

        $this->getJson("/api/v1/generations/{$runId}", $this->bearer($this->token))
            ->assertOk()
            ->assertJsonPath('status', 'succeeded');

        return $runId;
    }
}
