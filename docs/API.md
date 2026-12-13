# REST API Contract (v1)

Base URL: `/api/v1` (same-origin in production; proxied in dev) · Auth: `Authorization: Bearer <token>` · All responses JSON, snake_case. Errors: `{ "message": string, "errors"?: {field: [..]}, "code": string }`.

Runtime: **Node 24 (`server/`)** serves this contract live (the Laravel `backend/` mirrors it for PHP stacks). Rate limiting (shared SQLite store): general 240/min, auth 15/min, generation 10/min, star-gate 5/min — headers `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After` on 429.

## Auth
| Method | Path | Body | Success | Notes |
| --- | --- | --- | --- | --- |
| POST | `/auth/register` | `name, email, password, password_confirmation` | 201 `{user, token}` | creates wallet + subscription(free) in `pending_star` — the GitHub Star Gate must be cleared before credits are granted |
| POST | `/auth/login` | `email, password` | 200 `{user, token}` | |
| POST | `/auth/logout` | — | 200 | revokes current token (hash deleted) |
| GET | `/auth/me` | — | 200 `{user, wallet, subscription, plan}` | 401 when token invalid |

## GitHub Star Gate (v1.3)
The Free plan unlocks when the user stars `TEKAweb/TEKA-UNIVERSE`. Accounts created before the gate keep `active` (grandfathered).
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/me/github-star` | `{repo, repo_url, required, verified, username, verified_at}` — drives the dashboard banner, settings card and wizard gate |
| POST | `/me/github-star/verify` | `{username}` → performs a **real** check against `api.github.com`: scans the account's public starred list newest-first (`GET /users/{user}/starred?per_page=100&sort=created`) matching the repo by full_name; page count is bounded at 1,500 repos. 200 `{verified, newly_unlocked, credits_granted, wallet, subscription}` and grants bonus+allowance exactly once · 403 `{code:"star_not_found"}` when the list contains no star · 502 `{code:"github_unreachable"}` when the upstream fails (nothing decided) · 502 `{code:"star_check_exhausted"}` past the honest scan bound · 422 invalid username · rate limit 5/min. (The `GET /users/{u}/starred/{owner}/{repo}` shortcut is deliberately avoided — verified 2026-12-12 to false-404 on real stars.) |

When locked (`subscription.status = "pending_star"`), credit-consuming actions answer **403 `{code:"star_gate_locked", unlock:{repo, repo_url}}`**: `POST /generations`, `POST /ai/projects/:id/edit`, `POST /ai/import/figma`.

## Profile & stats
| GET | `/me` | → `{user}` | |
| PATCH | `/me` | `name?, locale?, theme?, avatar_color?` → `{user}` | |
| GET | `/me/stats` | → `{projects_count, generations_this_month, credits_balance, storage_used_kb, recent_activity[]}` | |

## Plans & subscription
| GET | `/plans` | → `{plans[]}` | public |
| GET | `/me/subscription` | → `{subscription, plan}` | |
| POST | `/me/subscription` | `{plan_code}` | **501** `{code:"payments_pending_integration"}` until a provider ships — explicit, never faked |

## Credits
| GET | `/credits` | → `{balance, monthly_allowance, resets_at}` | |
| GET | `/credits/transactions?page=` | → paginated ledger | |

## Projects
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/projects?search=&category=&status=&sort=updated_desc` | paginated `{data[], meta}` |
| POST | `/projects` | `name, description?, category?, manifest?` — enforces plan `max_projects` (422 `code:"quota_exceeded"`) |
| GET | `/projects/{id}` | 404 when not owner |
| PATCH | `/projects/{id}` | partial: `name, description, category, status, manifest` |
| DELETE | `/projects/{id}` | soft delete |
| POST | `/projects/{id}/duplicate` | new project `name (copy)` — counts against quota |
| POST | `/projects/{id}/archive` · `/unarchive` | status transitions |
| GET | `/projects/{id}/versions` | `{data[]}` descending |
| GET | `/projects/{id}/versions/{version}` | `{version, manifest}` — used by the diff view |
| POST | `/projects/{id}/versions` | `{manifest, message?}` → snapshot `{version}` |
| POST | `/projects/{id}/versions/{version}/restore` | copies manifest into project, records restore as new version |

## Generations (durable queue)
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/generations` | user's runs, newest first |
| POST | `/generations` | `{mode, prompt, style_direction?, language?, reference_image?}` → **403** `star_gate_locked` while the Free plan is star-locked, **402** when credits insufficient; else 201 `{run}` (status `queued`, credits reserved). The worker claims and executes; a restart closes orphaned runs and refunds automatically |
| GET | `/generations/{id}` | `{run}` incl. `stages`, `events[]`, `result_manifest` when `succeeded` |
| POST | `/generations/{id}/cancel` | only while `queued/running`; queued cancel refunds immediately |
| POST | `/generations/{id}/accept` | `{name, category?}` → creates project from result manifest (quota enforced) |

### Credit costs (server-enforced)
`prompt_to_website: 25 · screenshot_to_website: 25 · ai_redesign: 15 · ai_refactor: 12 · ai_bug_fix: 10 · prompt_to_component: 8 · prompt_to_section: 5 · content_generation: 4`

`screenshot_to_website` additionally requires `reference_image`: a base64 `data:image/(png|jpeg|webp);base64,…` ≤ 2 MB. Without a reachable vision provider the run fails honestly and refunds.

## AI surface
| Method | Path | Notes |
| --- | --- | --- |
| POST | `/ai/projects/{id}/edit` | `{instruction, page_id?}` → natural-language edit; structure-preserving ops applied server-side, validated, saved as a version → `{manifest, version, driver, applied[], skipped[], credits_spent}`. Not mappable → 422 (refunded). Cost 15cr |
| POST | `/ai/projects/{id}/critic` | → `{score, findings[], fixes[], compile_ok}` — deterministic audit |
| POST | `/ai/projects/{id}/critic/apply` | `{fix_codes[]}` → applied fixes as a version → `{manifest, applied[], changes[], version, critique}` |
| POST | `/ai/projects/{id}/agent` | → 201 `{run}` (`awaiting_approval`, plan with risk ratings); 409 when one is already active |
| GET | `/ai/projects/{id}/agent` | → latest agent run or `null` |
| GET | `/ai/agent/{runId}` | → `{run}` |
| POST | `/ai/agent/{runId}/execute` | `{step_ids?}` (defaults to `safe` steps) → applies approved plan as a version **and re-runs the critic + integrity gate on the result** → `{applied[], changes[], version, verification{score_before, score_after, structural_errors_before/after, pages_rendered, regression}, steps[]}`; exactly-once |
| POST | `/ai/agent/{runId}/dismiss` | → status `dismissed` |
| POST | `/ai/import/figma` | `{url \| file_key, token, name?}` → real Figma REST import → 201 project; token never stored; upstream errors mapped honestly (403/404/422/502) |

## TEKA Cloud
| Method | Path | Notes |
| --- | --- | --- |
| POST | `/projects/{id}/publish` | runs real build diagnostics (every page compiles + design-critic snapshot) before going live, stores them with the publish → 201 `{publish_url, version, state:"live", diagnostics{pages[], design_score, critical_findings, duration_ms}}`; page compile failure → **422** `{code:"build_failed"}` |
| GET | `/projects/{id}/publishes` | → `{data[] (version, token, active, publish_url, diagnostics), current}` |
| POST | `/projects/{id}/publishes/{version}/rollback` | repoints the live URL at an older published version |
| DELETE | `/projects/{id}/publishes` | unpublish — the public URL stops resolving (404) |
| POST | `/projects/{id}/domains` | **501** `{code:"domains_pending_integration"}` — honest gate until DNS verification ships |
| GET | `/p/{token}` | **public** — published site HTML with `script-src 'none'` CSP |

## Public preview
| GET | `/preview/{token}` | **public signed URL** → generated static HTML, served with strict CSP (`script-src 'none'` — see ARCHITECTURE §6) |

## Marketplace (foundation)
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/marketplace/templates` | **public** — curated catalog; every manifest is generated by the real engine and validated before listing → `{data[] (id, name, description, category, style_direction, page_count, block_count, preview{palette, fonts, radius, direction, pages[]}), payments_status:"pending_integration"}` |
| POST | `/marketplace/templates/{id}/install` | `{name?}` → creates a real owned project from the template manifest (plan quota enforced) → 201 project |

## Project capability manifest (spec §4)
Every project response carries `capabilities` — an honest, live-recomputed record of what the product supports: structure (hero/footer/sections), navigation kind, animation blocks, responsive devices, i18n direction, hosting (`teka-cloud`, static), export format — and a `backend_features` block where `forms_submit`, `authentication`, `database`, `payments`, `file_storage` are all `supported:false` with explanations until the platform ships them. Never aspirational.

## AI provider configuration (spec §3D)
The gateway resolves a provider descriptor from configuration — never a hardcoded vendor:
`TEKA_AI_PROVIDER` (default `zai`) · `TEKA_AI_MODEL` (optional override, recorded on the run) · `TEKA_AI_TIMEOUT_MS` (5s–600s, default 120s — a hung provider call is cut honestly) · `TEKA_AI_MAX_ATTEMPTS` (1–6, default 2) · `TEKA_LOCAL_ONLY=1` pins the deterministic local engine. Every run logs its resolved provider policy as a `provider` event.

## Notifications
| GET | `/notifications` | `{data[]}` |
| POST | `/notifications/{id}/read` | |
| POST | `/notifications/read-all` | |

## Conventions

- Every write endpoint validates server-side; every project-scoped query is ownership-scoped — cross-user access is 404, tested.
- All list endpoints paginate (`page`, `per_page` ≤ 50).
- Successful generation flows: `queued → running → succeeded` (stages/events available at every poll) or `failed` with actionable `error` + automatic refund. The API never reports `succeeded` without a `result_manifest` — tests enforce this invariant.


## v3 additions (production hardening)

### Health & observability
- `GET /api/v1/health` — liveness; answers `{ ok, time, engine }` without a database round-trip.
- `GET /api/v1/health/ready` — readiness; `200` with `{ ready, engine, database, queue }` or `503` when the store is unavailable.
- `GET /api/v1/health/queue` — worker identity, queued/running/failed counts, in-flight, concurrency, lease and retry policy, oldest queued run.
- Every response carries `X-Request-Id` (accepts an inbound `x-request-id`); ids propagate into `generation_runs.request_id` and `login_events.request_id`.

### Generation idempotency
- `POST /api/v1/generations` accepts an optional `client_request_id` (≤120 chars). The first call creates and charges the run; repeat calls with the same id answer `200` with `{ ..., duplicate: true }` and the ORIGINAL run — no second charge. Charge/refund ledger rows now carry a `meta.run` reference and an internal idempotency key.

### Credits reconciliation
- `GET /api/v1/credits/reconcile` — authenticated; `{ user_id, wallet_balance, ledger_sum, ledger_rows, drift, consistent }`. The ledger is append-only; this endpoint only reports, never repairs.

### Multi-page previews & published sites
- `GET /preview/:token` — home page (manifest path `/`).
- `GET /preview/:token/page/:pageId` — exact page by manifest id.
- `GET /preview/:token/<pagePath>` — page by manifest path (e.g. `/about`); unknown paths answer an honest HTML 404 under the same CSP.
- `GET /p/:token`, `GET /p/:token/page/:pageId`, `GET /p/:token/<pagePath>` — the same three routes for published sites, always rendering the immutable published version snapshot.
- Internal navigation links inside rendered pages are rewritten onto the serving base (`linkBase`), so generated multi-page sites are actually navigable.
