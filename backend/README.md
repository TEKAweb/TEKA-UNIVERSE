# TEKA UNIVERSE — Backend

Laravel 12 REST API for TEKA UNIVERSE: auth (Sanctum Bearer), plan-aware projects with version history, a server-enforced credit ledger, and an AI orchestration pipeline that generates websites from a single prompt (with a deterministic offline `teka-local-v1` engine as the always-available driver).

Product contracts live in the repo-wide docs: **[`../docs/API.md`](../docs/API.md)** is the authoritative REST contract (paths, payloads, status codes) and [`../docs/DATABASE.md`](../docs/DATABASE.md) describes the schema and integrity rules.

## Stack

- PHP ^8.2, Laravel 12 (API-only: `routes/api.php`, JSON errors for every request via `EnsureJsonAccept`)
- Sanctum v4 personal access tokens (Bearer auth)
- SQLite for local dev & tests · MySQL 8 for production (migrations are driver-portable)
- Database queue (or `sync`), no external services required in the default configuration

## Setup

```bash
composer install
cp .env.example .env
php artisan key:generate
php artisan migrate --seed
php artisan serve          # http://localhost:8000 — API base path: /api/v1
```

The seeder creates the three plans (`free`, `pro`, `business`), a demo user (`demo@teka.universe` / `demo-teka-2026`, 500 credits) and three sample projects.

### SQLite for local development

`.env.example` defaults to MySQL. For a zero-dependency local setup:

```env
DB_CONNECTION=sqlite
DB_DATABASE=database/database.sqlite
```

Then `touch database/database.sqlite` (the file must exist) and run `php artisan migrate --seed`.

### Queue worker

Generations are dispatched as `App\Jobs\ProcessGeneration`. With the default `.env.example` (`QUEUE_CONNECTION=database`) a worker must be running for queued runs to progress:

```bash
php artisan queue:work
```

For a single-process development setup, set `QUEUE_CONNECTION=sync` — jobs then run inline (this is what the test suite uses). With `AI_DRIVER=local` the pipeline completes in milliseconds and never touches the network.

## Tests

```bash
php artisan test
```

The suite runs against an in-memory SQLite database (`phpunit.xml`: `DB_DATABASE=:memory:`, `APP_ENV=testing`, `QUEUE_CONNECTION=sync`, `AI_DRIVER=local`), so no external services or `.env` are needed. Feature tests cover the auth flow, project CRUD + ownership policy, credit ledger (402 on empty balance), the full local generation pipeline (including Persian/RTL output, accept and cancel/refund), versioning with restore, and public preview serving (strict CSP headers). CI runs the suite on every push.

## API overview

Full contract with request/response shapes: [`../docs/API.md`](../docs/API.md).

| Area | Endpoints (prefix `/api/v1`) |
| --- | --- |
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| Profile | `GET /me`, `PATCH /me`, `GET /me/stats` |
| Plans | `GET /plans`, `GET /me/subscription`, `POST /me/subscription` (501 until payments ship) |
| Credits | `GET /credits`, `GET /credits/transactions` |
| Projects | `GET/POST /projects`, `GET/PATCH/DELETE /projects/{id}`, `duplicate`, `archive`, `unarchive`, `touch` |
| Versions | `GET/POST /projects/{id}/versions`, `POST /projects/{id}/versions/{version}/restore` |
| Generations | `GET/POST /generations`, `GET /generations/{id}`, `cancel`, `accept` |
| Preview | `GET /preview/{token}` (public, strict CSP) |
| Notifications | `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all` |

Credit costs (`config/teka.php`, server-enforced): `prompt_to_website 25`, `ai_redesign 15`, `ai_refactor 12`, `ai_bug_fix 10`, `prompt_to_component 8`, `prompt_to_section 5`, `content_generation 4`. Signup bonus: 150.

## Folder map

```
app/
  Exceptions/            InsufficientCreditsException (402), QuotaExceededException (422)
  Http/
    Controllers/Api/V1/  Auth, Me, Plan, Subscription, Credit, Project, ProjectVersion,
                         GenerationRun, Notification, Preview (single-action)
    Middleware/          EnsureJsonAccept — JSON errors even without an Accept header
    Requests/            FormRequest validation for every write endpoint
    Resources/           API resources (snake_case output)
  Jobs/                  ProcessGeneration — queue wrapper; refunds on hard failure
  Models/                User, Plan, Subscription, CreditWallet, CreditTransaction,
                         Project, ProjectVersion, GenerationRun, GenerationEvent,
                         Notification, ActivityLog
  Policies/              ProjectPolicy, GenerationRunPolicy (ownership)
  Services/
    Ai/                  Gateway (driver resolution + honest validation + refund on
                         failure), drivers (Local, OpenAI-compatible, Anthropic),
                         HtmlRenderer, StageReporter, ResultValidator
    Ai/Local/            The offline teka-local-v1 pipeline: PromptAnalyzer, PagePlanner,
                         DesignSystemSelector, ComponentComposer, CopyWriter,
                         ManifestAssembler, DesignRegistry
    Credits/             CreditLedger — the only place wallet balances mutate
                         (row-locked transaction, lazy monthly allowance reset)
    Projects/            ProjectService (quota, duplicate, versions), PreviewPublisher
  Support/               ManifestBlueprint, Audit
bootstrap/app.php        Routing, middleware, JSON exception rendering (401/402/404/422)
config/teka.php          Credit costs, plan limits, AI drivers, preview CSP
database/
  factories/             UserFactory, ProjectFactory
  migrations/            0001_01_01_* — one concern per migration, driver-portable
  seeders/               DatabaseSeeder (plans, demo user, sample projects)
routes/api.php           All routes under /api/v1 (limiters: api, auth, preview, generations)
```

## AI drivers

`AI_DRIVER` selects the default driver; if it is unavailable (missing key), the Gateway falls back to the local engine and records a warning event on the run — it never fabricates a successful generation.

| Env var | Values | Purpose |
| --- | --- | --- |
| `AI_DRIVER` | `local` (default), `openai`, `anthropic` | Default driver for generation runs |
| `AI_OPENAI_KEY` | secret string | Enables the OpenAI-compatible driver; empty = unavailable |
| `AI_OPENAI_BASE_URL` | URL (default `https://api.openai.com/v1`) | Any `/chat/completions`-compatible gateway |
| `AI_OPENAI_MODEL` | model id (default `gpt-4o-mini`) | Model used for manifest generation |
| `AI_ANTHROPIC_KEY` | secret string | Enables the Anthropic driver; empty = unavailable |
| `AI_ANTHROPIC_MODEL` | model id (default `claude-3-5-sonnet-20241022`) | Model used for manifest generation |

`local` (`teka-local-v1`) needs no key: it runs the deterministic 10-stage pipeline (`intent → requirements → page_plan → design_system → components → codegen → dependency_validation → compile → error_detection → refinement`) from the token registry (`app/Services/Ai/Local/DesignRegistry.php`, a PHP port of `docs/DESIGN-UNIVERSE.json`), emits every stage into `generation_events`, and supports English and Persian (RTL + Vazirmatn via the `fa` language override).
