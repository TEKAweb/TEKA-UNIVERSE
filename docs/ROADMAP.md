# TEKA UNIVERSE — Development Roadmap

Discipline: every phase has explicit gates. Status is honest — nothing is marked done that is not verifiable.

## Status board (updated 2026-12-12)

| Phase | Scope | Status |
| --- | --- | --- |
| 0 — Repository & Environment Audit | audit, blueprints, repo bootstrap | **Done** — `docs/PHASE-0-AUDIT.md` |
| 1 — Design System & Foundation | tokens, themes, UI kit, app shell, routing, API client | **Done** |
| 2 — Universe Dashboard | welcome, stats, credits, project cards CRUD, search, command palette | **Done** |
| 3 — AI Gateway & Generation Engine | real GLM driver, durable queue, local fallback, pipeline events | **Done** — vision mode ships; screenshot→website live when a gateway is reachable |
| 4 — Live Preview & Isolated Runtime | hardened CSP preview + TEKA Cloud publisher | **Core done** — container hardening scheduled |
| 5 — Visual Studio | canvas, layers, inspector, console, Monaco code view, version diff, undo/redo | **Core done** — drag-reorder + inline text edit + diff shipped |
| 6 — Motion Laboratory | presets, parameter stage, NL instruction parser | **Core done** — keyframe editor scheduled |
| 7 — Full-stack Generation | architecture scaffolding generation (API/DB/CRUD artifacts) | **Planned** — data model reserved, not faked |
| 8 — Credits, Subscriptions, Admin | wallet ledger, quotas, plans enforced server-side | **Core done** — payment integration pending (endpoint returns explicit 501) |
| 9 — Security, Performance, Testing | ownership scoping, shared rate limiter, queue recovery, suites, CI (Node 24 server job) | **Core done** — E2E (Playwright) scheduled |
| 10 — Production Readiness | Vercel deploy path, monitoring, onboarding | **Shipped on Vercel** — durable storage volume scheduled |

## Shipped in the v1.1 upgrade (2026-12-12)

- **Durable generation queue** — SQLite-backed, concurrency-bounded, boot recovery with exactly-once refunds (`server/src/queue.js`).
- **Shared rate limiter** — counters in SQLite, survive restarts, shared across instances on one data dir; configurable `TEKA_TRUST_PROXY` (never blindly trusted).
- **Hardened preview CSP** — `script-src 'none'` (static renders carry zero scripts); no `unsafe-inline` for scripts anywhere.
- **AI Builder, next generation** — `POST /ai/projects/:id/edit`: one natural-language sentence → validated, structure-preserving, versioned ops (LLM driver + deterministic EN/FA local grammar).
- **TEKA Design Intelligence** — deterministic critic (contrast math, placeholder copy, broken links, hierarchy, rhythm, RTL) + one-click versioned fixes.
- **TEKA Cloud** — one-click publish, published-version history, rollback, unpublish on `/p/:token` with the hardened CSP; custom domains are an explicit 501 until DNS ships.
- **TEKA Agent** — audit → risk-rated plan → user approval → executed versioned diff → report.
- **Visual Studio pro** — version-vs-canvas diff (Monaco DiffEditor over real rendered HTML), Publish dialog, AI Builder panel; screenshot-to-website mode in the wizard (vision model, honest failure + refund without a gateway).
- **Figma import** — real REST integration, per-request token (never stored), frames → pages mapping onto registry tokens.
- **CI** — dedicated Node 24 job builds the shared bundle and runs the server suite (53 tests) alongside frontend and Laravel jobs.
- **License** — repo-wide MIT (`LICENSE` + `composer.json` aligned).

## Upcoming work (ordered)

1. **Playwright E2E** — auth → generate → edit → publish golden path across devices.
2. **Payments** — provider selection, then replace the `501` subscribe endpoint with real checkout.
3. **Custom domains** — DNS provider integration (TXT verification), TLS, domain management UI.
4. **Team workspaces (Business tier)** — org model, roles, shared project libraries.
5. **Component Marketplace & Plugin API** — first-party component packs + a signed plugin surface; data models reserved, not faked.
6. **Containerized preview runtime** — per-run disposable sandbox, network-disabled, CPU/time-limited.
7. **3D immersive design direction** — Three.js scenes behind lazy chunks, honoring reduced-motion.
8. **Admin console** — quota editing, abuse dashboards, driver health.

## Definition of done (per feature)

- Typed API contract + server-side validation + authorization test.
- UI states: loading skeleton, error with retry, empty state — all reachable, no dead buttons.
- Unit or feature test proving the acceptance criterion.
- Docs updated; roadmap status flipped only when CI proves it.
