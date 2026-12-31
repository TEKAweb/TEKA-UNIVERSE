# Engineering report v4 — persistence incident, PostgreSQL hardening, Persian-first i18n

Date: 2026-12-31 · Branch: `feat/v4-persistence-persian-first` · Baseline: `main` @ `fc9cb63`

## 1. Audit — what the repository actually is

| Layer | Reality |
| --- | --- |
| Runtime | Node 24 · Express (`server/src/app.js`) — one app, two transports: `server/src/index.js` (long-running) and `api/index.js` (Vercel serverless). |
| Frontend | React 18 · TypeScript · Vite · Tailwind · Zustand · Monaco (`frontend/`). |
| Parity backend | Laravel 12 (`backend/`) — same contract for PHP self-hosters; not part of the Vercel deployment. |
| Database | Dual engine behind one facade (`server/src/store.js`): PostgreSQL when `DATABASE_URL` is set, otherwise SQLite (`node:sqlite`, WAL). Versioned, additive migrations (`schema.js` → `teka_migrations`). |
| Auth | Email + bcrypt, opaque bearer tokens stored as SHA-256 in `tokens` (`TTL 30d`), optional GitHub OAuth. |

### Root cause of the persistence incident (confirmed, not assumed)

`GET https://teka-universe.vercel.app/api/v1/health` answered `{"ok":true,"engine":"sqlite"}`.
Production therefore ran on a SQLite file under the serverless temp directory. That directory is
wiped on every instance recycle and every redeploy, and each warm instance had its own copy:
accounts, sessions and projects were written, then silently lost. The PostgreSQL engine existed in
code but was never wired into the deployment, and nothing refused the fallback.

### Other defects found and fixed

| # | Defect | Where | Fix |
| --- | --- | --- | --- |
| 1 | Silent fallback to an ephemeral store in production | `store.js` | Production (`NODE_ENV=production`) on a serverless SQLite store now refuses to boot (`database_not_configured`) unless the operator opts in with `TEKA_ALLOW_EPHEMERAL_STORE=1`. |
| 2 | TLS to PostgreSQL disabled or unverified | `store.js` | TLS on by default with certificate verification for every non-loopback host; `TEKA_PG_SSL` / URL `sslmode` can relax it; loopback stays plaintext. |
| 3 | Pool sized for a long-running server on serverless | `store.js` | `VERCEL=1` → `max 3`, 10 s idle, 30 s query timeout (all env-tunable). |
| 4 | Concurrent cold boots could race migrations | `store.js` | Migrations run inside one transaction under `pg_advisory_xact_lock` with a bounded `lock_timeout`; a waiting instance re-reads the applied set after the lock. |
| 5 | `exec()` ignored the transaction scope | `store.js` | DDL inside a transaction now runs on the same client (migrations are atomic). |
| 6 | **Idempotent charge raised 500 on PostgreSQL under concurrency** | `db.js` | The idempotency pre-check ran *before* the wallet row lock; concurrent retries raced into the unique index. The pre-check now runs after `FOR UPDATE`, scoped by user. |
| 7 | Version allocation race (autosave + manual save) | `projects.js` | `SELECT … FOR UPDATE` on the project row before `MAX(version)+1`. |
| 8 | A database blip crashed the process | `queue.js` | `drain()` was called with `void` and no `catch` — an unreachable database became an unhandled rejection (fatal on Node 24). Now logged and retried. |
| 9 | Database outages answered `500 server_error` | `store.js`, `app.js` | Connection-class errors (SQLSTATE 08/53/57P01, ECONNREFUSED/RESET/TIMEDOUT, closed store) answer a retryable `503 database_unavailable`; readiness reports `database: "unreachable"`. |
| 10 | Store lazily re-opened after shutdown | `store.js` | A closed store answers 503 until the next `initStore()` — no fresh connections mid-drain. |
| 11 | Health hid durability | `app.js` | `/health` reports `persistence` (durable/volume/local-file/ephemeral) and warns when ephemeral; `/health/ready` adds migrations + pool diagnostics. |
| 12 | `contact.test.mjs` read the SQLite file directly — failed on PostgreSQL CI | `test/contact.test.mjs` | Reads through the store facade when `DATABASE_URL` is PostgreSQL (confirmed failing on `main`). |
| 13 | Relative `TEKA_STATIC_DIR` 500'd the SPA | `app.js` | Resolved to an absolute path. |
| 14 | Studio had **no autosave**; leaving with unsaved work lost it | `StudioPage.tsx`, `TopBar.tsx`, `projects.js` | Debounced autosave (PATCH, no version, no activity-log spam); the back control asks before discarding unsaved work. |

## 2. Persian-first i18n (frontend)

- New central module `frontend/src/i18n/` (`fa.ts`, `en.ts`, `index.ts`): Persian is the default
  language, one writer of `<html lang dir>`, typed dictionaries (the build fails on a missing key),
  interpolation, localized numbers/dates, and `localizedError()` which maps server error codes and
  validation phrases to Persian messages.
- The account locale (`user.locale`) is synced into the store; registration sends the chosen locale.
- Localized surfaces: app shell + command palette, dashboard (cards, stats, activity, new-project
  modal), the generation wizard and result step, settings, the Studio chrome (top bar, panels,
  inspector labels, toasts), shared UI, error boundary, route fallback. Server/API codes are
  translated at the edge.
- RTL fixes in shared primitives: Switch knob, Select arrow, Slider track, Toaster position,
  Tabs spacing, dropdown origin, directional icons; `<bdi>` for emails and user content.
- Tests: `frontend/src/test/i18n.test.ts` (parity, default locale, document direction,
  interpolation, error mapping).

## 3. Evidence

| Suite | Result |
| --- | --- |
| Server · SQLite (`npm test`) | see `final-sqlite.log` summary in the PR |
| Server · PostgreSQL 17 embedded (`node scripts/run-with-pg.mjs npm run test:pg`) | see `final-pg.log` summary in the PR |
| Persistence acceptance (`server/test/persistence-acceptance.test.mjs`) | the ten P0 criteria + production guard + concurrent cold boots, on both engines |
| Frontend | `typecheck` ✓ · `vitest` 77/77 ✓ · `vite build` ✓ |
| Visual | dashboard and Studio rendered in Persian RTL (Vazirmatn, Persian digits, mirrored panels) |

## 4. Deployment — what the operator must do

1. Provision a managed PostgreSQL (Neon, Supabase, …). Use the **pooled** connection string on the
   transaction mode when the provider offers one.
2. Set on Vercel → Project → Settings → Environment Variables (Production **and** Preview):
   `DATABASE_URL=postgres://…` (TLS is verified by default; add `?sslmode=require` only if your
   provider's certificate chain is not publicly trusted).
3. Optional: `TEKA_TOKEN_KEY` (GitHub token encryption), `TEKA_ADMIN_EMAILS`, `TEKA_PG_POOL_MAX`.
4. Redeploy. Verify `GET /api/v1/health` → `"engine":"postgres","persistence":"durable"` and
   `GET /api/v1/health/ready` → `200` with `migrations.pending: 0`.
5. Until step 2 is done, the production API answers `503 database_not_configured` for data routes.
   That is intentional: the previous behaviour lost every account and project on each recycle.
6. Backups: enable the provider's point-in-time recovery / daily snapshots; `pg_dump` of the
   schema is a full restore path (no binary blobs are stored outside `TEXT` columns).

## 5. Remaining limitations (honest list)

- Password reset and e-mail verification are not implemented (no mail transport in the stack).
- Admin panel, Motion Lab, Copilot prompts, parts of the Inspector and tooltips remain English.
- Studio: no per-breakpoint style contexts, multi-select, nesting, rulers, or reusable components;
  AI Edit/Critic/Agent still read the last *saved* manifest (autosave narrows the window to ~1.5 s)
  and apply without a preview step; the Inspector's `maxWidth` is written but not yet rendered.
- Vazirmatn is loaded from Google Fonts; self-hosting (unreliable CDN access from Iran) needs
  binary font files, which the GitHub connector used here cannot transfer.
- The Laravel `backend/` was not changed; it shares the contract but not this hardening.

> Studio v5 (visual editor, responsive overrides, layers, AI preview, workspace prefs) is documented in `ENGINEERING-REPORT-v5-studio.md`.
