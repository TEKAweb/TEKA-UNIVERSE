# Security Strategy

Primary runtime: **Node 24 (`server/`)**. The Laravel `backend/` mirrors the same contract for PHP self-hosters; where the two differ, this document describes the Node runtime first.

## 1. Authentication & session
- Bearer-token SPA flow: sessions are opaque random tokens stored as **SHA-256 hashes** (`tokens.token_hash`, unique index); the raw token never touches the database. `/auth/logout` deletes the current hash — revocation is verified by tests at the source of truth.
- Passwords: bcrypt via `bcryptjs`; generic error messages avoid user enumeration.
- Login/register throttled to 15/min/IP by the shared rate limiter.

## 2. Authorization
- Every project/run-scoped query is **ownership-scoped in SQL** (`WHERE id = ? AND user_id = ? AND deleted_at IS NULL`) — cross-user access returns 404, covered by feature tests. Public surfaces (`/preview/:token`, `/p/:token`) resolve by high-entropy token only, with no user context and no mutation endpoints.
- `is_admin` is reserved for a future admin console; no admin route exists.

## 3. Input validation & output safety
- Every write validates types and sizes server-side: prompt ≤ 8 KB, reference image ≤ 2 MB with a strict data-URL allowlist, instructions ≤ 4 KB, fix-code lists whitelisted and capped.
- Generated output is allowlisted: registered block types, token registry colors/fonts, no external URLs beyond the Google Fonts allowlist, no external `<script src>`. The gateway re-validates structure (`validateManifest`) before marking a run `succeeded` — and re-validates again after AI edits, critic fixes and agent executions.
- The JSON extractor never parses `<think>` reasoning blocks — model text cannot smuggle instructions into the manifest.

## 4. Preview & publish isolation
- Static renders carry **zero `<script>`**, so preview and TEKA Cloud responses enforce `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src data:; script-src 'none'; object-src 'none'; form-action 'none'; connect-src 'none'; frame-ancestors 'self'; base-uri 'none'` plus `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`. There is **no `unsafe-inline` for scripts** — execution of injected JavaScript is blocked outright, not merely restricted.
- v1 generated sites are static HTML/CSS — no server execution, no DB, no filesystem access. Phase 4+ (roadmap): disposable per-run containers, network-disabled, CPU/memory/time-limited — tracked in `docs/ROADMAP.md`, not claimed as shipped.

## 5. Secrets & configuration
- Model access lives behind the server-side z-ai-web-dev-sdk gateway; no provider key is returned by any endpoint. The Figma import accepts a personal access token **per request** and never stores it; a server-side `FIGMA_TOKEN` env is optional and likewise never echoed.
- `.env*` is git-ignored. The repo never contains the GitHub PAT or Vercel token used to ship it; both live outside the working tree and should be rotated after bootstrap since they transited chat.
- `TEKA_LOCAL_ONLY=1` is a documented deployment option that pins all engines to the deterministic local path.
- **GitHub Star Gate** — the optional server-side `GITHUB_TOKEN` env authenticates star-check calls to api.github.com (60/hr → 5000/hr); it is read from `process.env` only, never logged, never sent to clients. `TEKA_STAR_FIXTURE` is a test-only seam and must never be set in production.
- **Star-gate trust model (v1.5)** — username-based verification cannot prove the star belongs to *this* account: a user may pass another person's handle if that handle starred after signup. The risk is bounded (worst case: a free-tier unlock, 350 credits) and mitigated by rate limiting + one-time grants. **The durable fix is now implemented**: "Sign in with GitHub" (v1.5) links the real identity and verifies the star through the user's own authenticated `GET /user/starred/{owner}/{repo}` call — no handle spoofing is possible on that path. The OAuth client secret (`GITHUB_CLIENT_SECRET`) is server-side env only; the GitHub access token is stored server-side in SQLite, never serialized through any API response, and excluded from the external database mirror. The one-time exchange code handed to the SPA is hashed at rest, single-use, 90-second TTL; the OAuth `state` is single-use with a 10-minute TTL. `TEKA_OAUTH_IDENTITY` / `TEKA_OAUTH_VERDICT_FILE` are test-only seams and must never be set in production.

## 6. Rate limiting & proxy trust
- The rate limiter (`server/src/ratelimit.js`) keeps fixed-window counters in **SQLite** (same WAL database) — counters survive restarts and are shared by every instance pointing at the same `TEKA_DATA_DIR`. Limits: general 240/min, auth 15/min, generation 10/min, star-gate 5/min, surfaced via `X-RateLimit-*` / `Retry-After` headers. If the database is unavailable, the limiter degrades to an in-process store — enforcement never stops. Redis remains the documented multi-host upgrade path.
- `trust proxy` is **never** blindly `true`: one hop on Vercel, loopback locally, and fully configurable via `TEKA_TRUST_PROXY` (`false` | `true` | hop count | IP) for other hosts. Behind an untrusted proxy set it to `false` so rate limiting keys on the socket address.

## 7. Durable queue & financial integrity
- Credits are charged server-side inside transactions; client-reported numbers are never trusted. Refunds are exactly-once (ledger guard) and drive from three paths: honest failure, cancel, and boot recovery of runs orphaned by a restart — the ledger is the source of truth.
- Payments and custom domains are explicit `501 …_pending_integration` endpoints instead of fake success states.

## 8. CSRF, CORS, headers
- SPA uses Bearer tokens → cookie CSRF surface removed by design.
- Security headers on every answer: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`; the SPA shell adds `X-Frame-Options: SAMEORIGIN`.

## 9. Audit & observability
- Append-only `activity_log` on security-relevant actions (auth, project create/delete, generation accept, publish, agent execution) — run metadata only, never raw prompts.
- `generation_events` give per-stage forensics; queue recovery logs orphan closures at boot.

## 10. Dependency & supply chain
- Exact versions in `package.json` + lockfiles for frontend, server and root; Laravel deps pinned in `composer.lock`.
- CI runs the **server suite (Node 24)**, the frontend suite and the Laravel suite on every push; Dependabot config covers composer + npm ecosystems.

## 11 · v3 hardening (this branch)

- **Durable rate limits on the primary database.** PostgreSQL increments are a
  single atomic upsert (`RETURNING count`); SQLite runs through the serialized
  store queue. Degradation to per-process memory only on DB failure — enforcement never stops.
- **Session policy.** `TEKA_SESSION_TTL_DAYS` bounds every bearer token
  (default 30); expired tokens are swept by a leader-leased maintenance job
  and never authenticate.
- **Distributed coordination without new dependencies.** `system_leases`
  single-leaders the external-DB mirror, the maintenance sweep and the queue
  reaper across scaled-out instances (expired-lease takeover, no duplicate
  schedulers).
- **Credit ledger integrity.** Charges/refunds/grants carry unique
  `idempotency_key`s (UNIQUE index) — retries, crash recovery and double
  finalization converge to exactly one ledger effect; reservations record
  every credit hold around async work; `GET /api/v1/credits/reconcile` (and
  the admin user detail) prove wallet == SUM(ledger).
- **Queue safety.** Leases + heartbeats: a restarting worker can never fail
  another worker's active run; recovery touches only expired leases; retries
  are bounded and refund exactly once via the same keys.
- **Reference images.** Screenshot references moved from process memory to
  expiring, access-controlled rows (`generation_references`) that survive
  restarts and are consumed only by the owning user's run — never serialized
  to clients.
- **Multi-instance claim safety.** PostgreSQL claims use
  `FOR UPDATE SKIP LOCKED`; request IDs (`x-request-id`) propagate into runs
  and login events.
