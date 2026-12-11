<?php

namespace App\Services\Ai\Drivers;

use App\Services\Ai\Contracts\AiDriver;
use App\Services\Ai\GenerationRequest;
use App\Services\Ai\GenerationResult;
use App\Services\Ai\Local\DesignRegistry;
use App\Services\Ai\ResultValidator;
use App\Services\Ai\StageReporter;
use Illuminate\Support\Facades\Http;
use InvalidArgumentException;
use JsonException;
use RuntimeException;

/**
 * OpenAI-compatible chat-completions driver (works with any provider that
 * speaks the /chat/completions schema — OpenAI, Azure gateways, OpenRouter,
 * local LLM servers). The model is constrained to a single JSON manifest
 * which is re-validated by ResultValidator before anything is persisted
 * (docs/AI-ORCHESTRATION.md §1, §6).
 */
final class OpenAiCompatibleDriver implements AiDriver
{
    public function name(): string
    {
        return 'openai-compatible';
    }

    public function isAvailable(): bool
    {
        $key = config('teka.ai.drivers.openai.key');

        return is_string($key) && trim($key) !== '';
    }

    public function run(GenerationRequest $request, StageReporter $reporter): GenerationResult
    {
        $key = (string) config('teka.ai.drivers.openai.key');
        $baseUrl = rtrim((string) config('teka.ai.drivers.openai.base_url', 'https://api.openai.com/v1'), '/');
        $model = (string) config('teka.ai.drivers.openai.model', 'gpt-4o-mini');

        $system = $this->systemPrompt();
        $user = $this->userPrompt($request);

        $messages = [
            ['role' => 'system', 'content' => $system],
            ['role' => 'user', 'content' => $user],
        ];

        $reporter->stage('requirements', sprintf('Dispatching to %s (model: %s).', $this->name(), $model), [
            'driver' => $this->name(),
            'model' => $model,
        ]);

        $manifest = null;
        $lastError = '';
        $tokensIn = 0;
        $tokensOut = 0;

        for ($attempt = 1; $attempt <= 2; $attempt++) {
            $response = Http::withToken($key)
                ->timeout(120)
                ->post($baseUrl.'/chat/completions', [
                    'model' => $model,
                    'messages' => $messages,
                    'temperature' => 0.4,
                    'max_tokens' => 8000,
                ]);

            if ($response->failed()) {
                $lastError = sprintf('HTTP %d from %s.', $response->status(), $baseUrl);
                continue;
            }

            $body = $response->json();
            if (! is_array($body)) {
                $lastError = 'Malformed JSON envelope from provider.';
                continue;
            }

            $tokensIn = (int) ($body['usage']['prompt_tokens'] ?? $tokensIn);
            $tokensOut = (int) ($body['usage']['completion_tokens'] ?? $tokensOut);

            $content = $body['choices'][0]['message']['content'] ?? null;
            if (! is_string($content) || trim($content) === '') {
                $lastError = 'Empty completion content.';
                continue;
            }

            try {
                $manifest = $this->decodeManifest($content);
            } catch (RuntimeException $exception) {
                $manifest = null;
                $lastError = $exception->getMessage();
            }

            if ($manifest !== null) {
                break;
            }

            // Single retry: feed the parse error back to the model.
            $messages[1]['content'] = $user."\n\nYour previous reply could not be parsed ("
                .$lastError.'). Reply again with ONLY the corrected JSON manifest.';
        }

        if ($manifest === null) {
            throw new RuntimeException(sprintf(
                'OpenAI-compatible driver failed to produce a valid manifest after 2 attempts: %s',
                $lastError,
            ));
        }

        $blockCount = $this->countBlocks($manifest);

        $reporter->stage('components', sprintf('%d blocks received from model.', $blockCount), [
            'driver' => $this->name(),
            'tokens' => ['in' => $tokensIn, 'out' => $tokensOut],
        ]);

        try {
            (new ResultValidator())->validate($manifest);
        } catch (InvalidArgumentException $exception) {
            throw new RuntimeException($exception->getMessage(), 0, $exception);
        }

        $reporter->stage('codegen', sprintf('Manifest assembled — %d page(s).', count($this->pageNames($manifest))), [
            'driver' => $this->name(),
            'tokens' => ['in' => $tokensIn, 'out' => $tokensOut],
        ]);

        $reporter->stage('compile', 'Structure validated, manifest compiled.', [
            'driver' => $this->name(),
            'tokens' => ['in' => $tokensIn, 'out' => $tokensOut],
        ]);

        return new GenerationResult(
            manifest: $manifest,
            pages: $this->pageNames($manifest),
            driver: $this->name(),
            stages: [],
            tokensIn: $tokensIn,
            tokensOut: $tokensOut,
        );
    }

    // ------------------------------------------------------------------
    // Prompting
    // ------------------------------------------------------------------

    private function systemPrompt(): string
    {
        $palettes = (string) json_encode(DesignRegistry::PALETTES, JSON_UNESCAPED_SLASHES);
        $fonts = (string) json_encode(DesignRegistry::FONT_PAIRS, JSON_UNESCAPED_SLASHES);

        return 'You are the TEKA UNIVERSE website generator. Reply with ONE JSON manifest object and nothing else — no markdown, no prose, no code fences.'."\n"
            .'Schema: {"version":1,"theme":{"direction":"<style key>","palette":{"bg":"#hex","surface":"#hex","text":"#hex","muted":"#hex","accent":"#hex","accent2":"#hex","mode":"dark|light"},"fonts":{"display":"<family>","body":"<family>"},"radius":<int pixels>,"mode":"dark|light","dir":"ltr|rtl"},"pages":[{"id":"pg_<unique>","name":"Home","path":"/","blocks":[{"id":"bl_<unique>","type":"<block type>","props":{"..."},"styles":{"paddingY":104},"animation":"<preset|null>"}]}],"assets":[]}'."\n"
            .'Allowed block types: '.implode(', ', DesignRegistry::BLOCK_TYPES).'.'."\n"
            .'Allowed style directions: '.implode(', ', array_keys(DesignRegistry::STYLE_DIRECTIONS)).'.'."\n"
            .'Allowed animation presets: cinematic, revealUp, blurReveal, slideSwap, parallaxDrift, elasticPop, or null.'."\n"
            .'Allowed palettes (use these exact color tokens): '.$palettes."\n"
            .'Allowed font pairs (use these exact families): '.$fonts."\n"
            .'Rules: every block needs a unique id and a props object; the first page must have path "/" and include nav, hero and footer blocks; write real, professional, industry-appropriate copy — never lorem ipsum; if the prompt is Persian, all copy must be natural Persian and dir must be "rtl", otherwise English with dir "ltr".';
    }

    private function userPrompt(GenerationRequest $request): string
    {
        $lines = [
            'Generate the website manifest for this brief.',
            'Prompt: '.mb_substr($request->prompt, 0, 4000),
            'Mode: '.$request->mode,
            'Language: '.$request->language,
        ];

        if ($request->styleDirection !== null && trim($request->styleDirection) !== '') {
            $lines[] = 'Style direction: '.$request->styleDirection;
        }

        return implode("\n", $lines);
    }

    // ------------------------------------------------------------------
    // Parsing
    // ------------------------------------------------------------------

    /**
     * @return array<string, mixed>
     *
     * @throws RuntimeException
     */
    private function decodeManifest(string $content): array
    {
        $text = trim($content);

        if (str_starts_with($text, '```')) {
            $text = trim((string) (preg_replace('/^```[a-zA-Z]*\s*/', '', $text) ?? $text));
            $text = trim((string) (preg_replace('/```\s*$/', '', $text) ?? $text));
        }

        // Some models wrap the object in prose; take the outermost JSON object.
        $start = strpos($text, '{');
        $end = strrpos($text, '}');
        if ($start !== false && $end !== false && $end > $start) {
            $text = substr($text, $start, $end - $start + 1);
        }

        try {
            /** @var mixed $decoded */
            $decoded = json_decode($text, true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException $exception) {
            throw new RuntimeException('JSON decode failed: '.$exception->getMessage(), 0, $exception);
        }

        if (! is_array($decoded) || ! isset($decoded['version'], $decoded['pages']) || ! is_array($decoded['pages'])) {
            throw new RuntimeException('Decoded payload is not a manifest object.');
        }

        return $decoded;
    }

    // ------------------------------------------------------------------
    // Manifest helpers
    // ------------------------------------------------------------------

    /**
     * @param  array<string, mixed>  $manifest
     * @return list<string>
     */
    private function pageNames(array $manifest): array
    {
        $names = [];
        $pages = is_array($manifest['pages'] ?? null) ? $manifest['pages'] : [];

        foreach ($pages as $page) {
            if (is_array($page) && is_string($page['name'] ?? null) && $page['name'] !== '') {
                $names[] = $page['name'];
            }
        }

        return $names;
    }

    /**
     * @param  array<string, mixed>  $manifest
     */
    private function countBlocks(array $manifest): int
    {
        $count = 0;
        $pages = is_array($manifest['pages'] ?? null) ? $manifest['pages'] : [];

        foreach ($pages as $page) {
            if (is_array($page) && is_array($page['blocks'] ?? null)) {
                $count += count($page['blocks']);
            }
        }

        return $count;
    }
}
