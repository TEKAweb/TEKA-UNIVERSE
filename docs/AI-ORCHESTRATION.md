# AI Orchestration Architecture

Principle: **never fabricate a successful generation.** Every run produces a verifiable artifact or an honest failure with an actionable message and an automatic refund.

## 1. Gateway (Node runtime — the live product)

`server/src/ai/gateway.js` is the single entry point. Primary driver: **z-ai-web-dev-sdk GLM** (`glm-4-plus` chat, vision via `createVision`). Every LLM stage is schema-validated and retried once on violation; a surviving failure marks the run `failed` with a full automatic credit refund. Token counts are taken from real provider usage.

| Driver | Activation | Behavior |
| --- | --- | --- |
| `zai-glm` (chat + vision) | model gateway reachable | Stage-wise LLM calls constrained to JSON schemas; output is re-validated and rendered through the shared manifest pipeline. Screenshot mode attaches the reference image via `createVision` |
| `teka-local-v1` (deterministic) | gateway unreachable **or** `TEKA_LOCAL_ONLY=1` | Same ten stages executed locally on real code — labeled honestly on the run, never dressed up as a model |

The driver actually used is recorded on `generation_runs.driver` and shown in the UI — no silent substitutions. The screenshot-to-website mode has **no local fallback**: a reference image cannot be read without a vision model, so the run fails honestly and refunds.

## 2. Durable queue

`server/src/queue.js` owns execution. Runs are inserted as `queued` (credits reserved) and claimed by a bounded worker (`TEKA_QUEUE_CONCURRENCY`, default 2). Because queue state lives in SQLite:

- a crash or restart can no longer orphan a run — boot recovery closes every `running` run honestly (marked `failed`, credits refunded with an explicit ledger row `generation_refund`, user notified) and re-drives every `queued` run;
- cancel of a queued run refunds immediately; cancel of a running run refunds when the gateway sees the canceled flag (exactly-once, guarded by the ledger);
- `generation_runs.started_at` records the claim.

## 3. Pipeline (10 stages, all real)

Each stage reports `{status, ms, payload}` into `generation_events` (level info/warning/error). The wizard UI renders this feed live; nothing is simulated.

| Stage | Implementation |
| --- | --- |
| `intent` | LLM classification (vision-enabled for screenshot mode); the deterministic script classifier is ground truth — the model never overrides detected language |
| `requirements` | Brand, industry (12-domain lexicon), tone, section wishlist from `OPTIONAL_BLOCKS` |
| `page_plan` | Pages + ordered block list, constrained to `BLOCK_LIBRARY` types; JSON reply schema-validated |
| `design_system` | Style direction + palette + font pair chosen from the token registry only (`docs/DESIGN-UNIVERSE.json` — never arbitrary colors) |
| `components` | Full manifest with real, specific copy (EN + FA corpora); auto-repaired + re-validated |
| `codegen` | Every page rendered via the shared renderer; byte counts recorded |
| `dependency_validation` | No external references except the Google Fonts allowlist; no external `<script src>` |
| `compile` | Balanced structure, complete documents |
| `error_detection` | `validateManifest` + WCAG contrast on the real tokens |
| `refinement` | RTL verification for Persian output; page-count guarantees |

Model replies tolerate fences, prose wrappers and `<think>` blocks (`server/src/util.js extractJson` scans balanced candidates and parses the first valid one).

## 4. Natural-language editing (AI Builder)

`POST /api/v1/ai/projects/:id/edit` — one sentence in, one honest diff out (cost `ai_redesign` 15 credits):

- with the model: the reply is constrained to an ops patch (`update_props` / `insert` / `delete` / `move` / `restyle` / `set_page_name`) over the real manifest; unknown block types or targets are skipped with a report;
- without a model (`teka-edit-local-v1`): a deterministic command grammar (EN + FA) — add/remove known sections, restyle to registry directions/palettes/fonts, rewrite the hero headline in quotes; anything unmappable fails with the supported command list instead of inventing edits.

Both paths converge on one op applier + `validateManifest` gate + versioned save. Failed or no-op edits refund automatically.

## 5. Design Intelligence (critic)

`POST /ai/projects/:id/critic` — a deterministic audit computing every finding from the real manifest: WCAG contrast math, placeholder-copy detection, broken nav links, missing/duplicate hero and footer, empty blocks, duplicate page paths, RTL/font consistency, motion overuse, render integrity. Score 0-100 with severity weights. `POST …/critic/apply` executes the chosen mechanical fixes as a versioned diff.

## 6. TEKA Agent

`server/src/agent.js` — a real multi-step local agent:

1. **audit** — the critic + render integrity of every page;
2. **plan** — ordered fix steps with risk ratings (`safe` / `review`);
3. **await approval** — nothing applies behind the user's back (one active run per project);
4. **execute** — approved steps land as a new manifest version; the executed diff is recorded on the run;
5. **report** — step timings + change list returned to the UI.

## 7. Screenshot-to-website & Figma import

- `screenshot_to_website` (25cr): a base64 reference image (png/jpeg/webp ≤ 2 MB, validated server-side) feeds the vision model in `intent` and `design_system`; the rest of the pipeline is unchanged. No gateway → honest failure + refund.
- `POST /ai/import/figma`: real Figma REST integration (`api.figma.com`), token accepted per request and never stored; top-level frames map to manifest pages (largest text → hero, text clusters → features, copyright line → footer, fills → nearest registry palette). Unusable files fail with actionable errors (403 / 404 / 422 mapped honestly).

## 8. Token usage & cost monitoring

LLM drivers count `tokens_in/tokens_out` per run from real provider usage; the local engine reports zeros. Credit costs are server-enforced: `prompt_to_website: 25 · screenshot_to_website: 25 · ai_redesign: 15 · ai_refactor: 12 · ai_bug_fix: 10 · prompt_to_component: 8 · prompt_to_section: 5 · content_generation: 4`.

## 9. Guardrails

- Output allowlist: only registered block types and token keys — generated sites cannot reference arbitrary third-party scripts.
- Structural re-validation before `succeeded` (tests enforce the invariant).
- Rate limit on run creation (shared SQLite store); per-plan monthly generation quota.
- Prompt size capped (8 KB) and reference images capped (2 MB); no prompt content is logged verbatim into activity logs (privacy), only run metadata.
- `TEKA_LOCAL_ONLY=1` pins every engine to the deterministic local path — a documented deployment option that stays honest about the driver.
