# TEKA UNIVERSE — Admin Panel & External Database (v1.4)

The admin area gives the platform owner one honest control room: real logins, real usage statistics, real account data, and the real credit ledger ("purchases"). Every number is a live SQL aggregate over the database — the panel never invents or simulates data. Where a capability genuinely does not exist (card payments), the panel says so instead of relabeling something else.

## Access model

- There is **no separate admin login**. Same credentials, same token store, one more authorization check (`is_admin`).
- Every `/admin/*` route requires a valid bearer token **and** `users.is_admin = 1`; non-admins get a plain `403 admin_required` with no hint of what exists behind the gate (`server/src/admin.js`).
- Admin bootstrap is env-based and opt-in per deployment: set `TEKA_ADMIN_EMAILS="you@example.com,second@example.com"`. Those emails are promoted idempotently on register/login, and the promotion is written to the activity log (`server/src/auth.js`).
- The admin surface has its own durable rate-limit bucket (`admin`: 120 requests/min, `server/src/ratelimit.js`).

## Admin API (all under `/api/v1/admin`, Bearer token required)

| Endpoint | Purpose |
| --- | --- |
| `GET /admin/overview` | Headline aggregates: users (total/today/7d), admins, star-gate pending, projects, generations (total/24h/active), credits outstanding + spent, logins today/7d, failed logins 24h, publishes, marketplace installs, external-DB status. |
| `GET /admin/stats?days=7\|14\|30` | Daily UTC time series: signups, logins, failed logins, generations, credits granted. |
| `GET /admin/users?page=&search=` | Searchable, paginated directory (25/page) with plan, balance, project count, star-gate state, last login. Password hashes never leave the server. |
| `GET /admin/users/:id` | Full account detail: user, wallet, subscription, 20 recent projects, 20 recent generations, 15 login events, 15 activity entries. |
| `POST /admin/users/:id/credits` | Grant 1–100,000 credits with a 3–120 char reason. Writes a real `admin_grant` ledger row, notifies the user, audits the admin. |
| `GET /admin/logins?event=&limit=` | Login audit trail: `register`, `login`, `login_failed`, `logout` with IP and truncated user agent. Failed attempts against unknown emails are stored with a null user id. |
| `GET /admin/purchases?page=&kind=` | Credit ledger classified into `grant` / `spend` / `refund` with totals. Answers `payments_status: "pending_integration"` honestly — card payments are not integrated yet. |
| `GET /admin/external-db` | Mirror status: provider, base host, per-table watermarks, last sync result, consecutive failures. |
| `POST /admin/external-db/sync` | One incremental sync pass now (same pass the scheduler runs). |
| `POST /admin/external-db/test` | Honest reachability probe: root endpoint + every mirrored table (1-row select each). |

## Admin UI

Route **`/admin`** (`frontend/src/features/admin/AdminPage.tsx`), linked in the sidebar only for accounts with `is_admin` (client guard `RequireAdmin` mirrors the server gate so non-admins never see the entry). Tabs:

1. **Overview** — grouped stat tiles (People / Product / Credits / Access) with an external-DB status badge.
2. **Analytics** — daily bar chart, 7/14/30-day window, five metrics, peak-day readout. Pure CSS/DOM bars (no chart dependency), zero-series renders as an honest empty state.
3. **Users** — search, pagination, account detail modal (wallet, subscription, projects, generations, login history) and the audited credit-grant form with client + server validation.
4. **Logins** — filterable auth audit trail.
5. **Purchases** — totals + classified ledger, with the honest "payments pending integration" note.
6. **External DB** — mirror status, watermarks, manual **Test connection** / **Sync now** with real per-table results.

## External database mirror

`server/src/externaldb.js` mirrors the local database into **any PostgREST-compatible REST endpoint** — Supabase (`https://<project>.supabase.co/rest/v1`), self-hosted PostgREST, Hasura PostgreSQL REST. The local SQLite database stays the single source of truth; the mirror is for analytics/backup.

### Configuration (server env only — never sent to browsers)

| Variable | Meaning | Default |
| --- | --- | --- |
| `EXTERNAL_DB_URL` | REST base URL | unset (mirror disabled) |
| `EXTERNAL_DB_API_KEY` | service-role key (also sent as `apikey`) | unset |
| `EXTERNAL_DB_TABLES` | comma-separated allowlist | all mirrors |
| `EXTERNAL_DB_SYNC_SECONDS` | sync interval | 60 (minimum 30) |

The scheduler starts on boot only when URL + key are set (`server/src/app.js`).

### Design rules

- **Upsert only.** Deletes are never propagated; rows merge on the primary key (`Prefer: resolution=merge-duplicates`).
- **Incremental.** Per-table ISO-timestamp watermarks persisted in `external_db_watermarks`, so restarts resume where they left off. `generation_runs` additionally re-syncs every non-terminal run each cycle so status transitions are never missed.
- **Secrets never leave.** Password hashes are column-filtered out of the user payload; tokens are not mirrored at all.
- **Honest outcomes.** A failed table sync is reported as a failure (per-table `ok: false` + error), never as success. Bounded: max 100-row batches × 50 per table per cycle.

### Mirrored tables and required external schema

Each table below must exist in the external Postgres/PostgREST database with a matching primary key. Mirror columns (create the others as nullable or omit them — PostgREST upserts only send these):

| Table | PK | Columns |
| --- | --- | --- |
| `users` | `id` | id, name, email, locale, theme, avatar_color, is_admin, created_at, updated_at, github_username, github_star_verified_at |
| `wallets` | `user_id` | user_id, balance, monthly_allowance, allowance_reset_at, updated_at |
| `subscriptions` | `user_id` | user_id, status, plan_code, current_period_start, current_period_end, updated_at |
| `projects` | `id` | id, user_id, name, slug, description, category, status, tech_stack, theme_direction, manifest, created_at, updated_at, deleted_at, published_version, published_at |
| `generation_runs` | `id` | id, user_id, mode, status, language, driver, tokens_in, tokens_out, credits_spent, error, created_at, started_at, finished_at |
| `credit_transactions` | `id` | id, user_id, amount, balance_after, reason, meta, created_at |
| `login_events` | `id` | id, user_id, email, event, ip, user_agent, created_at |

Minimal Supabase SQL for one table (repeat per table, matching the column lists above):

```sql
create table if not exists public.users (
  id text primary key,
  name text, email text, locale text, theme text, avatar_color text,
  is_admin boolean, created_at text, updated_at text,
  github_username text, github_star_verified_at text
);
alter table public.users enable row level security;
-- service-role writes bypass RLS; no public policies = no public reads.
```

Keep RLS enabled with no public policies — only the service key should read/write the mirror. Verify with the panel's **Test connection** button before trusting the numbers elsewhere.

## What is intentionally not here yet

- **Payments** — the subscribe endpoint answers `501 payments_pending_integration`; "Purchases" therefore surfaces the credit ledger, labeled for what it is.
- **User editing (name/email/reset)**, quota editing per plan, driver health dashboards — roadmap "Admin console" follow-ups (`docs/ROADMAP.md`).

## Tests

`server/test/admin.test.mjs` exercises the gate (401/403), overview aggregates, directory search + pagination, credit grants (validation + real ledger + notification), login audit trail, purchases classification, and the external-db endpoints through the real routes. `frontend/src/test/admin.test.ts` covers the chart/label helpers. CI runs both on Node 24.
