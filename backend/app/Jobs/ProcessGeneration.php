<?php

namespace App\Jobs;

use App\Models\GenerationRun;
use App\Services\Ai\Gateway;
use App\Services\Credits\CreditLedger;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Throwable;

/**
 * Queue job wrapping the AI Gateway execution for a GenerationRun.
 * On hard failure (job exhausted after exceptions outside the Gateway's
 * own handling) it marks the run failed and refunds reserved credits —
 * but never refunds a run that actually succeeded.
 */
final class ProcessGeneration implements ShouldQueue
{
    use Dispatchable;
    use InteractsWithQueue;
    use Queueable;
    use SerializesModels;

    /**
     * LLM drivers may take up to 120s per attempt; allow headroom.
     *
     * @var int
     */
    public $timeout = 300;

    /**
     * Create a new job instance.
     */
    public function __construct(public GenerationRun $run)
    {
    }

    /**
     * Execute the job.
     */
    public function handle(Gateway $gateway): void
    {
        $gateway->execute($this->run->fresh() ?? $this->run);
    }

    /**
     * Handle a job failure: honest failure state + credit refund guard.
     */
    public function failed(Throwable $exception): void
    {
        $run = $this->run->fresh() ?? $this->run;

        if ($run->status === 'succeeded') {
            return; // never refund a run that produced a verifiable artifact
        }

        $spent = (int) $run->credits_spent;
        $user = $run->user;

        if ($spent > 0 && $user !== null) {
            app(CreditLedger::class)->refund(
                $user,
                $spent,
                'generation_refund',
                'generation_run',
                (string) $run->getKey(),
            );
            $run->credits_spent = 0;
        }

        $run->status = 'failed';

        if (empty($run->error)) {
            $run->error = mb_substr($exception->getMessage(), 0, 2000);
        }

        $run->finished_at = now();
        $run->save();
    }
}
