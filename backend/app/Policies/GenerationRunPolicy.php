<?php

namespace App\Policies;

use App\Models\GenerationRun;
use App\Models\User;

final class GenerationRunPolicy
{
    public function view(?User $user, GenerationRun $generationRun): bool
    {
        return $user !== null && $user->id === $generationRun->user_id;
    }

    public function cancel(User $user, GenerationRun $generationRun): bool
    {
        return $user->id === $generationRun->user_id;
    }

    public function accept(User $user, GenerationRun $generationRun): bool
    {
        return $user->id === $generationRun->user_id;
    }
}
