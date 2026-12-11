<?php

namespace App\Services\Ai;

use App\Models\GenerationRun;
use App\Services\Ai\Contracts\AiDriver;
use App\Services\Ai\Drivers\AnthropicDriver;
use App\Services\Ai\Drivers\LocalTemplateDriver;
use App\Services\Ai\Drivers\OpenAiCompatibleDriver;
use App\Services\Credits\CreditLedger;
use App\Services\Projects\PreviewPublisher;
use Illuminate\Support\Str;
use InvalidArgumentException;
use RuntimeException;
use Throwable;

/**
 * The single entry point for generation runs (docs/AI-ORCHESTRATION.md §1):
 * provider-independent driver resolution with local fallback, honest
 * validation before `succeeded`, automatic credit refund on failure and
 * preview artifact publishing on success. Never fabricates a successful run.
 */
final class Gateway
{
    public function __construct(
        private readonly LocalTemplateDriver $localDriver,
        private readonly OpenAiCompatibleDriver $openAiDriver,
        private readonly AnthropicDriver $anthropicDriver,
    ) {
    }

    public function execute(GenerationRun $run): GenerationRun
    {
        $run->status = 'running';
        $run->started_at = now();
        $run->save();

        $request = new GenerationRequest(
            mode: (string) $run->mode,
            prompt: (string) $run->prompt,
            styleDirection: is_string($run->style_direction) && $run->style_direction !== '' ? $run->style_direction : null,
            language: (string) $run->language,
            contextManifest: null,
        );

        $reporter = new StageReporter($run);

        $defaultKey = (string) config('teka.ai.default_driver', 'local');
        [$driver, $fellBack] = $this->resolveDriver($defaultKey);

        if ($fellBack) {
            // No silent substitutions: record the degradation as a warning event.
            $run->addEvent(
                'driver',
                sprintf('Driver "%s" unavailable — falling back to local engine.', $defaultKey),
                'warning',
            );
        }

        try {
            $result = $driver->run($request, $reporter);

            // Re-validate the driver output — the Gateway never trusts a driver.
            try {
                app(ResultValidator::class)->validate($result->manifest);
            } catch (InvalidArgumentException $exception) {
                throw new RuntimeException($exception->getMessage(), 0, $exception);
            }

            $run->result_manifest = $result->manifest;
            $run->result_pages = $result->pages;
            $run->driver = $result->driver;
            $run->tokens_in = $result->tokensIn;
            $run->tokens_out = $result->tokensOut;
            $run->status = 'succeeded';
            $run->finished_at = now();
            $run->save();

            // Publish the preview artifact for GET /api/v1/preview/{token}.
            $html = app(HtmlRenderer::class)->render($result->manifest, (string) $run->language);
            $token = Str::random(40);
            $run->preview_token = $token;
            $run->save();

            app(PreviewPublisher::class)->publish($html, $token);
        } catch (Throwable $exception) {
            $this->refundCredits($run);

            $run->status = 'failed';
            $run->error = mb_substr($exception->getMessage(), 0, 2000);
            $run->finished_at = now();
            $run->save();

            $reporter->stage('error_detection', $exception->getMessage(), [
                'driver' => $driver->name(),
            ], 'warning');
        }

        return $run->fresh() ?? $run;
    }

    // ------------------------------------------------------------------

    /**
     * Resolve the driver: config default first, then availability check,
     * then local fallback (docs/AI-ORCHESTRATION.md §1 selection order).
     *
     * @return array{0: AiDriver, 1: bool} [driver, fellBackToNonDefault]
     */
    private function resolveDriver(string $defaultKey): array
    {
        $candidates = array_values(array_unique([$defaultKey, 'local']));

        foreach ($candidates as $candidate) {
            $driver = $this->driverByKey($candidate);

            if ($driver !== null && $driver->isAvailable()) {
                return [$driver, $candidate !== $defaultKey];
            }
        }

        return [$this->localDriver, true];
    }

    /**
     * Drivers are keyed by their config key (teka.ai.drivers.*), which is
     * not necessarily their name() — 'openai' serves as 'openai-compatible'.
     */
    private function driverByKey(string $key): ?AiDriver
    {
        return match ($key) {
            'openai' => $this->openAiDriver,
            'anthropic' => $this->anthropicDriver,
            'local' => $this->localDriver,
            default => null,
        };
    }

    /**
     * Refund reserved credits exactly once (credits_spent is zeroed after a
     * successful ledger refund). No refund without a user or without a
     * reserved amount.
     */
    private function refundCredits(GenerationRun $run): void
    {
        $spent = (int) $run->credits_spent;
        $user = $run->user;

        if ($spent <= 0 || $user === null) {
            return;
        }

        app(CreditLedger::class)->refund(
            $user,
            $spent,
            'generation_refund',
            'generation_run',
            (string) $run->getKey(),
        );

        $run->credits_spent = 0;
    }
}
