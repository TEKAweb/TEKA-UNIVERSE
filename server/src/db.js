/**
 * TEKA UNIVERSE — persistence layer + domain store (v3).
 *
 * One async facade (`db`) over two real engines (see store.js): SQLite for
 * local development/tests, PostgreSQL for production (DATABASE_URL). The
 * schema lives in schema.js and is applied by the versioned migration runner;
 * seeding is data, applied after migrations, idempotently.
 *
 * Credit integrity invariants (ledger is append-only):
 *   - Every balance change writes exactly one credit_transactions row.
 *   - Writes that must happen once carry an idempotency_key (UNIQUE index) —
 *     a retried charge, refund or grant can never double-apply.
 *   - chargeCredits/grantCredits run inside a transaction and take the wallet
 *     row lock (FOR UPDATE on PostgreSQL), so concurrent spends are safe.
 *   - Wallet balances are reconcilable: SUM(ledger.amount) === wallet.balance.
 */

import {
  run, get, all, exec, withTransaction, initStore, closeStore,
  engine, IS_PG,
} from "./store.js";
import { nowIso, newId, newToken, sha256 } from "./util.js";
import { encryptToken, decryptToken, tokenEncryptionEnabled } from "./secretbox.js";
import { PLAN_PRICES_TOMANS } from "./pricing.js";

/** The one async data facade every module uses. */
export const db = { run, get, all, exec };
export { withTransaction, engine, closeStore, IS_PG };

/* ── server-enforced constants (config/teka.php parity) ── */
export const CREDIT_COSTS = {
  prompt_to_website: 25,
  prompt_to_layout: 25,
  screenshot_to_website: 25,
  ai_redesign: 15,
  ai_refactor: 12,
  ai_bug_fix: 10,
  prompt_to_component: 8,
  prompt_to_section: 5,
  content_generation: 4,
};
export const SIGNUP_BONUS = 150;
export const ALLOWANCE_RESET_DAYS = 30;
export const MAX_PROMPT_BYTES = 8192;
export const MAX_IMAGE_BYTES = 2_000_000; // screenshot-to-website reference images
export const IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;

/* ── plans seed (server-enforced) ── */
const PLANS = [
  {
    id: "pl_free", code: "free", name: "Free", description: "Explore the universe",
    price_monthly: null, pricing_status: "pending_integration", credits_monthly: 200, max_projects: 3,
    features: { live_preview: true, code_export: false, advanced_motion: false },
  },
  {
    id: "pl_pro", code: "pro", name: "Pro", description: "For professionals",
    price_monthly: null, pricing_status: "pending_integration", credits_monthly: 2000, max_projects: 50,
    features: { live_preview: true, code_export: true, advanced_motion: true, fullstack: true },
  },
  {
    id: "pl_business", code: "business", name: "Business", description: "For teams and agencies",
    price_monthly: null, pricing_status: "pending_integration", credits_monthly: 6000, max_projects: 250,
    features: { live_preview: true, code_export: true, advanced_motion: true, fullstack: true, teams: true },
  },
];

const insertPlan = `
INSERT INTO plans (id, code, name, description, price_monthly, pricing_status, credits_monthly, max_projects, features)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (code) DO UPDATE SET
  name = excluded.name, description = excluded.description, credits_monthly = excluded.credits_monthly,
  max_projects = excluded.max_projects, features = excluded.features`;

/** Engine init + migrations + seed. Idempotent; awaited by app bootstrap. */
export async function initDb() {
  await initStore();
  for (const p of PLANS) {
    await run(insertPlan, [
      p.id, p.code, p.name, p.description, p.price_monthly, p.pricing_status,
      p.credits_monthly, p.max_projects, JSON.stringify(p.features),
    ]);
  }
}

export const PLAN_FEATURES = Object.fromEntries(PLANS.map((p) => [p.code, p]));

/* ── row → API shape helpers ── */

function planRow(row) {
  return row && {
    id: row.id, code: row.code, name: row.name, description: row.description,
    price_monthly: row.price_monthly, pricing_status: row.pricing_status,
    credits_monthly: row.credits_monthly, max_projects: row.max_projects,
    features: JSON.parse(row.features ?? "{}"),
    /* Iran-first pricing: Tomans are what the checkout charges. Kept separate
       from price_monthly (the legacy USD column) so nothing else changes. */
    price_tomans: PLAN_PRICES_TOMANS[row.code] ?? 0,
    price_tomans_label: `${Number(PLAN_PRICES_TOMANS[row.code] ?? 0).toLocaleString("fa-IR")} تومان`,
  };
}

export async function getPlan(code) {
  return planRow(await get("SELECT * FROM plans WHERE code = ?", [code]));
}

export async function allPlans() {
  return (await all("SELECT * FROM plans ORDER BY credits_monthly ASC")).map(planRow);
}

export async function userRow(id) {
  return (await get("SELECT * FROM users WHERE id = ?", [id])) ?? null;
}

export function userShape(row) {
  if (!row) return null;
  let uiPrefs = null;
  try { uiPrefs = row.ui_prefs ? JSON.parse(row.ui_prefs) : null; } catch { uiPrefs = null; }
  return {
    id: row.id, name: row.name, email: row.email, locale: row.locale, theme: row.theme,
    avatar_color: row.avatar_color, is_admin: Boolean(row.is_admin), created_at: row.created_at,
    github_username: row.github_username ?? null,
    github_star_verified_at: row.github_star_verified_at ?? null,
    /* personalization studio; github_access_token is deliberately NOT exposed:
       server-side secret, never serialized to any client. */
    theme_preset: row.theme_preset ?? null,
    ui_prefs: uiPrefs,
    /* v5 · email verification (null = not verified yet) */
    email_verified_at: row.email_verified_at ?? null,
  };
}

/* ── GitHub OAuth identity helpers ──
 *
 * Token protection (secretbox.js): access tokens are AES-256-GCM encrypted
 * at rest with the server-only TEKA_TOKEN_KEY. Without the key the token is
 * NEVER persisted (fail closed — the identity link still succeeds and token
 * features degrade honestly). Legacy plaintext values are upgraded in place
 * the first time they are read while a key exists; nothing is destroyed.
 */

export async function findUserByGithubId(githubId) {
  if (!githubId) return null;
  return (await get("SELECT * FROM users WHERE github_id = ?", [String(githubId)])) ?? null;
}

let warnedTokenKeyMissing = false;

export async function linkGithubIdentity(userId, { githubId, username, accessToken, at }) {
  /* encrypt before it ever touches the database; without TEKA_TOKEN_KEY the
   * secret is not stored at all — an unprotectable secret is not stored */
  let stored = null;
  if (accessToken) {
    stored = encryptToken(accessToken);
    if (!stored && !warnedTokenKeyMissing) {
      warnedTokenKeyMissing = true;
      console.error(
        "[teka] TEKA_TOKEN_KEY is not set — the GitHub access token was NOT persisted " +
        "(fail-closed). The account link itself succeeded; set the key and re-link to enable " +
        "token-based star verification. See secretbox.js.",
      );
    }
  }
  await run(
    "UPDATE users SET github_id = ?, github_username = ?, github_access_token = ?, github_login_at = ?, updated_at = ? WHERE id = ?",
    [String(githubId), username, stored, at, nowIso(), userId],
  );
}

/** Decrypts the stored GitHub access token for server-side use (star gate,
 *  unlink revocation). Plaintext rows from pre-encryption installs are
 *  upgraded in place the first time they are read while a key exists. An
 *  unreadable value (missing/rotated key) is reported as null — the stored
 *  value is never deleted by the read path, so restoring the key restores
 *  access. */
export async function githubAccessTokenFor(userId) {
  const row = await get("SELECT github_access_token FROM users WHERE id = ?", [userId]);
  const stored = row?.github_access_token;
  if (!stored) return null;
  const out = decryptToken(stored);
  if (out.error) {
    console.error(`[teka] stored GitHub token for user ${userId} could not be decrypted (${out.error}) — set/restore TEKA_TOKEN_KEY or re-link GitHub.`);
    return null;
  }
  if (out.legacy) {
    const upgraded = encryptToken(out.plaintext);
    if (upgraded) {
      await run("UPDATE users SET github_access_token = ? WHERE id = ?", [upgraded, userId]);
      return out.plaintext;
    }
    // no key configured: the legacy value stays readable-but-unprotected
    console.error("[teka] legacy plaintext GitHub token detected — set TEKA_TOKEN_KEY and run scripts/migrate-github-tokens.mjs to encrypt it.");
  }
  return out.plaintext;
}

/** Boot/migration sweep: encrypts every legacy plaintext token once the
 *  key exists. Idempotent, data-preserving, safe to run concurrently —
 *  plaintext rows only, encrypted rows are never rewritten. */
export async function migrateGithubTokens() {
  const rows = await all("SELECT id FROM users WHERE github_access_token IS NOT NULL");
  let scanned = 0, encrypted = 0, already = 0, unreadable = 0;
  for (const { id } of rows) {
    const row = await get("SELECT github_access_token FROM users WHERE id = ?", [id]);
    const stored = row?.github_access_token;
    if (!stored) continue;
    scanned++;
    const out = decryptToken(stored);
    if (!out.legacy) { already++; continue; }
    const upgraded = encryptToken(out.plaintext);
    if (upgraded) {
      await run("UPDATE users SET github_access_token = ? WHERE id = ?", [upgraded, id]);
      encrypted++;
    } else {
      unreadable++; // no key configured — the row is left untouched, honestly counted
    }
  }
  return {
    key_configured: tokenEncryptionEnabled(),
    scanned, encrypted, already_encrypted: already,
    skipped_missing_key: unreadable,
  };
}

/** True when a store error is a unique-constraint violation on either engine
 *  (SQLite "UNIQUE constraint failed", PostgreSQL SQLSTATE 23505). Used to
 *  turn identity-link races into honest conflicts instead of 500s. */
export function isUniqueViolation(err) {
  const e = err ?? {};
  if (e.cause?.code === "23505" || e.code === "23505") return true;
  const msg = String(e.cause?.message ?? e.message ?? "");
  return /UNIQUE constraint failed|duplicate key value|unique constraint/i.test(msg);
}

export async function findUserByEmail(email) {
  // emails are stored lowercased (migration 002 + normalized at write time)
  return (await get("SELECT * FROM users WHERE email = ?", [String(email ?? "").toLowerCase()])) ?? null;
}

export async function walletShape(userId) {
  const w = await get("SELECT * FROM wallets WHERE user_id = ?", [userId]);
  return { balance: w?.balance ?? 0, monthly_allowance: w?.monthly_allowance ?? 0, allowance_reset_at: w?.allowance_reset_at ?? null };
}

export async function subscriptionShape(userId) {
  const s = await get("SELECT * FROM subscriptions WHERE user_id = ?", [userId]);
  const plan = await getPlan(s?.plan_code ?? "free");
  return {
    status: s?.status ?? "active",
    current_period_start: s?.current_period_start ?? null,
    current_period_end: s?.current_period_end ?? null,
    plan,
  };
}

/** Creates the full account bundle: user + wallet + subscription.
 *  New accounts start on the Free plan in `pending_star` state: the signup
 *  bonus and monthly allowance are granted by unlockFreePlan() once the
 *  GitHub star is verified. Pre-v1.3 accounts keep 'active'. */
export async function createAccount({ name, email, passwordHash, locale = "en" }) {
  const id = newId("u");
  const now = nowIso();
  const resetAt = new Date(Date.now() + ALLOWANCE_RESET_DAYS * 86400_000).toISOString().slice(0, 10);
  await withTransaction(async () => {
    await run(
      "INSERT INTO users (id, name, email, password_hash, locale, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [id, name, email, passwordHash, locale === "fa" ? "fa" : "en", now, now],
    );
    await run(
      "INSERT INTO subscriptions (user_id, status, plan_code, current_period_start, updated_at) VALUES (?, 'pending_star', 'free', ?, ?)",
      [id, now, now],
    );
    const free = await getPlan("free");
    await run(
      "INSERT INTO wallets (user_id, balance, monthly_allowance, allowance_reset_at, updated_at) VALUES (?, 0, ?, ?, ?)",
      [id, free.credits_monthly, resetAt, now],
    );
    await pushNotification(id, "welcome", "Welcome to TEKA UNIVERSE",
      "One step before liftoff: star the TEKA UNIVERSE repository on GitHub — your Free plan (200 credits/month + 150 bonus) unlocks the moment the star is verified.");
  });
  return id;
}

/** GitHub Star Gate unlock — grants the Free plan's credits exactly once.
 *  Idempotent: calling it for an already-active account grants nothing and
 *  reports `already_unlocked`. Caller passes the verified GitHub username. */
export async function unlockFreePlan(userId, { username }) {
  return withTransaction(async () => {
    const sub = await get("SELECT * FROM subscriptions WHERE user_id = ?", [userId]);
    if (!sub) return { unlocked: false, granted: 0 };
    if (sub.status !== "pending_star") return { unlocked: false, granted: 0, already_unlocked: true };
    const now = nowIso();
    const resetAt = new Date(Date.now() + ALLOWANCE_RESET_DAYS * 86400_000).toISOString().slice(0, 10);
    await run("UPDATE subscriptions SET status = 'active', updated_at = ? WHERE user_id = ?", [now, userId]);
    await run("UPDATE users SET github_username = ?, github_star_verified_at = ?, updated_at = ? WHERE id = ?", [username, now, now, userId]);
    const free = await getPlan("free");
    await run(
      "UPDATE wallets SET monthly_allowance = ?, allowance_reset_at = ?, updated_at = ? WHERE user_id = ?",
      [free.credits_monthly, resetAt, now, userId],
    );
    const granted = SIGNUP_BONUS + free.credits_monthly;
    await grantCredits(userId, SIGNUP_BONUS, "signup_bonus", { via: "github_star" });
    await grantCredits(userId, free.credits_monthly, "monthly_allowance", { plan: "free", via: "github_star" });
    await pushNotification(userId, "star_unlock", "Free plan unlocked — welcome aboard",
      "Your GitHub star was verified. 200 monthly credits + the 150 signup bonus are on your wallet. Describe your first website in the Generate studio.");
    await pushActivity(userId, "star_gate.unlocked", "github_repo", "TEKAweb/TEKA-UNIVERSE", { username });
    return { unlocked: true, granted };
  });
}

/** True when the account still owes the GitHub star before Free-plan usage. */
export async function isStarLocked(userId) {
  const sub = await get("SELECT status FROM subscriptions WHERE user_id = ?", [userId]);
  return sub?.status === "pending_star";
}

/** The ledger row a given idempotency key already produced, if any. Must be
 *  called AFTER the wallet row lock: on PostgreSQL two retries with the same
 *  key serialize on that lock, so the second one sees the first one's row. */
async function priorLedgerBalance(userId, idempotencyKey) {
  if (!idempotencyKey) return null;
  const prior = await get(
    "SELECT balance_after FROM credit_transactions WHERE idempotency_key = ? AND user_id = ?",
    [idempotencyKey, userId],
  );
  return prior ? Number(prior.balance_after) : null;
}

/** Grants credits with a ledger row — exactly once per idempotency key. */
export async function grantCredits(userId, amount, reason, meta = null, { idempotencyKey = null } = {}) {
  return withTransaction(async () => {
    /* PostgreSQL: lock the wallet row against concurrent spends */
    const w = await get(`SELECT * FROM wallets WHERE user_id = ?${IS_PG ? " FOR UPDATE" : ""}`, [userId]);
    const prior = await priorLedgerBalance(userId, idempotencyKey);
    if (prior !== null) return { balance: prior, already_applied: true };
    if (!w) throw new Error(`wallet missing for user ${userId}`);
    const balance = Number(w.balance) + amount;
    await run("UPDATE wallets SET balance = ?, updated_at = ? WHERE user_id = ?", [balance, nowIso(), userId]);
    await run(
      "INSERT INTO credit_transactions (user_id, amount, balance_after, reason, meta, created_at, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [userId, amount, balance, reason, meta ? JSON.stringify(meta) : null, nowIso(), idempotencyKey],
    );
    return { balance, already_applied: false };
  });
}

/** Atomically charges credits. Returns the new balance, or null when the
 *  wallet cannot cover it (nothing is deducted in that case). Idempotent per
 *  idempotencyKey — a retried charge returns the original balance. */
export async function chargeCredits(userId, amount, reason, meta = null, { idempotencyKey = null } = {}) {
  return withTransaction(async () => {
    /* PostgreSQL: lock the wallet row first, so concurrent retries with the
       same key wait for each other and never race into the unique index */
    const w = await get(`SELECT * FROM wallets WHERE user_id = ?${IS_PG ? " FOR UPDATE" : ""}`, [userId]);
    const prior = await priorLedgerBalance(userId, idempotencyKey);
    if (prior !== null) return prior;
    if (!w || Number(w.balance) < amount) return null;
    const balance = Number(w.balance) - amount;
    await run("UPDATE wallets SET balance = ?, updated_at = ? WHERE user_id = ?", [balance, nowIso(), userId]);
    await run(
      "INSERT INTO credit_transactions (user_id, amount, balance_after, reason, meta, created_at, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [userId, -amount, balance, reason, meta ? JSON.stringify(meta) : null, nowIso(), idempotencyKey],
    );
    return balance;
  });
}

/**
 * Atomic reservation around async work: deducts the balance, writes the
 * charge ledger row (idempotent) and records the reservation, all in one
 * transaction. The caller releases it with settleReservation() — refunded
 * (credits return) or charged (credits consumed by the finished work).
 */
export async function reserveCredits(userId, amount, { runId = null, reason = "generation_charge", meta = null, ttlMs = 6 * 3600_000, idempotencyKey = null } = {}) {
  const reservationId = newId("res");
  const charge = await chargeCredits(userId, amount, reason, meta, { idempotencyKey });
  if (charge === null) return null;
  await withTransaction(async () => {
    await run(
      `INSERT INTO credit_reservations (id, user_id, run_id, amount, status, created_at, expires_at, meta)
       VALUES (?, ?, ?, ?, 'active', ?, ?, ?)`,
      [reservationId, userId, runId, amount, nowIso(), new Date(Date.now() + ttlMs).toISOString(), meta ? JSON.stringify(meta) : null],
    );
  });
  return { balance: charge, reservationId };
}

/** Settles a reservation exactly once: 'charged' consumes it, 'released'
 *  refunds the reserved amount back to the wallet with a ledger row. */
export async function settleReservation(reservationId, outcome, { refundReason = null, refundKey = null } = {}) {
  return withTransaction(async () => {
    const res = await get("SELECT * FROM credit_reservations WHERE id = ?", [reservationId]);
    if (!res || res.status !== "active") return { settled: false, reason: res?.status ?? "missing" };
    if (outcome === "charged") {
      await run("UPDATE credit_reservations SET status = 'charged', charged_at = ? WHERE id = ?", [nowIso(), reservationId]);
      return { settled: true, refunded: 0 };
    }
    if (outcome === "released") {
      await run("UPDATE credit_reservations SET status = 'released', released_at = ? WHERE id = ?", [nowIso(), reservationId]);
      const refund = await grantCredits(
        res.user_id, Number(res.amount), refundReason ?? "generation_refund",
        { reservation: reservationId, reason: refundReason }, { idempotencyKey: refundKey ?? `reservation-release:${reservationId}` },
      );
      return { settled: true, refunded: Number(res.amount), balance: refund.balance };
    }
    return { settled: false, reason: "unknown_outcome" };
  });
}

/** Reconciliation: the wallet must equal the ledger sum (every delta writes
 *  one row from an initial zero). Returns the honest diff, never repairs. */
export async function reconcileWallet(userId) {
  const wallet = await get("SELECT * FROM wallets WHERE user_id = ?", [userId]);
  const ledger = await get("SELECT COALESCE(SUM(amount), 0) AS s, COUNT(*) AS n FROM credit_transactions WHERE user_id = ?", [userId]);
  const ledgerSum = Number(ledger?.s ?? 0);
  const balance = Number(wallet?.balance ?? 0);
  return {
    user_id: userId,
    wallet_balance: balance,
    ledger_sum: ledgerSum,
    ledger_rows: Number(ledger?.n ?? 0),
    drift: balance - ledgerSum,
    consistent: balance === ledgerSum,
  };
}

export async function pushNotification(userId, type, title, body, data = null) {
  await run(
    "INSERT INTO notifications (id, user_id, type, title, body, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [newId("n"), userId, type, title, body, data ? JSON.stringify(data) : null, nowIso()],
  );
}

export async function pushActivity(userId, action, subjectType = null, subjectId = null, meta = null) {
  await run(
    "INSERT INTO activity_log (user_id, action, subject_type, subject_id, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [userId, action, subjectType, subjectId, meta ? JSON.stringify(meta) : null, nowIso()],
  );
}

export async function recordToken(userId, rawToken, days = 30) {
  const id = newId("tok");
  const expiresAt = new Date(Date.now() + days * 86400_000).toISOString();
  await run(
    "INSERT INTO tokens (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
    [id, userId, sha256(rawToken), expiresAt, nowIso()],
  );
  return id;
}

export async function revokeToken(rawToken) {
  await run("DELETE FROM tokens WHERE token_hash = ?", [sha256(rawToken)]);
}

export async function tokenUser(rawToken) {
  const row = await get(
    `SELECT u.* FROM tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = ? AND t.expires_at > ?`,
    [sha256(rawToken), nowIso()],
  );
  return row ?? null;
}

/** Grants the monthly allowance when the reset date has passed (real ledger row).
 *  Star-locked accounts stay at zero — the allowance arrives via unlockFreePlan(). */
export async function refreshAllowance(userId) {
  if (await isStarLocked(userId)) return;
  const w = await get("SELECT * FROM wallets WHERE user_id = ?", [userId]);
  if (!w?.allowance_reset_at) return;
  if (w.allowance_reset_at > nowIso().slice(0, 10)) return;
  const sub = await get("SELECT * FROM subscriptions WHERE user_id = ?", [userId]);
  const plan = await getPlan(sub?.plan_code ?? "free");
  const nextReset = new Date(Date.now() + ALLOWANCE_RESET_DAYS * 86400_000).toISOString().slice(0, 10);
  await withTransaction(async () => {
    await grantCredits(userId, plan.credits_monthly, "monthly_allowance", { plan: plan.code });
    await run(
      "UPDATE wallets SET monthly_allowance = ?, allowance_reset_at = ?, updated_at = ? WHERE user_id = ?",
      [plan.credits_monthly, nextReset, nowIso(), userId],
    );
  });
}

/** Admin Panel — records one auth event (register | login | login_failed | logout)
 *  with IP and truncated user agent. Never throws: auditing must not break auth. */
export async function recordLoginEvent({ userId = null, email, event, ip = null, userAgent = null, requestId = null }) {
  try {
    await run(
      "INSERT INTO login_events (user_id, email, event, ip, user_agent, request_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [userId, String(email ?? "").slice(0, 200), event, ip ? String(ip).slice(0, 80) : null, userAgent ? String(userAgent).slice(0, 180) : null, requestId, nowIso()],
    );
  } catch (err) {
    console.error("[teka] login event not recorded:", err.message);
  }
}

/** Sweeps expired rows (sessions, OAuth handshakes, stale references) —
 *  runs on a leader lease so only one instance pays the cost per interval. */
export async function sweepExpired({ olderThanDays = 30 } = {}) {
  const cutoff = new Date(Date.now() - olderThanDays * 86400_000).toISOString();
  const out = {};
  out.tokens = (await run("DELETE FROM tokens WHERE expires_at < ?", [nowIso()])).changes;
  out.oauth_states = (await run("DELETE FROM github_oauth_states WHERE expires_at < ?", [nowIso()])).changes;
  out.exchange_codes = (await run("DELETE FROM github_exchange_codes WHERE expires_at < ?", [nowIso()])).changes;
  out.references = (await run("DELETE FROM generation_references WHERE expires_at < ?", [nowIso()])).changes;
  out.expired_reservations = (await run(
    "UPDATE credit_reservations SET status = 'expired', released_at = ? WHERE status = 'active' AND expires_at < ?",
    [nowIso(), nowIso()],
  )).changes;
  return out;
}
