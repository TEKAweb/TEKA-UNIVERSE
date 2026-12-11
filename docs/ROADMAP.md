# TEKA UNIVERSE — Development Roadmap

Discipline: every phase has explicit gates. Status is honest — nothing is marked done that is not verifiable.

## Status board (bootstrap delivery, 2026-12-11)

| Phase | Scope | Status |
| --- | --- | --- |
| 0 — Repository & Environment Audit | audit, blueprints, repo bootstrap | **Done** — `docs/PHASE-0-AUDIT.md` |
| 1 — Design System & Foundation | tokens, themes, UI kit, app shell, routing, API client | **Done** |
| 2 — Universe Dashboard | welcome, stats, credits, project cards CRUD, search, command palette | **Done** (live + demo repository) |
| 3 — AI Gateway & Generation Engine | driver contract, local engine, pipeline events, wizard UI | **Core done** — LLM drivers ship behind env keys; screenshot-to-website planned |
| 4 — Live Preview & Isolated Runtime | static CSP preview publisher (done), container runtime | **Partial** — container hardening scheduled |
| 5 — Visual Studio | canvas, layers, inspector, console, Monaco code view, undo/redo, versions | **Core done** — drag-reorder + inline text edit shipped; asset pipeline v2 scheduled |
| 6 — Motion Laboratory | presets, parameter stage, NL instruction parser, assign to blocks | **Core done** — keyframe editor scheduled |
| 7 — Full-stack Generation | architecture scaffolding generation (API/DB/CRUD artifacts) | **Planned** — data model reserved, not faked |
| 8 — Credits, Subscriptions, Admin | wallet ledger, quotas, plans enforced server-side | **Core done** — payment integration pending (endpoint returns explicit 501) |
| 9 — Security, Performance, Testing | ownership policies, throttling, audit log, suites, CI | **Core done** — E2E (Playwright) scheduled |
| 10 — Production Readiness | deploy pipeline, monitoring, onboarding | **Planned** |

## Upcoming work (ordered)

1. ~~CI green on first push~~ — **Done** (2026-12-11). The first run surfaced four real issues, each fixed and verified by CI: Laravel 11 EOL (upgraded to 12), missing PSR-4 compliance, missing `nunomaduro/collision`, Eloquent FK mismatches on wallet/run relations, and a multibyte-safe brand-trim bug that broke Persian generation. Backend: 38 tests passing. Frontend: 13 tests + build passing.
2. **Screenshot-to-website** — reference-image ingestion through the gateway (vision model adapter), output constrained to existing block templates.
3. **Containerized preview runtime** — per-run disposable sandbox, network-disabled, CPU/time-limited.
4. **Playwright E2E** — auth → generate → edit → export golden path across devices.
5. **Payments** — provider selection, then replace the `501` subscribe endpoint with real checkout; prices remain configurable in `config/teka.php` until then.
6. **Team workspaces (Business tier)** — org model, roles, shared project libraries.
7. **3D immersive design direction** — Three.js scenes behind lazy chunks, honoring reduced-motion.
8. **Admin console** — quota editing, abuse dashboards, driver health.

## Definition of done (per feature)

- Typed API contract + server-side validation + authorization policy test.
- UI states: loading skeleton, error with retry, empty state — all reachable, no dead buttons.
- Unit or feature test proving the acceptance criterion.
- Docs updated; roadmap status flipped only when CI proves it.
