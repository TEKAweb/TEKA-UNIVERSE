<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Cross-user isolation. The ProjectPolicy denies non-owners with 403
 * ("This action is unauthorized."), and non-existent ids are 404 — every
 * cross-user access must fail either way.
 */
class ProjectOwnershipTest extends TestCase
{
    use RefreshDatabase;

    protected $owner;

    protected $project;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seedPlans();

        $this->owner = User::factory()->create();
        Sanctum::actingAs($this->owner);

        $this->project = Project::factory()->create(['user_id' => $this->owner->id]);
    }

    public function test_user_b_cannot_view_user_as_project(): void
    {
        $this->actAsOtherUser();

        $this->getJson("/api/v1/projects/{$this->project->id}")
            ->assertStatus(403)
            ->assertJsonPath('message', 'This action is unauthorized.');
    }

    public function test_user_b_cannot_update_user_as_project(): void
    {
        $this->actAsOtherUser();

        $this->patchJson("/api/v1/projects/{$this->project->id}", ['name' => 'Hijacked'])
            ->assertStatus(403)
            ->assertJsonPath('message', 'This action is unauthorized.');

        // The name was not changed.
        $this->assertNotSame('Hijacked', $this->project->fresh()->name);
    }

    public function test_user_b_cannot_delete_user_as_project(): void
    {
        $this->actAsOtherUser();

        $this->deleteJson("/api/v1/projects/{$this->project->id}")
            ->assertStatus(403)
            ->assertJsonPath('message', 'This action is unauthorized.');

        // Nothing was deleted.
        $this->assertNull($this->project->fresh()->deleted_at);
    }

    public function test_user_b_cannot_duplicate_user_as_project(): void
    {
        $this->actAsOtherUser();

        $this->postJson("/api/v1/projects/{$this->project->id}/duplicate")->assertStatus(403);
    }

    public function test_user_b_cannot_archive_or_unarchive_user_as_project(): void
    {
        $this->actAsOtherUser();

        $this->postJson("/api/v1/projects/{$this->project->id}/archive")->assertStatus(403);
        $this->postJson("/api/v1/projects/{$this->project->id}/unarchive")->assertStatus(403);
    }

    public function test_user_b_cannot_touch_user_as_project(): void
    {
        $this->actAsOtherUser();

        $this->postJson("/api/v1/projects/{$this->project->id}/touch")->assertStatus(403);
    }

    public function test_versions_endpoints_enforce_the_same_isolation(): void
    {
        $this->actAsOtherUser();

        $base = "/api/v1/projects/{$this->project->id}/versions";

        $this->getJson($base)->assertStatus(403);

        $this->postJson($base, ['manifest' => ['version' => 1, 'pages' => []]])
            ->assertStatus(403);

        $this->postJson($base.'/1/restore')->assertStatus(403);

        // No version snapshot was written for the owner's project.
        $this->assertSame(0, $this->project->versions()->count());
    }

    public function test_user_b_index_does_not_leak_user_as_projects(): void
    {
        $this->actAsOtherUser();

        $response = $this->getJson('/api/v1/projects');
        $response->assertOk();
        $this->assertSame(0, $response->json('meta.total'));
    }

    public function test_unknown_project_id_returns_404(): void
    {
        $this->getJson('/api/v1/projects/01HZZZZZZZZZZZZZZZZZZZZZZZ')->assertStatus(404);
    }

    private function actAsOtherUser(): User
    {
        $other = User::factory()->create();
        Sanctum::actingAs($other);

        return $other;
    }
}
