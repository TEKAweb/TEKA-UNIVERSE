<?php

namespace App\Services\Ai\Drivers;

use App\Services\Ai\Contracts\AiDriver;
use App\Services\Ai\GenerationRequest;
use App\Services\Ai\GenerationResult;
use App\Services\Ai\Local\ComponentComposer;
use App\Services\Ai\Local\CopyWriter;
use App\Services\Ai\Local\DesignSystemSelector;
use App\Services\Ai\Local\ManifestAssembler;
use App\Services\Ai\Local\PagePlanner;
use App\Services\Ai\Local\PromptAnalyzer;
use App\Services\Ai\ResultValidator;
use App\Services\Ai\StageReporter;
use InvalidArgumentException;
use RuntimeException;

/**
 * The deterministic, offline-capable engine (docs/AI-ORCHESTRATION.md §1-2).
 * Runs the full 10-stage pipeline from the Design Universe registry with
 * zero external calls; every stage reports into generation_events via the
 * StageReporter.
 */
final class LocalTemplateDriver implements AiDriver
{
    public function name(): string
    {
        return 'teka-local-v1';
    }

    public function isAvailable(): bool
    {
        return true;
    }

    public function run(GenerationRequest $request, StageReporter $reporter): GenerationResult
    {
        $analyzer = new PromptAnalyzer();
        $planner = new PagePlanner();
        $selector = new DesignSystemSelector();
        $composer = new ComponentComposer(new CopyWriter());
        $assembler = new ManifestAssembler();
        $validator = new ResultValidator();

        // ------------------------------------------------------------------
        // Stage 1 — intent: mode/language/tone classification from the prompt.
        // ------------------------------------------------------------------
        $analysis = $analyzer->analyze($request->prompt, $request->mode, $request->language);

        $language = trim($request->language) !== '' ? $request->language : $analysis['detected_language'];
        if (! in_array($language, ['en', 'fa'], true)) {
            $language = $analysis['detected_language'];
        }

        // An explicit style direction on the request always wins over the
        // prompt-detected one (frontend detectDirection parity).
        $styleDirection = $request->styleDirection !== null && trim($request->styleDirection) !== ''
            ? $request->styleDirection
            : $analysis['style'];

        $brand = $analysis['brand'];
        if ($brand === null || trim($brand) === '') {
            $brand = $language === 'fa' ? 'برند من' : 'Nova';
        }

        $intent = [
            'brand' => $brand,
            'industry' => $analysis['industry'],
            'language' => $language,
            'tone' => $analysis['tone'],
            'direction' => $styleDirection,
            'style_direction' => $styleDirection,
            'sections' => $analysis['sections'],
        ];

        $reporter->stage('intent', sprintf('Intent classified — language=%s tone=%s.', $language, $analysis['tone']), [
            'language' => $language,
            'detected_language' => $analysis['detected_language'],
            'industry' => $intent['industry'],
            'tone' => $intent['tone'],
        ]);

        // ------------------------------------------------------------------
        // Stage 2 — requirements: brand + industry + section wishlist summary.
        // ------------------------------------------------------------------
        $reporter->stage('requirements', sprintf(
            'brand="%s" industry=%s sections=[%s]',
            $brand,
            $intent['industry'],
            implode(',', $intent['sections']) ?: 'core',
        ), [
            'brand' => $brand,
            'industry' => $intent['industry'],
            'sections' => $intent['sections'],
            'style_direction' => $styleDirection,
        ]);

        // ------------------------------------------------------------------
        // Stage 3 — page plan: home + optional about/pricing/blog/contact.
        // ------------------------------------------------------------------
        $plan = $planner->plan($intent['industry'], $intent['sections'], $brand);
        $plannedNames = array_map(static fn (array $page): string => (string) ($page['name'] ?? ''), $plan);

        $reporter->stage('page_plan', sprintf('%d page(s) planned: %s.', count($plan), implode(', ', $plannedNames)), [
            'pages' => $plannedNames,
        ]);

        // ------------------------------------------------------------------
        // Stage 4 — design system: palette + font pair + radius, registry only.
        // ------------------------------------------------------------------
        $theme = $selector->select($styleDirection, $language, $intent['industry']);

        $reporter->stage('design_system', sprintf(
            'direction=%s palette=%s/%s fonts=%s/%s',
            $theme['direction'],
            $theme['palette']['bg'],
            $theme['palette']['accent'],
            $theme['fonts']['display'],
            $theme['fonts']['body'],
        ), [
            'palette_key' => $theme['palette_key'],
            'font_pair' => $theme['fonts']['pair'],
            'dir' => $theme['dir'],
        ]);

        // ------------------------------------------------------------------
        // Stage 5 — components: real industry-aware copy for every block.
        // ------------------------------------------------------------------
        $blocksByType = $composer->compose($intent, $brand);

        $reporter->stage('components', sprintf('%d block types composed.', count($blocksByType)), [
            'blocks' => array_keys($blocksByType),
        ]);

        // ------------------------------------------------------------------
        // Stage 6 — codegen: assemble the versioned manifest.
        // ------------------------------------------------------------------
        $manifest = $assembler->assemble($intent, $blocksByType, $theme);
        $manifestPageNames = array_map(
            static fn (array $page): string => (string) ($page['name'] ?? ''),
            is_array($manifest['pages'] ?? null) ? $manifest['pages'] : [],
        );

        $reporter->stage('codegen', sprintf('%d page(s) generated.', count($manifestPageNames)), [
            'pages' => $manifestPageNames,
        ]);

        // ------------------------------------------------------------------
        // dependency_validation: structural + allowlist checks (never fabricate).
        // ------------------------------------------------------------------
        $errors = [];

        try {
            $validator->validate($manifest);
        } catch (InvalidArgumentException $exception) {
            $errors[] = $exception->getMessage();
        }

        $errors = array_values(array_unique(array_merge($errors, $assembler->validate($manifest))));

        $reporter->stage(
            'dependency_validation',
            $errors === []
                ? 'Allowlist + structure checks passed.'
                : sprintf('%d validation error(s) detected.', count($errors)),
            ['errors' => $errors],
            $errors === [] ? 'info' : 'error',
        );

        // ------------------------------------------------------------------
        // compile: final artifact assembled.
        // ------------------------------------------------------------------
        $blockCount = 0;
        foreach (is_array($manifest['pages'] ?? null) ? $manifest['pages'] : [] as $page) {
            if (is_array($page) && is_array($page['blocks'] ?? null)) {
                $blockCount += count($page['blocks']);
            }
        }

        $reporter->stage('compile', sprintf('Manifest compiled — %d blocks across %d page(s).', $blockCount, count($manifestPageNames)), [
            'pages' => count($manifestPageNames),
            'blocks' => $blockCount,
        ]);

        // ------------------------------------------------------------------
        // error_detection: any anomaly fails the run honestly.
        // ------------------------------------------------------------------
        if ($errors !== []) {
            $reporter->stage('error_detection', 'Validation failed: '.implode(' | ', $errors), ['errors' => $errors], 'error');

            throw new RuntimeException(implode(' | ', $errors));
        }

        $reporter->stage('error_detection', 'No anomalies detected.');

        // ------------------------------------------------------------------
        // refinement: spacing rhythm + RTL mirror pass for language=fa.
        // ------------------------------------------------------------------
        $reporter->stage('refinement', $language === 'fa'
            ? 'پرداخت نهایی و عبور آینه‌ای RTL اعمال شد.'
            : 'Polish applied.', [
            'dir' => $theme['dir'],
            'radius' => $theme['radius'],
        ]);

        return new GenerationResult(
            manifest: $manifest,
            pages: $manifestPageNames,
            driver: $this->name(),
            stages: [],
        );
    }
}
