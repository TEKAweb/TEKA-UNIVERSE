<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ProjectCrudTest extends TestCase
{
    use RefreshDatabase;

    protected $user;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seedPlans();
        $this->user = User::factory()->create();
        Sanctum::actingAs($this->user);
    }

    public function test_store_creates_project_with_baseline_manifest(): void
    {
        $response = $this->postJson('/api/v1/projects', [
            'name' => 'Nova Base',
            'description' => 'Baseline CRUD project',
        ]);

        $response->assertCreated();

        $manifest = $response->json('manifest');
        $this->assertSame(1, $manifest['version']);
        $this->assertNotEmpty($manifest['pages']);
        $this->assertNotEmpty($manifest['pages'][0]['blocks']);

        $this->assertDatabaseHas('projects', [
            'user_id' => $this->user->id,
            'name' => 'Nova Base',
        ]);
    }

    public function test_index_is_paginated_and_search_filters_by_name(): void
    {
        Project::factory()->create(['user_id' => $this->user->id, 'name' => 'Alpha One']);
        Project::factory()->create(['user_id' => $this->user->id, 'name' => 'Beta Two']);
        Project::factory()->create(['user_id' => $this->user->id, 'name' => 'Delta Three']);

        $list = $this->getJson('/api/v1/projects');
        $list->assertOk();
        $list->assertJsonStructure([
            'data',
            'meta' => ['current_page', 'last_page', 'per_page', 'total'],
        ]);
        $this->assertSame(3, $list->json('meta.total'));

        $search = $this->getJson('/api/v1/projects?search=Delta');
        $search->assertOk();
        $this->assertSame(1, $search->json('meta.total'));
        $this->assertSame('Delta Three', $search->json('data.0.name'));
    }

    public function test_update_changes_the_project_name(): void
    {
        $project = Project::factory()->create(['user_id' => $this->user->id, 'name' => 'Alpha One']);

        $response = $this->patchJson("/api/v1/projects/{$project->id}", [
            'name' => 'Renamed Project',
        ]);

        $response->assertOk();
        $this->assertSame('Renamed Project', $response->json('name'));

        $this->assertDatabaseHas('projects', [
            'id' => $project->id,
            'name' => 'Renamed Project',
        ]);
    }

    public function test_destroy_soft_deletes_and_show_returns_404_afterwards(): void
    {
        $project = Project::factory()->create(['user_id' => $this->user->id]);

        $delete = $this->deleteJson("/api/v1/projects/{$project->id}");
        $delete->assertStatus(204);

        // Soft delete: the row is still in the projects table with a deleted_at stamp.
        $row = Project::withTrashed()->findOrFail($project->id);
        $this->assertNotNull($row->deleted_at);

        // Subsequent lookups are not found (route model binding excludes trashed rows).
        $show = $this->getJson("/api/v1/projects/{$project->id}");
        $show->assertStatus(404);
    }

    public function test_duplicate_creates_a_copy_named_after_the_original(): void
    {
        $project = Project::factory()->create(['user_id' => $this->user->id, 'name' => 'Alpha One']);

        $copy = $this->postJson("/api/v1/projects/{$project->id}/duplicate");
        $copy->assertCreated();

        $copyName = (string) $copy->json('name');
        $this->assertSame('Alpha One (copy)', $copyName);

        $this->assertSame(
            2,
            Project::query()->where('user_id', $this->user->id)->count(),
        );
    }

    public function test_archive_and_unarchive_transition_the_status(): void
    {
        $project = Project::factory()->create(['user_id' => $this->user->id, 'status' => 'draft']);

        $archive = $this->postJson("/api/v1/projects/{$project->id}/archive");
        $archive->assertOk();
        $this->assertSame('archived', $archive->json('status'));
        $this->assertSame('archived', $project->fresh()->status);

        $unarchive = $this->postJson("/api/v1/projects/{$project->id}/unarchive");
        $unarchive->assertOk();
        $this->assertSame('draft', $unarchive->json('status'));
        $this->assertSame('draft', $project->fresh()->status);
    }

    public function test_touch_sets_last_opened_at(): void
    {
        $project = Project::factory()->create(['user_id' => $this->user->id]);

        $this->assertNull($project->last_opened_at);

        $response = $this->postJson("/api/v1/projects/{$project->id}/touch");
        $response->assertOk();
        $this->assertNotNull($response->json('last_opened_at'));

        $this->assertNotNull($project->fresh()->last_opened_at);
    }
}
