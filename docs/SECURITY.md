# Security Strategy

## 1. Authentication & session
- Laravel 12 + Sanctum **personal access tokens** (SPA Bearer flow). Tokens are revocable per device (`/auth/logout` revokes the current token).
- Passwords: bcrypt (cost 12), `Hash::check` on login, standard confirmation field on register.
- Login/register throttled to 10/min/IP (`throttle:auth`); generic error messages avoid user enumeration.

## 2. Authorization
- Every project/run-scoped endpoint passes through a Policy (`ProjectPolicy`, `GenerationRunPolicy`): ownership is enforced server-side, cross-user access returns 404/403 — covered by feature tests.
- `is_admin` gate reserved for admin console (Phase 8+); no admin route exists before that gate does.

## 3. Input validation & output safety
- All writes via FormRequests (typed validation, whitelist fields).
- Generated output is allowlisted: registered block types, token registry colors/fonts, no external URLs, no inline event handlers beyond the known bridge script. The gateway re-validates structure before marking a run `succeeded`.
- Preview serving: static HTML from storage with `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'unsafe-inline'`, `X-Content-Type-Options: nosniff`, `Content-Disposition` sane defaults, signed expiring token. PHP never executes anything under `storage/app/previews`.

## 4. Isolation of generated code
- v1: generated sites are **static HTML/CSS** — no server execution, no DB, no filesystem access. This is a real isolation boundary, honestly scoped.
- Phase 4+ (roadmap): disposable per-run containers, network-disabled, CPU/memory/time-limited — tracked in `docs/ROADMAP.md`, not claimed as shipped.

## 5. Secrets & configuration
- Provider keys live only in backend env (`AI_OPENAI_KEY`, `AI_ANTHROPIC_KEY`) and are never returned by any endpoint.
- `.env` is git-ignored; `.env.example` contains placeholders only. The bootstrap CI pipeline uses GitHub Secrets, never literal keys in the repo.
- The repo never contains the GitHub PAT used to push; it lives outside the working tree and should be **revoked after bootstrap** since it transited chat.

## 6. Rate limiting & abuse prevention
- `throttle:api` 60/min; `throttle:auth` 10/min; generation creation 10/min + per-plan monthly generation quota.
- Credits enforced server-side with row-locked wallet transactions; client-reported numbers are never trusted.

## 7. CSRF, CORS, headers
- SPA uses Bearer tokens → cookie CSRF surface removed by design; Sanctum stateful domains remain configurable for future web flows.
- CORS restricted to configured frontend origins only (`config/cors.php`).
- Security headers via middleware: `X-Frame-Options: SAMEORIGIN` (app), `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`.

## 8. Audit & observability
- Append-only `activity_logs` on security-relevant actions (auth, project delete, restore, generation accept) with IP/UA.
- Generation events give per-stage forensics; failed runs retain actionable errors but never log raw prompts in activity logs.
- Structured logging (daily channel), queue job failure alerts scheduled with monitoring phase.

## 9. Quotas & freemium enforcement
- Plan limits (`max_projects`, monthly credits) validated on every relevant request server-side.
- Wallet mutation only through `CreditLedger` (transaction + lock) — no direct balance writes anywhere in the codebase.

## 10. Dependency & supply chain
- Backend deps pinned in `composer.lock` once generated; frontend uses exact versions in `package.json` + lockfile.
- CI runs the test suites on every push; Dependabot config included (`.github/dependabot.yml`) for composer + npm ecosystems.
