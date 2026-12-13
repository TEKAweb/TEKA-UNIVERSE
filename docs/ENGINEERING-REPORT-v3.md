# TEKA UNIVERSE — Engineering Report: Production Hardening (v3)

Branch: `repair/production-hardening` (baseline `79f71d3`, pushed)
Commits: `ec3b8c1` (server core), `e787fbd` (multi-page + frontend), `3591750` (CI + eval + docs + migration tooling)
Verification: **111 tests · 110 pass · 0 fail on BOTH SQLite and PostgreSQL 16** · frontend 36/36 · typecheck clean · production build clean · eval gate 100% on all gated metrics.

---

## 1 · Confirmed bugs (found with evidence, fixed with regression tests)

| # | Bug (evidence at baseline) | Root cause | Fix | Regression test |
| --- | --- | --- | --- | --- |
| B1 | Multi-page sites were NOT multi-page: `preview.js:36` and `cloud.js:189` rendered only `manifest.pages?.[0]?.id`; every generated nav link pointed at a dead URL | renderer had no per-page routing; nav emitted raw page paths nobody served | per-page routes by path and id on both preview and published serving; honest HTML 404s under the same CSP; `linkBase` rewrites internal links onto the serving base | `production-hardening.test.mjs` — preview + published multi-page, 404s, CSP on 404 |
| B2 | Published sites leaked live edits: `publicCloudRoutes` fell back to `project.manifest` when the version row lookup missed | weak version pinning | version snapshot is authoritative; publish/rollback/unpublish now run in transactions | version-isolation test (edit-after-publish does not change the live URL) |
| B3 | Any instance booting failed EVERY `running` run: `queue.js recoverOrphans()` closed all running runs at boot and refunded them | process-local assumptions; no lease concept — multi-instance unsafe | worker leases + heartbeats; the reaper recovers ONLY rows whose lease expired; legacy no-lease rows are closed honestly; bounded retries with backoff; dead-letter after `TEKA_QUEUE_MAX_ATTEMPTS` | "healthy worker with fresh lease is NEVER recovered", "expired lease re-queued with backoff", "retry limit dead-letters and refunds exactly once (twice-safe)" |
| B4 | Screenshot references lived in process memory (`visionRefs` Map): a restart — or another worker claiming the run — lost the reference, and the run executed **without** the image instead of failing honestly | non-durable handoff for queued work | `generation_references` table: server-side, user-scoped, expiring rows; missing reference at execution → honest failure + refund | vision-reference test + gateway honesty path |
| B5 | Refunds could double-apply in race windows: `refundOnce` matched prior refunds by a `LIKE` on JSON meta, not by a uniqueness guarantee | idempotency enforced by query convention, not by the database | `credit_transactions.idempotency_key` with a UNIQUE index; every charge/refund/grant carries a key; reservation rows guard settle transitions | unit pins: retry charge returns same balance, one ledger row per key, double-recovery refunds once |
| B6 | Publish flows were multi-statement, non-transactional: a crash between INSERT publish and UPDATE project left inconsistent state | no transaction wrapper | publish/rollback/unpublish/project+version creation wrapped in `withTransaction` | covered by the publish/rollback suite (both engines) |
| B7 | Rate limiting was honest per-process only under DB failure; PostgreSQL path didn't exist | pre-pg architecture | one atomic `INSERT … ON CONFLICT … RETURNING` upsert on PG; serialized queue on SQLite; documented Redis upgrade path | full suite runs the limiter on both engines |
| B8 | Session/TOKEN hygiene: expired tokens were never swept; TTL was hardcoded | no lifecycle job | `TEKA_SESSION_TTL_DAYS` (default 30) + leader-leased maintenance sweep (sessions, OAuth states, exchange codes, stale references, expired reservations) | sweep invariants in store tests |
| B9 | Scheduler duplication: every instance ran its own external-DB mirror interval and sweep timers | no cross-instance coordination | `system_leases` (atomic test-and-set, TTL takeover) single-leaders the mirror, maintenance sweep and reaper | suite runs on multi-child PG without duplicate effects |
| B10 | Admin user search was case-sensitive on PostgreSQL (`LIKE` semantics differ from SQLite) | dialect-dependent `LIKE` | `lower()` on both sides of the comparison | admin suite on PG |
| B11 | `external_db_watermarks` upsert: `synced_rows = synced_rows + excluded.synced_rows` is ambiguous in PostgreSQL | unqualified column reference in upsert | qualified target-column reference | external-db sync tests on PG |
| B12 | `information_schema` column guard was cross-schema: a scoped-schema install (staging/tests) could skip migrations because another schema had the column | unscoped metadata query | guard scoped with `table_schema = current_schema()` | PG suite with per-run schemas |
| B13 | Legacy `generation_runs.started_at` column had no migration step (added historically by runtime `addColumnIfMissing` only) | migration history was implicit in boot code, not versioned | every historical column is now an explicit, guarded migration step | fresh-engine boot on both dialects |
| B14 | Multi-page engine output was unreachable: the local generator built extra pages but kept all nav links as in-page anchors | planner never wired page links | cross-page refinement stage (home nav reaches every page; sub-pages link home) | eval metric `multipage_reachable` 80% → 100%, gated in CI |

## 2 · Files changed

Core: `server/src/store.js` (new), `server/src/schema.js` (new), `server/src/db.js`, `server/src/queue.js`, `server/src/leases.js` (new), `server/src/ratelimit.js`, `server/src/auth.js`, `server/src/credits.js`, `server/src/me.js`, `server/src/resources.js`, `server/src/notifications.js`, `server/src/projects.js`, `server/src/generations.js`, `server/src/admin.js`, `server/src/externaldb.js`, `server/src/stargate.js`, `server/src/github-oauth.js`, `server/src/ai-routes.js`, `server/src/marketplace.js`, `server/src/agent.js`, `server/src/intelligence.js`, `server/src/ai/gateway.js`, `server/src/ai/local.js`, `server/src/app.js`, `server/src/index.js`, `server/src/util.js`, `api/index.js`
Web: `server/src/preview.js`, `server/src/cloud.js`, `frontend/src/lib/manifestToHtml.ts`, `frontend/src/lib/engine/generator.ts`, `frontend/src/router.tsx`, `frontend/src/components/ErrorBoundary.tsx` (new)
Tests: `server/test/*` (converted + `production-hardening.test.mjs` new + `db-scope.mjs` new)
Ops: `.github/workflows/ci.yml`, `server/package.json` (`pg` dep, `test:pg` + `eval` scripts), `server/eval/*` (new), `server/scripts/migrate-sqlite-to-postgres.mjs` (new), `.env.example` (new), `docs/DEPLOYMENT.md` (new), `docs/{DATABASE,SECURITY,ROADMAP,API}.md`, `README.md`

## 3 · Architectural improvements

1. **One async store facade, two real engines.** Every data access is `await db.get/run/all` with dialect-neutral SQL; PostgreSQL gets pooled connections, AsyncLocalStorage transaction scope and `FOR UPDATE` locking; SQLite (dev/test) gets a serialized promise queue so transactions can never interleave. This killed the /tmp-ephemeral-data architecture without a blind rewrite: the API contract, resources and routes are unchanged.
2. **Versioned, additive, per-dialect migrations** (`teka_migrations`): fresh databases converge to the same shape; existing installs upgrade in place; nothing destructive has ever been shipped.
3. **Queue correctness by construction**: claiming/heartbeats/reaper/dead-letter work identically for one process, serverless, or N instances.
4. **Exactly-once money movements** through unique ledger keys — the ledger is append-only and reconcilable (`SUM(amount) == balance` is now an assertable invariant and an endpoint).
5. **Graceful lifecycle**: migrations complete before any request is answered (both transports await the same bootstrap; the server refuses to listen if the store cannot initialize), SIGTERM drains the queue and closes the pool.

## 4 · Security fixes & hardening

- Session TTL configuration + periodic sweeps (expired tokens never authenticate).
- Async-safe auth middleware (no more sync fast-path races); emails normalized to lowercase identity across engines.
- Rate limiting durable and atomic on PG; failure degrades to per-process enforcement, never to no enforcement.
- Leader leases prevent duplicate schedulers (external DB mirror, sweeps, reaper) across scaled-out instances.
- Reference images are server-side secrets with TTL and per-run ownership; never serialized to clients; never mirrored externally.
- Secret-scan of the tree is clean; `GITHUB_CLIENT_SECRET` remains server-side-only and every OAuth endpoint answers honestly when it is absent.
- The GitHub Star Gate is unchanged and honest: OAuth-linked accounts verify through their authenticated session; the username-scan limitation remains documented in SECURITY.md.

## 5 · Database migrations

Applied automatically at boot by the runner (no manual step): `001_core_schema(+pg)`, agent/publish tables, email normalization + lower(email) unique index, star-gate columns, cloud publish columns, mirror cursors + backfill, admin tables, OAuth columns/tables, rate limits, v3 queue lease/attempt/run_at/request_key columns + indexes, ledger idempotency key + unique index, `credit_reservations`, `generation_references`, `system_leases`, request-id columns. SQLite→PostgreSQL data migration: `server/scripts/migrate-sqlite-to-postgres.mjs` (idempotent upserts, per-table verification, verified end-to-end in this environment: 16 rows across 7 populated tables moved and reconciled).

## 6 · New tests

- `production-hardening.test.mjs` (9 tests): multi-page preview/publish/404s/version-isolation/rollback/unpublish, durable vision references, lease-safety/reaper/dead-letter pins, ledger idempotency pins, duplicate `client_request_id` dedupe.
- `db-scope.mjs`: per-file and per-child PostgreSQL schema isolation so suites run against a real PG with zero cross-contamination.
- All 7 pre-existing suites converted to the async facade (no assertion weakened; the orphan-recovery assertion now pins the new legacy-recovery contract).
- Eval gate: `npm run eval` (10 fixed scenarios × 6 metrics, thresholds enforced).

## 7 · Test results (this environment)

- SQLite: `111 tests, 110 pass, 0 fail, 1 skipped (opt-in live-AI test)`.
- PostgreSQL 16 (embedded, real server via `DATABASE_URL`, sequential runner): `111 tests, 110 pass, 0 fail, 1 skipped`.
- Frontend: `tsc --noEmit` clean; vitest `36/36`; production build succeeds; initial JS bundle 625 KB → 329 KB (gzip 190 KB → 105 KB) via route-level splitting.
- Eval: 100% on structural, compile, nav_integrity, contrast, rtl (gated); multipage reachability 100% (up from 80%).

## 8 · Build results

`npm run build:all` green: shared bundle rebuild (`server/scripts/bundle-shared.mjs`), Vite production build (30 chunks), no type errors, no failed chunks. CI (`.github/workflows/ci.yml`) now runs: server (Node 24 + eval gate), **server-postgres (PostgreSQL 16 service)**, frontend (typecheck+vitest+build), parity backend (Laravel).

## 9 · Deployment status

- **Not deployed by this work** — honesty first: production deployment was not performed or verified here. The branch is pushed; merging to `main` triggers the existing Vercel pipeline.
- **Required production action before merging**: set `DATABASE_URL` (PostgreSQL, e.g. Neon/Supabase free tier) in Vercel environment variables. Without it, Vercel keeps using ephemeral `/tmp` SQLite (the exact problem this branch fixes) — the app still boots and serves, but data is per-instance and non-durable.
- Also required for GitHub sign-in: `GITHUB_CLIENT_SECRET` (server-side) and the callback URL `https://teka-universe.vercel.app/api/v1/auth/github/callback` registered in the GitHub OAuth app. Existing data migration path: `docs/DEPLOYMENT.md` §1.
- Post-merge verification checklist: `GET /api/v1/health/ready` (expect `ready:true, engine:"postgres"`), one generation run end-to-end, one publish + multi-page navigation check.

## 10 · Remaining limitations (stated honestly)

- Payments remain a `501 pending_integration`; plan changes never charge or grant.
- Custom domains remain a `501` until real DNS ownership verification exists.
- Generation is a static-site platform; full-stack generation (DB/API/auth) is still roadmap-only and must not be advertised as supported.
- LLM-path evaluation requires a reachable provider (`RUN_LLM_EVAL=1`); the CI gate evaluates the deterministic engine, which is what un-configured deployments actually run.
- Playwright browser E2E is not in this branch; the HTTP suite covers the 20 directive workflows at the API level, and real browser automation is the next QA investment.
- On serverless, queue draining piggybacks on requests within the 60s function budget; sustained high volume wants the documented dedicated worker process.
- The Laravel `backend/` parity app is untouched by this branch (it has its own CI job and remains a parallel implementation).

## 11 · Known risks

- The async conversion touched ~184 call sites; mitigations were: full-suite runs on two engines after every structural change, the new regression suite, and express `ah()` wrappers so async rejections always reach the error handler. Residual risk: a rarely-hit route behaving differently under concurrency on PG — the sequential PG CI job plus the lease/idempotency pins cover the highest-risk paths.
- `client_request_id` uniqueness is scoped per user; collision across users is intentionally harmless.
- Embedded PostgreSQL is used for CI/verification only — production must use a managed Postgres with real backups.

## 12 · Estimated infrastructure requirements

- Minimum viable production: managed PostgreSQL (free tiers of Neon/Supabase suffice to start: ~0.5 GB covers tens of thousands of manifests), Vercel free/pro for SPA + API, optional $0–5/mo tiny VM for a dedicated worker when generation volume grows.
- Recommended: PG with automated daily backups + PITR, error tracking (Sentry free tier) fed by the structured request logs' correlation ids, uptime monitor on `/api/v1/health/ready`.

## 13 · Prioritized remaining roadmap

1. Set production `DATABASE_URL` + run the SQLite→PG migration (blocks all durable-data value; ~30 min with the documented script).
2. Provide `GITHUB_CLIENT_SECRET` + callback registration to turn on GitHub sign-in (code already shipped and tested).
3. Playwright E2E over the 20 directive workflows + a preview-deploy smoke job.
4. Real payment provider integration (plan changes currently answer 501 by design).
5. Custom domains with real DNS verification.
6. LLM-backed eval runs in CI (requires provider credentials in CI secrets).
7. Redis-backed rate limiting when the platform scales beyond one database region (documented upgrade path).

## 14 · Verification provenance

- Baseline commit: `79f71d3` (branch point, clean tree, 102 tests / 101 pass).
- Work commits: `ec3b8c1`, `e787fbd`, `3591750` — authored by `mohammad sadeghi <298368160+mhmdsdqi87-cloud@users.noreply.github.com>`; pushed to `origin/repair/production-hardening`; no secrets in the tree (scanned); no fabricated states added anywhere — every "success" response in this branch corresponds to a real database row.
