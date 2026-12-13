# Database Architecture

> **v3 update — dual-engine persistence.** PostgreSQL (via `pg`) is the
> authoritative production database, selected with `DATABASE_URL`. SQLite via
> `node:sqlite` (WAL) remains the dev/test/local-host engine. Both engines run
> ONE async facade (`server/src/store.js`) over ONE schema (`server/src/schema.js`)
> applied by a versioned migration runner (`teka_migrations`); every step is
> additive, idempotent and data preserving. Transactions are atomic on both
> engines (AsyncLocalStorage-scoped pool clients on PostgreSQL with
> `FOR UPDATE` row locks; a serialized promise queue on SQLite). The
> SQLite→PostgreSQL migration path is `server/scripts/migrate-sqlite-to-postgres.mjs`
> (idempotent upserts + per-table verification) — see docs/DEPLOYMENT.md.

# Database Architecture

Primary runtime: **SQLite via `node:sqlite` (WAL)** in `server/` — one real database file at `TEKA_DATA_DIR` (Vercel: `/tmp/teka-data` per instance; long-running hosts: `server/data`). The Laravel `backend/` mirrors the schema in portable migrations (MySQL 8 in PHP production). All timestamps are ISO strings; soft deletes where noted.

## Entity relationship overview

```
users 1─1 wallets 1─* credit_transactions
users 1─1 subscriptions *─1 plans
users 1─* projects 1─* project_versions 1─* publishes
users 1─* generation_runs 1─* generation_events
users 1─* agent_runs *─1 projects
users 1─* notifications
users 1─* activity_log
(rate_limits — key/counters, not user-owned)
```

## Tables (Node runtime)

### users
`id` text pk (`u_…`) · `name` · `email` unique (case-insensitive collation) · `password_hash` (bcrypt) · `locale` default `en` · `theme` default `dark` · `avatar_color` default `#8657FF` · `is_admin` int default 0 · `created_at` · `updated_at`. GitHub identity (v1.5 + security hotfix): `github_id` (partial **UNIQUE** index — one GitHub identity per TEKA account, enforced by the database, migration 019), `github_username`, `github_login_at`, `github_star_verified_at`, and `github_access_token` — **always stored AES-256-GCM encrypted** (`v1.<iv>.<tag>.<ct>`, `server/src/secretbox.js`, key `TEKA_TOKEN_KEY`); `NULL` when no key is configured (fail-closed) or the user never linked. Personalization (v1.5): `theme_preset` (registry-validated id or NULL) · `ui_prefs` json (`density`, `font_scale`, `motion`).

### tokens
`id` · `user_id` fk cascade · `token_hash` unique (SHA-256 of the bearer) · `expires_at` · `last_used_at` · `created_at`

### plans / subscriptions / wallets / credit_transactions
As seeded server-side (`server/src/db.js`): `free` (200cr · 3 projects), `pro` (2,000cr · 50), `business` (6,000cr · 250) — all `pricing_status: pending_integration`, `price_monthly: null` (never a fabricated number). Wallet mutations happen only inside `withTransaction` through `chargeCredits` / `grantCredits` (ledger row + balance atomically; refunds carry `generation_refund` with the run id in `meta` for exactly-once guards).

### projects
`id` · `user_id` fk · `name` · `slug` · `description` · `category` · `status` (`draft`/`published`/`archived`) · `tech_stack` json · `theme_direction` · `manifest` json (see ARCHITECTURE §4) · `preview_token` unique · `published_version` int nullable · `published_token` unique nullable · `published_at` nullable · `created_at` / `updated_at` / `last_opened_at` / `deleted_at`. Index `(user_id, deleted_at, updated_at)`.

### project_versions
`project_id` fk · `version` int (per-project increment) · `message` · `manifest` json · `created_at`; unique `(project_id, version)`.

### publishes (TEKA Cloud)
`id` · `project_id` fk cascade · `version` int · `token` unique (the /p/ URL token) · `active` int — exactly one active row per project · `created_at`. Rollback flips `active` and repoints `projects.published_*`.

### generation_runs
`id` (`gr_…`) · `user_id` fk · `mode` (`prompt_to_website`,`prompt_to_layout`,`screenshot_to_website`,`ai_redesign`,`ai_refactor`,`ai_bug_fix`,`prompt_to_component`,`prompt_to_section`,`content_generation`) · `prompt` · `style_direction` · `language` · `status` (`queued`/`running`/`succeeded`/`failed`/`canceled`) · `driver` (e.g. `zai-glm-4-plus`, `teka-local-v1`) · `stages` json · `result_manifest` / `result_pages` · `tokens_in`/`tokens_out` · `credits_spent` · `error` · `preview_token` · `started_at` (queue claim) · `created_at` / `finished_at`. Index `(user_id, created_at)`.

### generation_events
`run_id` fk cascade · `stage` · `message` · `level` (`info`/`warning`/`error`) · `payload` json · `created_at`; index `(run_id, id)` for ordered streaming.

### agent_runs (TEKA Agent)
`id` (`ag_…`) · `project_id` fk · `user_id` fk · `status` (`awaiting_approval`/`completed`/`dismissed`) · `findings` json · `plan` json (risk-rated steps) · `steps` json (timings) · `executed` json (applied ops + version) · `created_at` / `finished_at`.

### notifications / activity_log / rate_limits
Notifications are typed (`welcome`, `generation_succeeded`, `cloud_published`, `agent_completed`, …). `activity_log` is append-only with `action`, polymorphic `subject_*`, `meta`. `rate_limits` holds fixed-window counters (`key` pk, `count`, `reset_at`) shared by all instances on the same database.

## Integrity & lifecycle rules

1. **Credits are never computed client-side.** Charge = transaction (verify balance → ledger row → decrement); refunds are exactly-once via a ledger guard keyed on the run id.
2. **Durable queue recovery**: at boot, `running` runs (no worker survives a restart) close as `failed` with refund; `queued` runs are re-driven.
3. **Plan quotas** (`max_projects`, monthly credits) are enforced server-side on every relevant request (`402` credits, `422 quota_exceeded` projects).
4. **Monthly allowance reset** is applied lazily on wallet read — no cron dependency.
5. **Version history is never destructive**: restore records a new version; publish snapshots the manifest; rollback only repoints the public token.

## Migration discipline (Node runtime)

Schema lives in `server/src/db.js`: idempotent `CREATE TABLE IF NOT EXISTS` + guarded `ALTER TABLE … ADD COLUMN` helpers (`addColumnIfMissing`) so restarts migrate in place. Laravel migrations mirror the same shapes for PHP stacks.

