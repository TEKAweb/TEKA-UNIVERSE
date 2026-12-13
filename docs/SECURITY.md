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
- **Star-gate trust model (v1.5)** — username-based verification cannot prove the star belongs to *this* account: a user may pass another person's handle if that handle starred after signup. The risk is bounded (worst case: a free-tier unlock, 350 credits) and mitigated by rate limiting + one-time grants. **The durable fix is now implemented**: "Sign in with GitHub" (v1.5) links the real identity and verifies the star through the user's own authenticated `GET /user/starred/{owner}/{repo}` call — no handle spoofing is possible on that path. The OAuth client secret (`GITHUB_CLIENT_SECRET`) is server-side env only. The one-time exchange code handed to the SPA is hashed at rest, single-use, 90-second TTL; the OAuth `state` is single-use with a 10-minute TTL. `TEKA_OAUTH_IDENTITY` / `TEKA_OAUTH_VERDICT_FILE` are test-only seams and must never be set in production.
- **GitHub token protection (security hotfix)** — the GitHub access token is **AES-256-GCM encrypted at rest** (`server/src/secretbox.js`, key `TEKA_TOKEN_KEY`: server-side env, 64 hex chars or a ≥ 16-char passphrase, scrypt-derived; never committed, never logged, never mirrored). Without the key the deployment is **fail-closed**: new tokens are not persisted at all (the identity link still works; token-based star verification degrades honestly to the username scan) and `GET /auth/github/status` reports `token_encryption: "disabled"`. Legacy plaintext records from pre-encryption installs are never destroyed: they are upgraded in place on first read (and at every boot via the idempotent sweep) once a key exists, and `server/scripts/migrate-github-tokens.mjs` bulk-encrypts / rotates keys (`TEKA_TOKEN_KEY_OLD`) data-preservingly. The token never reaches any user/admin response (`userShape` excludes it, admin user queries select explicit columns, the external database mirror's column allowlist omits it), and unlinking revokes the upstream grant via `DELETE /applications/{client_id}/token` (best-effort, outcome reported as `token_revoked`).
- **Account-link ownership (security hotfix)** — a `link` OAuth dance is bound server-side to the account that started it (`github_oauth_states.user_id`, validated again at callback time). It can only attach the GitHub identity to that account: identities owned by another TEKA account are rejected (`identity_conflict`), a verified email belonging to another account is rejected (`email_conflict`) instead of silently switching accounts, and no session is ever issued for a different account during linking. The invariant "one GitHub identity ↔ one TEKA account" is additionally enforced by a partial UNIQUE index on `users.github_id` (migration 019), so a race between instances cannot produce a double link. Account resolution trusts **only GitHub's verified email records** (`GET /user/emails`, scope `user:email`): the public profile email is untrusted, private emails are accepted when verified, and a missing verified email is an honest `email_unavailable` failure — never a guess.
- **One-time OAuth artifacts (security hotfix)** — `consumeOAuthState` and `consumeExchangeCode` are single atomic statements (`DELETE … RETURNING` / `UPDATE … RETURNING` guarded by `used_at IS NULL`); replayed or concurrent callbacks cannot double-consume a state or issue two sessions from one exchange code (verified by concurrency tests).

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
