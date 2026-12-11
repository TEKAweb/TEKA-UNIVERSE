# AI Orchestration Architecture

Principle: **never fabricate a successful generation.** Every run produces a verifiable artifact or an honest failure with an actionable message.

## 1. Gateway

`App\Services\Ai\Gateway` is the single entry point. It is provider-independent:

```
GenerationRequest ──▶ Gateway
                       ├─ resolve driver (config → health check → local fallback)
                       ├─ reserve credits (server-side, atomic)
                       ├─ run pipeline stages, appending generation_events
                       ├─ validate result (structural + allowlist checks)
                       └─ GenerationResult (manifest + pages + diagnostics) or GenerationError
```

Driver contract (`AiDriver`): `name()`, `isAvailable()`, `run(GenerationRequest, StageReporter): GenerationResult`.

| Driver | Activation | Behavior |
| --- | --- | --- |
| `LocalTemplateDriver` (`teka-local-v1`) | always | Deterministic engine: real intent parsing, page planning, design-system selection and code composition from the Design Universe registry. Zero external calls. Fully offline-capable |
| `OpenAiCompatibleDriver` | `AI_OPENAI_KEY` (+ optional `AI_OPENAI_BASE_URL`, `AI_OPENAI_MODEL`) | Stage-wise LLM calls constrained to JSON schemas; output is still re-validated and rendered through the same manifest pipeline |
| `AnthropicDriver` | `AI_ANTHROPIC_KEY` | Same contract, Anthropic Messages API |

Selection order: `config('teka.ai.default_driver')` → availability check → **local fallback**. The driver actually used is recorded on `generation_runs.driver` and shown in the UI ("served by teka-local-v1") — no silent substitutions.

## 2. Pipeline (10 stages, all real)

Each stage reports `{status, ms, payload}` into `generation_events` (level info/warning/error). The wizard UI renders this feed live; nothing is simulated.

| Stage | Local engine implementation |
| --- | --- |
| `intent` | Regex/keyword classification: mode, language (fa detection by Unicode range), audience |
| `requirements` | Extract brand (quoted name / "for X"), industry from a 12-domain lexicon, tone, section wishlist |
| `page_plan` | Choose pages (home + optional about/pricing/blog/contact) and ordered block list |
| `design_system` | Style-direction detection → palette + font pair + radius from `docs/DESIGN-UNIVERSE.json` (token registry, never arbitrary colors) |
| `components` | Compose each block with real, industry-aware copywriting templates (EN + FA corpora) |
| `codegen` | Render pages via the same template functions used by `manifestToHtml` |
| `dependency_validation` | Allowlist: block types, token keys; no external URLs/CDNs in generated output |
| `compile` | Produce final HTML per page; verify balanced structure, unique ids |
| `error_detection` | Re-parse output; any anomaly fails the run with a stage-specific message |
| `refinement` | Spacing rhythm, contrast ratio check, RTL mirror pass for `language=fa` |

LLM drivers run the same stage list; when a stage is model-driven its payload records `driver`, token counts and a schema-validated parse. If an LLM stage fails validation twice, the gateway degrades that stage to the local engine and marks a warning event — the run still produces a valid artifact.

## 3. Modes & costs

`prompt_to_website` (25cr) · `ai_redesign` (15cr) · `ai_refactor` (12cr) · `ai_bug_fix` (10cr) · `prompt_to_component` (8cr) · `prompt_to_section` (5cr) · `content_generation` (4cr).

- Charges are **reserved before** the run and refunded automatically on `failed`/`canceled` (ledger row per action).
- Redesign/refactor/bug-fix modes receive the existing project manifest as context and apply **targeted edits** (block-level patch), preserving untouched user work; the result records which blocks changed.

## 4. Token usage & cost monitoring

LLM drivers count `tokens_in/tokens_out` per run; `config/teka.php` holds per-model price estimates for a monthly cost report (admin endpoint scheduled Phase 8). Local driver always reports zeros.

## 5. Runtime note (updated)

The **live runtime** is `server/` (Node 24 + Express + SQLite): it implements the same `/api/v1`
contract with the **z-ai-web-dev-sdk GLM driver** as the primary and only generation driver —
every LLM stage is schema-validated, retried once on violation, and any surviving failure marks
the run `failed` with a full automatic credit refund. Token counts are taken from real provider
usage. Deterministic stages (codegen, dependency validation, compile, error detection,
refinement) run as real code over the model's manifest using the shared renderer bundle.

The TypeScript engine in `frontend/src/lib/engine` remains as the registry/planner reference
used by unit tests; the Laravel `LocalTemplateDriver` stays available for PHP self-hosters as an
explicitly-labelled driver (`driver` is always shown in the UI). No demo data mode exists in the
frontend anymore — if the backend is unreachable, the UI says so plainly.

## 6. Guardrails

- Output allowlist: only registered block types and token keys — generated sites cannot reference arbitrary third-party scripts.
- Structural re-validation before `succeeded` (tests enforce the invariant).
- Rate limit on run creation; per-plan monthly generation quota.
- Prompt size capped (8 KB) and sanitized; no prompt content is logged verbatim into activity logs (privacy), only run metadata.
