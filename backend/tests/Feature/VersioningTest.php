<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\ProjectVersion;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class VersioningTest extends TestCase
{
    use RefreshDatabase;

    protected $user;

    protected $project;

    protected $manifestV1;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seedPlans();
        $this->user = User::factory()->create();
        Sanctum::actingAs($this->user);

        $created = $this->postJson('/api/v1/projects', ['name' => 'Nova Base']);
        $created->assertCreated();

        $this->project = Project::query()->findOrFail((string) $created->json('id'));
        $this->manifestV1 = $this->project->manifest;
    }

    public function test_saving_versions_numbers_them_and_lists_them_descending(): void
    {
        // Version 1: modify the baseline manifest, then snapshot it.
        $manifestV1Edited = $this->manifestV1;
        $manifestV1Edited['pages'][0]['blocks'][0]['props']['headline'] = 'First snapshot headline';

        $v1 = $this->postJson("/api/v1/projects/{$this->project->id}/versions", [
            'manifest' => $manifestV1Edited,
            'message' => 'First snapshot',
        ]);
        $v1->assertCreated();
        $this->assertSame(1, $v1->json('version'));
        $this->assertSame('First snapshot', $v1->json('message'));

        // Version 2: another change, another snapshot.
        $manifestV2 = $manifestV1Edited;
        $manifestV2['pages'][0]['blocks'][0]['props']['headline'] = 'Second snapshot headline';

        $v2 = $this->postJson("/api/v1/projects/{$this->project->id}/versions", [
            'manifest' => $manifestV2,
            'message' => 'Second snapshot',
        ]);
        $v2->assertCreated();
        $this->assertSame(2, $v2->json('version'));

        // The live project manifest follows the latest save.
        $this->assertSame('Second snapshot headline', $this->project->fresh()->manifest['pages'][0]['blocks'][0]['props']['headline']);

        // Listing: newest first.
        $list = $this->getJson("/api/v1/projects/{$this->project->id}/versions");
        $list->assertOk();
        $data = $list->json('data');

        $this->assertCount(2, $data);
        $this->assertSame(2, $data[0]['version']);
        $this->assertSame(1, $data[1]['version']);
    }

    public function test_restore_copies_the_old_manifest_and_records_a_new_version(): void
    {
        $manifestV1 = $this->manifestV1;
        $manifestV1['pages'][0]['blocks'][0]['props']['headline'] = 'First snapshot headline';

        $this->postJson("/api/v1/projects/{$this->project->id}/versions", [
            'manifest' => $manifestV1,
            'message' => 'First snapshot',
        ])->assertCreated();

        $manifestV2 = $manifestV1;
        $manifestV2['pages'][0]['blocks'][0]['props']['headline'] = 'Second snapshot headline';

        $this->postJson("/api/v1/projects/{$this->project->id}/versions", [
            'manifest' => $manifestV2,
            'message' => 'Second snapshot',
        ])->assertCreated();

        // Restore version 1: the live manifest must match it exactly.
        $restore = $this->postJson("/api/v1/projects/{$this->project->id}/versions/1/restore");
        $restore->assertOk();

        $restoredManifest = $restore->json('manifest');
        $this->assertSame('First snapshot headline', $restoredManifest['pages'][0]['blocks'][0]['props']['headline']);
        $this->assertSame($manifestV1, $restoredManifest);

        // History is never destructive: a NEW version row was recorded.
        $versions = ProjectVersion::query()
            ->where('project_id', $this->project->id)
            ->orderByDesc('version')
            ->get();

        $this->assertCount(3, $versions);
        $this->assertSame(3, (int) $versions->first()->version);
        $this->assertStringContainsString('Restored', (string) $versions->first()->message);

        $this->assertSame($manifestV1, $this->project->fresh()->manifest);
    }

    public function test_restoring_an_unknown_version_returns_404(): void
    {
        $this->postJson("/api/v1/projects/{$this->project->id}/versions/42/restore")
            ->assertStatus(404);
    }
}
