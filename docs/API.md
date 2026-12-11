# REST API Contract (v1)

Base URL: `{APP_URL}/api/v1` · Auth: `Authorization: Bearer <token>` (Sanctum personal access tokens) · All responses JSON, snake_case. Errors: `{ "message": string, "errors"?: {field: [..]}, "code": string }`.

Rate limiting: `throttle:api` (60/min general), auth endpoints 10/min, generation creation 10/min. Plan-aware throttling scheduled Phase 8+.

## Auth
| Method | Path | Body | Success | Notes |
| --- | --- | --- | --- | --- |
| POST | `/auth/register` | `name, email, password, password_confirmation` | 201 `{user, token}` | grants signup bonus credits, creates wallet+subscription(free) |
| POST | `/auth/login` | `email, password` | 200 `{user, token}` | |
| POST | `/auth/logout` | — | 200 | revokes current token |
| GET | `/auth/me` | — | 200 `{user, wallet, subscription, plan}` | 401 when token invalid |

## Profile & stats
| GET | `/me` | → `{user}` | |
| PATCH | `/me` | `name?, locale?, theme?, avatar_color?` → `{user}` | |
| GET | `/me/stats` | → `{projects_count, generations_this_month, credits_balance, storage_used_kb, recent_activity[]}` | |

## Plans & subscription
| GET | `/plans` | → `{plans[]}` | public |
| GET | `/me/subscription` | → `{subscription, plan}` | |
| POST | `/me/subscription` | `{plan_code}` | **501** `{code:"payments_pending_integration", message}` until a provider ships — explicit, never faked |

## Credits
| GET | `/credits` | → `{balance, monthly_allowance, resets_at}` | |
| GET | `/credits/transactions?page=` | → paginated ledger | |

## Projects
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/projects?search=&category=&status=&sort=updated_desc` | paginated `{data[], meta}` |
| POST | `/projects` | `name, description?, category?, manifest?` — enforces plan `max_projects` (422 `code:"quota_exceeded"`) |
| GET | `/projects/{id}` | 403 when not owner (ProjectPolicy) |
| PATCH | `/projects/{id}` | partial: `name, description, category, status, manifest` |
| DELETE | `/projects/{id}` | soft delete |
| POST | `/projects/{id}/duplicate` | new project `name (copy)` — counts against quota |
| POST | `/projects/{id}/archive` · `/unarchive` | status transitions |
| GET | `/projects/{id}/versions` | `{data[]}` descending |
| POST | `/projects/{id}/versions` | `{manifest, message?}` → snapshot `{version}` |
| POST | `/projects/{id}/versions/{version}/restore` | copies manifest into project, records restore as new version |

## Generations
| Method | Path | Notes |
| --- | --- | --- |
| GET | `/generations` | user's runs, newest first |
| POST | `/generations` | `{mode, prompt, style_direction?, language?}` → **402** when credits insufficient; else 201 `{run}` (status `queued`, credits reserved) |
| GET | `/generations/{id}` | `{run}` incl. `stages`, `events[]` (streaming-friendly), `result_manifest` when `succeeded` |
| POST | `/generations/{id}/cancel` | only while `queued/running` |
| POST | `/generations/{id}/accept` | `{name, category?}` → creates project from result manifest (quota enforced) |
| GET | `/preview/{token}` | **public signed URL** → generated static HTML, served with strict CSP (see ARCHITECTURE §6) |

### Credit costs (`config/teka.php`, server-enforced)
`prompt_to_website: 25 · ai_redesign: 15 · ai_refactor: 12 · ai_bug_fix: 10 · prompt_to_component: 8 · prompt_to_section: 5 · content_generation: 4`

## Notifications
| GET | `/notifications` | `{data[]}` |
| POST | `/notifications/{id}/read` | |
| POST | `/notifications/read-all` | |

## Conventions

- Every write endpoint validates via FormRequest; every project-scoped endpoint passes through `ProjectPolicy` (ownership) — cross-user access is 403/404, tested.
- All list endpoints paginate (`page`, `per_page` ≤ 50) and support `sort` whitelists.
- Mutating requests require `Accept: application/json`; CORS allows only the configured frontend origin(s) (`config/cors.php`).
- Successful generation flows: `queued → running → succeeded` (stages/events available at every poll) or `failed` with actionable `error`. The API never reports `succeeded` without a `result_manifest` — tests enforce this invariant.
