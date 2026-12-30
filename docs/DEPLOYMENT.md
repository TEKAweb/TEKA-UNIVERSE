# Deployment & Operations

TEKA UNIVERSE ships as **one Express app with two transports**: the same
`server/src/app.js` runs behind `server/src/index.js` (long-lived process) and
`api/index.js` (Vercel serverless). One codebase, one API contract, one truth.

## Components

| Component | Where it runs | Notes |
| --- | --- | --- |
| SPA (React/Vite) | Vercel static output (`frontend/dist`) or the same Express process | route-level code splitting |
| API (`/api/v1/*`) | `api/index.js` on Vercel (maxDuration 60s) or `node server/src/index.js` | transport-agnostic |
| Preview/published sites (`/preview/*`, `/p/*`) | same app | CSP: `script-src 'none'` |
| Generation queue | in-process worker drained by requests (`pokeQueue`) + heartbeats/lease reaper | see "Background work" below |
| Database | **PostgreSQL (DATABASE_URL)** — authoritative. SQLite (node:sqlite, WAL) is the dev/test/local-host engine | schema via versioned migrations |

## 1 · Database (PostgreSQL in production)

Set `DATABASE_URL` (see [.env.example](.env.example)). On first boot the app
runs its versioned migration runner (schema.js) — additive, idempotent, safe
to run on every deploy. Verify readiness with:

```
GET /api/v1/health        → liveness (no DB round-trip)
GET /api/v1/health/ready  → readiness: DB reachable + queue snapshot
GET /api/v1/health/queue  → worker/lease/attempt counters
```

A scoped schema (`?options=-c search_path=teka,...`) is created automatically —
useful for staging on the same database.

### Migrating an existing SQLite install

The SQLite file is never modified or deleted by the migration. With the app
**stopped** (or effectively read-only):

```
cp /path/to/teka.db /backup/teka-$(date +%F).db        # belt and braces
TEKA_SQLITE_PATH=/path/to/teka.db \
DATABASE_URL=postgres://… \
  node server/scripts/migrate-sqlite-to-postgres.mjs
```

The script provisions the schema, upserts every table by primary key
(idempotent — re-run if interrupted), then verifies row counts per table and
fails loudly on any mismatch.

### Backups & restore (PostgreSQL)

```
# nightly logical backup (cron)
pg_dump --format=custom "$DATABASE_URL" > backup-$(date +%F).dump

# restore into a fresh database, then repoint DATABASE_URL
pg_restore --clean --if-exists --dbname "$RESTORE_URL" backup-YYYY-MM-DD.dump
```

Managed providers (Neon, Supabase, RDS) add point-in-time recovery on top —
prefer their automatic backups over hand-rolled cron when available. Integrity
is checkable at runtime: `GET /api/v1/credits/reconcile` proves
wallet == SUM(ledger) for the caller; the admin panel exposes the same for any
user.

## 2 · Background work (generation queue)

Runs execute on a durable database-backed queue:

- atomic claiming (PostgreSQL `FOR UPDATE SKIP LOCKED`; serialized tx on SQLite)
- worker leases renewed by heartbeats (default lease 90s, tick 22.5s)
- a lease reaper recovers only expired leases — a restarting instance can
  never mark another healthy instance's run as failed
- bounded retries with exponential backoff + jitter (`TEKA_QUEUE_MAX_ATTEMPTS`),
  then dead-letter with an exactly-once automatic refund (unique ledger keys)
- cancellation is race-safe for queued and running runs

On serverless, every API request drains queued work (`pokeQueue`) within the
60s function budget. **For serious volume, run the same app as a long-lived
worker** (`node server/src/index.js` on a small VM/Fly.io/Railway instance with
the same `DATABASE_URL`): claiming is multi-instance safe by construction.
`GET /api/v1/health/queue` exposes depth, in-flight, and oldest-queued age for
monitoring.

## 3 · Vercel

`vercel.json` wires the rewrites (API, previews, published sites, SPA fallback)
and the 60s function limit. Required environment variables: `DATABASE_URL`,
`GITHUB_CLIENT_ID` (public), `GITHUB_CLIENT_SECRET` (server-side),
**`TEKA_TOKEN_KEY`** (`openssl rand -hex 32` — GitHub access tokens are
AES-256-GCM encrypted at rest; without it the deployment is fail-closed and
tokens are not persisted), plus the optional AI/mirror settings from
[.env.example]. After the first deploy, add the callback URL to the GitHub
OAuth app configuration:
`https://<your-domain>/api/v1/auth/github/callback`.

### GitHub token encryption migration (data-preserving)

- **Fresh installs**: nothing to do — set `TEKA_TOKEN_KEY` before first boot.
- **Pre-encryption installs**: every boot runs an idempotent sweep that
  encrypts legacy plaintext tokens once the key exists; existing connections
  are never dropped and already-encrypted rows are never rewritten. To
  migrate on your own schedule instead:
  `TEKA_TOKEN_KEY=<key> node server/scripts/migrate-github-tokens.mjs [--dry-run]`.
- **Key rotation**: `TEKA_TOKEN_KEY=<new> TEKA_TOKEN_KEY_OLD=<old> node
  server/scripts/migrate-github-tokens.mjs` re-encrypts all rows with the new
  key, then remove the old key from the environment.
- A lost key does not destroy data: unreadable rows stay untouched and the
  affected users re-link GitHub (Settings → Connections) after the key is
  restored.

## 3.1 · Iranian payments (ZarinPal)

Checkout is optional: without the gateway variables the payments API answers
`503 gateway_not_configured` and the UI hides the buy buttons (nothing fails in
the browser).

| Variable | Required | Meaning |
| --- | --- | --- |
| `ZARINPAL_MERCHANT_ID` | yes | Merchant UUID from the ZarinPal panel |
| `ZARINPAL_CALLBACK_URL` | yes | `https://<your-domain>/api/v1/payments/verify` |
| `ZARINPAL_SANDBOX` | no | `true` → sandbox gateway, no real money |
| `ZARINPAL_API_BASE` | no | test / self-hosted proxy override of the gateway base URL |
| `TEKA_PLAN_PRICE_PRO_TOMANS` | no | default `490000` |
| `TEKA_PLAN_PRICE_BUSINESS_TOMANS` | no | default `1900000` |

Money rules enforced in code (`server/src/payments.js`):

- amounts are **Tomans** end to end; the browser sends a package id only, and a
  client-sent amount is rejected with `422 amount_not_allowed`;
- the pending → paid flip and the credit grant share one transaction keyed by
  `payment:<id>`, and `payments.authority` is UNIQUE — a replayed callback,
  a double-click or a retry can never double-credit;
- ZarinPal's "already verified" answer (code `101`) is treated as success;
- logs carry the payment id and gateway codes, never the merchant id or a token.

## 4 · Rollback

- **App**: redeploy the previous build (Vercel instant rollback) — the schema
  migrations are additive and forward/backward tolerant by design; never ship
  a code version older than the schema version it cannot read.
- **Database**: restore a `pg_dump` snapshot into a new database and repoint
  `DATABASE_URL` (or use the provider's PITR).
- **Published sites**: per-project rollback is a product feature
  (`POST /projects/:id/publishes/:version/rollback`) — versions are immutable
  snapshots.

## 5 · Observability

Every request carries `x-request-id` (returned to clients) and logs one
structured JSON line (method, path, status, duration, user_id when
authenticated — never secrets). Failed requests ≥500 log with the incident id.
Admin endpoints expose queue health, reconciliation and external-mirror state.
