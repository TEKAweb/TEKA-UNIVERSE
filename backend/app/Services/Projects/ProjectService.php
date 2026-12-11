<?php

namespace App\Services\Projects;

use App\Exceptions\QuotaExceededException;
use App\Models\Project;
use App\Models\ProjectVersion;
use App\Models\User;
use App\Support\ManifestBlueprint;
use Illuminate\Support\Str;

final class ProjectService
{
    /**
     * Create a project for a user, enforcing the plan's max_projects quota.
     *
     * @param  array<string, mixed>  $data  name, description?, category?, manifest?, tech_stack?, status?
     */
    public function create(User $user, array $data): Project
    {
        $this->assertProjectQuota($user);

        $name = trim((string) ($data['name'] ?? ''));
        $manifest = $data['manifest'] ?? ManifestBlueprint::minimalProject($name);

        return Project::create([
            'user_id' => $user->id,
            'name' => $name,
            'slug' => $this->uniqueSlug($user, $name),
            'description' => $data['description'] ?? null,
            'category' => $data['category'] ?? 'website',
            'status' => $data['status'] ?? 'draft',
            'tech_stack' => $data['tech_stack'] ?? ['framework' => 'teka-static'],
            'manifest' => $manifest,
        ]);
    }

    /**
     * Deep-copy a project (manifest is an array and therefore copied by value).
     */
    public function duplicate(Project $project): Project
    {
        $this->assertProjectQuota($project->user);

        $name = $project->name.' (copy)';

        return Project::create([
            'user_id' => $project->user_id,
            'name' => $name,
            'slug' => $this->uniqueSlug($project->user, $name),
            'description' => $project->description,
            'category' => $project->category,
            'status' => 'draft',
            'tech_stack' => $project->tech_stack ?? ['framework' => 'teka-static'],
            'manifest' => $project->manifest,
        ]);
    }

    /**
     * Store a manifest snapshot (version = max + 1) and apply it to the
     * live project.
     *
     * @param  array<string, mixed>  $manifest
     */
    public function saveVersion(Project $project, array $manifest, ?string $message = null, ?User $by = null): ProjectVersion
    {
        $version = (int) $project->versions()->max('version') + 1;

        $project->update(['manifest' => $manifest]);

        return ProjectVersion::create([
            'project_id' => $project->id,
            'version' => $version,
            'manifest' => $manifest,
            'message' => $message,
            'created_by' => $by?->id,
        ]);
    }

    /**
     * Restore an old version: copies its manifest into the live project and
     * records a NEW version, so history is never destructive.
     */
    public function restoreVersion(Project $project, int $versionNumber, ?User $by = null): ProjectVersion
    {
        $source = ProjectVersion::query()
            ->where('project_id', $project->id)
            ->where('version', $versionNumber)
            ->firstOrFail();

        return $this->saveVersion($project, $source->manifest, "Restored from v{$versionNumber}", $by);
    }

    /**
     * The project quota from the user's active plan (default: free plan).
     */
    public function maxProjectsFor(User $user): int
    {
        $plan = $user->activePlan();

        return (int) ($plan?->max_projects ?? config('teka.plans.free.max_projects', 3));
    }

    // -------------------------------------------------------------------------

    private function assertProjectQuota(User $user): void
    {
        $max = $this->maxProjectsFor($user);
        $count = Project::query()->where('user_id', $user->id)->count();

        if ($count >= $max) {
            throw new QuotaExceededException(sprintf(
                'You have reached the limit of %d projects on your current plan. Upgrade to create more.',
                $max,
            ));
        }
    }

    private function uniqueSlug(User $user, string $name): string
    {
        $base = Str::slug($name) !== '' ? Str::slug($name) : 'project';
        $slug = $base.'-'.Str::lower(uniqid());

        while (Project::query()->where('user_id', $user->id)->where('slug', $slug)->exists()) {
            $slug = $base.'-'.Str::lower(uniqid());
        }

        return $slug;
    }
}
