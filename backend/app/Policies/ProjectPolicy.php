<?php

namespace App\Policies;

use App\Models\Project;
use App\Models\User;

/**
 * Ownership gate for everything project-scoped (docs/API.md §Conventions:
 * "every project-scoped endpoint passes through ProjectPolicy").
 */
final class ProjectPolicy
{
    public function view(?User $user, Project $project): bool
    {
        return $user !== null && $user->id === $project->user_id;
    }

    public function update(User $user, Project $project): bool
    {
        return $user->id === $project->user_id;
    }

    public function delete(User $user, Project $project): bool
    {
        return $user->id === $project->user_id;
    }

    public function duplicate(User $user, Project $project): bool
    {
        return $user->id === $project->user_id;
    }

    public function archive(User $user, Project $project): bool
    {
        return $user->id === $project->user_id;
    }

    public function unarchive(User $user, Project $project): bool
    {
        return $user->id === $project->user_id;
    }

    public function restore(User $user, Project $project): bool
    {
        return $user->id === $project->user_id;
    }

    public function restoreVersion(User $user, Project $project): bool
    {
        return $this->update($user, $project);
    }

    public function saveVersion(User $user, Project $project): bool
    {
        return $this->update($user, $project);
    }
}
