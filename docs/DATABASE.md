# Database Architecture

Production: **MySQL 8** (`utf8mb4_unicode_ci`) · Dev/Test: SQLite (migrations are driver-portable). All tables use InnoDB-compatible, driver-neutral column types. Timestamps + soft deletes where noted.

## Entity relationship overview

```
users 1─1 credit_wallets 1─* credit_transactions
users 1─* subscriptions *─1 plans
users 1─* projects 1─* project_versions
users 1─* generation_runs 1─* generation_events
generation_runs *─1 projects (nullable — runs may be standalone)
users 1─* notifications
users 1─* activity_logs (polymorphic subject)
```

## Tables

### users
`id` ULID pk · `name` string · `email` string unique · `email_verified_at` nullable · `password` string (hashed) · `locale` enum(`en`,`fa`) default `en` · `theme` enum(`dark`,`light`,`system`) default `dark` · `avatar_color` string(7) default generated · `is_admin` bool default false · `last_seen_at` nullable · timestamps · softDeletes

### personal_access_tokens (Sanctum)
standard Sanctum migration — Bearer token auth for the SPA.

### plans
`id` ULID pk · `code` unique (`free`,`pro`,`business`) · `name` string · `description` text nullable · `price_monthly` **nullable** decimal — `NULL` means *pricing pending payment integration* (never a fabricated number) · `pricing_status` enum(`pending_integration`,`active`) default `pending_integration` · `credits_monthly` int · `max_projects` int · `features` json (feature flags per tier) · `sort` int · `is_active` bool · timestamps

### subscriptions
`id` ULID pk · `user_id` fk · `plan_id` fk · `status` enum(`active`,`pending_payment`,`canceled`,`past_due`) · `current_period_start`/`current_period_end` nullable dates · `provider` nullable string — stays `NULL` until a payment provider is integrated · `provider_ref` nullable · timestamps

### credit_wallets
`id` pk · `user_id` fk unique · `balance` int default 0 (non-negative CHECK) · `monthly_allowance` int default 0 · `allowance_reset_at` nullable date · timestamps. **Wallet mutations only through `CreditLedger` service** (row-locked transaction, ledger + wallet updated atomically).

### credit_transactions
`id` pk · `wallet_id` fk · `amount` int (signed) · `balance_after` int · `reason` enum(`monthly_allowance`,`generation_charge`,`generation_refund`,`admin_grant`,`signup_bonus`) · `reference_type`/`reference_id` nullable polymorphic · `meta` json nullable · `created_at`

### projects
`id` ULID pk · `user_id` fk · `name` string · `slug` string (per-user unique) · `description` text nullable · `category` enum(`website`,`landing`,`portfolio`,`shop`,`dashboard`,`blog`,`other`) default `website` · `status` enum(`draft`,`published`,`archived`) default `draft` · `tech_stack` json (e.g. `{"framework":"teka-static","css":"custom"}`) · `manifest` longtext json (see ARCHITECTURE §4) · `preview_token` string unique nullable · `last_opened_at` nullable · timestamps · softDeletes. Indexes: `(user_id, status)`, `slug` unique per user.

### project_versions
`id` pk · `project_id` fk · `version` int (increment per project) · `manifest` longtext json · `message` string nullable · `created_by` fk users · `created_at`. Unique `(project_id, version)`.

### generation_runs
`id` ULID pk · `user_id` fk · `project_id` fk nullable · `mode` enum(`prompt_to_website`,`prompt_to_component`,`prompt_to_section`,`prompt_to_layout`,`ai_redesign`,`ai_refactor`,`ai_bug_fix`,`content_generation`) · `prompt` text · `style_direction` string nullable (Design Universe key) · `language` enum(`en`,`fa`) · `status` enum(`queued`,`running`,`succeeded`,`failed`,`canceled`) default `queued` · `driver` string nullable (which AI driver actually served) · `stages` json (array of `{key,status,ms}`) · `result_manifest` longtext json nullable · `result_pages` json nullable (page list) · `tokens_in`/`tokens_out` int default 0 (LLM drivers only; local engine = 0) · `credits_spent` int default 0 · `error` text nullable · `preview_token` nullable string unique · `started_at`/`finished_at` nullable · timestamps

### generation_events
`id` pk · `run_id` fk · `stage` string (`intent`,`requirements`,`page_plan`,`design_system`,`components`,`codegen`,`dependency_validation`,`compile`,`error_detection`,`refinement`) · `message` string · `level` enum(`info`,`warning`,`error`) default `info` · `payload` json nullable · `created_at`. Composite index `(run_id, id)` for ordered streaming.

### notifications
`id` ULID pk · `user_id` fk · `type` string · `title` string · `body` text · `data` json nullable · `read_at` nullable · `created_at`

### activity_logs
`id` pk · `user_id` nullable fk · `action` string (`project.created`,`project.deleted`,`generation.accepted`,…) · `subject_type`/`subject_id` nullable polymorphic · `meta` json nullable · `ip` string(45) nullable · `user_agent` string nullable · `created_at`. Append-only; no updates, no deletes (audit trail).

## Integrity & lifecycle rules

1. **Credits are never computed client-side.** Charge happens in a DB transaction: lock wallet → verify balance ≥ cost → insert ledger row → decrement balance → mark run `running`. On hard failure, refund row + status `failed` with actionable `error`.
2. **Plan quotas** (`max_projects`, monthly credits) are read from the user's active plan server-side on every relevant request; exceeding returns `402` (credits) or `422` with quota field (projects).
3. **Monthly allowance reset** is applied lazily on wallet read (no cron dependency): if `allowance_reset_at < today`, grant `monthly_allowance` and reset date.
4. **Version history**: saving from the editor creates `project_versions` rows; restore copies the old manifest into the live project (and records a new version, so history is never destructive).
5. **Soft-deleted projects** remain recoverable for 30 days (admin tooling scheduled).

## Seeder (DatabaseSeeder)

- Plans: `free` (200 credits, 3 projects), `pro` (2,000 credits, 50 projects), `business` (6,000 credits, 250 projects) — all `pricing_status: pending_integration`, `price_monthly: null`.
- Demo user `demo@teka.universe` with wallet bonus, three sample projects with full manifests.

## Migration discipline

One concern per migration, reversible `down()`, foreign keys with `cascadeOnDelete()` on owned rows, ULID keys for user-facing resources (unguessable in URLs), integer keys for internal ledgers.
