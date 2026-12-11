<div align="center">

# TEKA UNIVERSE

**Imagine Anything. Build Everything.**

An AI-powered universe for creating exceptional websites and web applications —
from a natural-language brief to a generated multi-page site, refined in a professional
visual studio, a motion laboratory and a source-code editor, then exported as real code.

[Architecture](docs/ARCHITECTURE.md) · [API contract](docs/API.md) · [Database](docs/DATABASE.md) · [AI orchestration](docs/AI-ORCHESTRATION.md) · [Security](docs/SECURITY.md) · [Roadmap](docs/ROADMAP.md) · [Phase 0 audit](docs/PHASE-0-AUDIT.md)

</div>

---

## What is in this repository

```
TEKA-UNIVERSE/
├── frontend/   React 18 + TypeScript + Vite + Tailwind CSS — the Universe client
├── backend/    Laravel 12 REST API — auth, projects, credits, plans, AI orchestration
├── docs/       Engineering blueprints (the binding contracts for both sides)
└── .github/    CI (phpunit + vitest/build) and Dependabot
```

## Status (v0.1.0 bootstrap)

| Area | State |
| --- | --- |
| Design system, dark/light themes, token registry | Done |
| Cinematic landing (EN/FA + RTL, canvas particle engine) | Done |
| Auth (register/login/logout, Sanctum Bearer) | Done — client + API + tests |
| Universe Dashboard (projects CRUD, search, filters, context menus, stats, credits, activity) | Done — live API + clearly-labelled demo mode |
| AI generation engine (10-stage pipeline, deterministic `teka-local-v1` driver, LLM adapters for OpenAI-compatible + Anthropic behind env keys) | Core done |
| Generation wizard (brief → live pipeline events → result preview → accept into project) | Done |
| Visual Studio (canvas with select/drag-reorder/inline text edit, layers, components, inspector, console, timeline, Monaco code view with honest round-trip sync, undo/redo, versions, export) | Core done |
| Motion Laboratory (12 presets, parameter stage, NL instruction parser EN/FA, assign to blocks, CSS export) | Core done |
| Credits ledger, plans, quotas (server-enforced) | Done — payments intentionally **not** faked (`501 payments_pending_integration`) |
| Preview publisher (static HTML + strict CSP, signed token) | Done |
| Tests | Backend: 8 feature suites + unit (run in CI) · Frontend: vitest (13 passing) |
| Screenshot-to-website, containerized runtime, Playwright E2E, payments, teams | Planned — see [ROADMAP](docs/ROADMAP.md) |

> **Honesty policy:** no dead buttons, no fake AI results, no placeholder features presented as done.
> When the backend is unreachable the frontend switches to an explicitly-labelled **demo mode**
> powered by the same local generation engine.

## Quick start

### Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:3000
npm run typecheck  # tsc --noEmit
npm test           # vitest
npm run build      # production build
```

Without a running backend the app boots in demo mode (labelled in the UI).

### Backend (requires PHP 8.2+, Composer)

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate

# Local development with SQLite:
touch database/database.sqlite
# in .env: DB_CONNECTION=sqlite, DB_DATABASE=database/database.sqlite

php artisan migrate --seed
php artisan serve  # http://127.0.0.1:8000  (API base: /api/v1)
php artisan test   # full feature + unit suite
```

Production targets MySQL 8 (`DB_CONNECTION=mysql` in `.env`). Schema is driver-portable.

### Connecting the two

`frontend/.env` → `VITE_API_URL=http://127.0.0.1:8000/api/v1` (or rely on the dev proxy `/api` → port 8000).

### AI drivers (server-side only)

| Env var | Effect |
| --- | --- |
| `AI_DRIVER=local` (default) | Deterministic engine — always available, no keys needed |
| `AI_DRIVER=openai` + `AI_OPENAI_KEY` (+ optional `AI_OPENAI_BASE_URL`, `AI_OPENAI_MODEL`) | OpenAI-compatible gateway |
| `AI_DRIVER=anthropic` + `AI_ANTHROPIC_KEY` | Anthropic Messages API |

Keys never reach the frontend; the driver actually used is recorded on every run and shown in the UI.

## Engineering docs

| Document | Content |
| --- | --- |
| [PHASE-0-AUDIT.md](docs/PHASE-0-AUDIT.md) | Repository + environment audit, compatibility report, risks, tooling decisions |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Runtime architecture, monorepo layout, manifest model, motion/performance budgets |
| [API.md](docs/API.md) | Full REST contract (`/api/v1`), error codes, credit costs |
| [DATABASE.md](docs/DATABASE.md) | Schema, integrity rules, ledger discipline, seeder |
| [AI-ORCHESTRATION.md](docs/AI-ORCHESTRATION.md) | Gateway, drivers, 10-stage pipeline, guardrails |
| [SECURITY.md](docs/SECURITY.md) | AuthN/AuthZ, CSP preview isolation, throttling, audit log, secrets policy |
| [ROADMAP.md](docs/ROADMAP.md) | Phase status board + ordered upcoming work |
| [DESIGN-UNIVERSE.json](docs/DESIGN-UNIVERSE.json) | Token registry consumed by both engines (parity by construction) |

## License

Proprietary — © 2026 TEKA. All rights reserved until a license is chosen by the owner.
