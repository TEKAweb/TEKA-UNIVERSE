<?php

namespace App\Support;

use App\Models\ActivityLog;
use App\Models\User;
use Illuminate\Database\Eloquent\Model as EloquentModel;

/**
 * Thin, explicit wrapper around ActivityLog::logAction for controller use.
 * Security-relevant actions only; never raw prompts (docs/SECURITY.md §8).
 */
final class Audit
{
    /**
     * @param  array<string, mixed>  $meta
     */
    public static function log(string $action, ?EloquentModel $subject = null, array $meta = [], ?User $user = null): void
    {
        ActivityLog::logAction($action, $subject, $meta, $user);
    }
}
