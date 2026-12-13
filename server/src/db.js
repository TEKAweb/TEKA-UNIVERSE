/**
 * TEKA UNIVERSE — persistence layer (SQLite via node:sqlite, WAL mode).
 * One real database file; no mock tables. Plans mirror backend/config/teka.php.
 */

import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { nowIso, newId, newToken, sha256 } from "./util.js";

const here = dirname(fileURLToPath(import.meta.url));
/* On serverless (Vercel) only /tmp is writable — the database lives there for
   the lifetime of the instance. Long-running hosts keep it in ./data. */
const dataDir = process.env.TEKA_DATA_DIR
  ?? (process.env.VERCEL === "1" ? "/tmp/teka-data" : join(here, "..", "data"));
mkdirSync(dataDir, { recursive: true });

export const db = new DatabaseSync(join(dataDir, "teka.db"));
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");

/** node:sqlite has no .transaction() helper — manual BEGIN/COMMIT with rollback. */
export function withTransaction(fn) {
  db.exec("BEGIN");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'en',
  theme TEXT NOT NULL DEFAULT 'dark',
  avatar_color TEXT NOT NULL DEFAULT '#8657FF',
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  last_used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  price_monthly REAL,
  pricing_status TEXT NOT NULL DEFAULT 'pending_integration',
  credits_monthly INTEGER NOT NULL,
  max_projects INTEGER NOT NULL,
  features TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS wallets (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance INTEGER NOT NULL DEFAULT 0,
  monthly_allowance INTEGER NOT NULL DEFAULT 0,
  allowance_reset_at TEXT
);
CREATE TABLE IF NOT EXISTS subscriptions (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active',
  plan_code TEXT NOT NULL DEFAULT 'free',
  current_period_start TEXT,
  current_period_end TEXT
);
CREATE TABLE IF NOT EXISTS credit_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reason TEXT NOT NULL,
  meta TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'website',
  status TEXT NOT NULL DEFAULT 'draft',
  tech_stack TEXT NOT NULL DEFAULT '{}',
  theme_direction TEXT,
  manifest TEXT NOT NULL,
  preview_token TEXT UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_opened_at TEXT,
  deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS project_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  message TEXT,
  manifest TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (project_id, version)
);
CREATE TABLE IF NOT EXISTS generation_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  prompt TEXT NOT NULL,
  style_direction TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  status TEXT NOT NULL DEFAULT 'queued',
  driver TEXT,
  stages TEXT NOT NULL DEFAULT '[]',
  result_manifest TEXT,
  result_pages TEXT,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  credits_spent INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  preview_token TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE TABLE IF NOT EXISTS generation_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL REFERENCES generation_runs(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  message TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'info',
  payload TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  data TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  subject_type TEXT,
  subject_id TEXT,
  meta TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id, deleted_at, updated_at);
CREATE INDEX IF NOT EXISTS idx_runs_user ON generation_runs(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_events_run ON generation_events(run_id, id);
CREATE INDEX IF NOT EXISTS idx_tx_user ON credit_transactions(user_id, id);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, created_at);
`);

/* ── lightweight column migrations (node:sqlite has no addColumn-if-missing) ── */
function addColumnIfMissing(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
}
addColumnIfMissing("generation_runs", "started_at", "started_at TEXT");
/* TEKA Cloud — publish bookkeeping */
addColumnIfMissing("projects", "published_version", "published_version INTEGER");
addColumnIfMissing("projects", "published_token", "published_token TEXT");
addColumnIfMissing("projects", "published_at", "published_at TEXT");

db.exec(`
CREATE TABLE IF NOT EXISTS agent_runs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'awaiting_approval',
  findings TEXT NOT NULL DEFAULT '[]',
  plan TEXT NOT NULL DEFAULT '[]',
  steps TEXT NOT NULL DEFAULT '[]',
  executed TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_agent_project ON agent_runs(project_id, created_at);

/* TEKA Cloud — published version history */
CREATE TABLE IF NOT EXISTS publishes (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  token TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_publish_project ON publishes(project_id, created_at);
`);

/* TEKA Cloud — per-publish build diagnostics (spec §8); must run after CREATE TABLE */
addColumnIfMissing("publishes", "diagnostics", "diagnostics TEXT");

/* GitHub Star Gate (v1.3) — the Free plan unlocks once the user stars the
   public repository. Verification state lives on the user row; the ledger
   rows record what the unlock granted. Existing accounts (status 'active')
   are grandfathered — only accounts created after this ship see the gate. */
addColumnIfMissing("users", "github_username", "github_username TEXT");
addColumnIfMissing("users", "github_star_verified_at", "github_star_verified_at TEXT");

/* Admin Panel (v1.4) — incremental-sync cursors: users / wallets /
   subscriptions carry updated_at so the external database mirror can pick up
   changed rows (projects already had it; generation_runs are re-synced while
   non-terminal instead). */
addColumnIfMissing("users", "updated_at", "updated_at TEXT");
addColumnIfMissing("wallets", "updated_at", "updated_at TEXT");
addColumnIfMissing("subscriptions", "updated_at", "updated_at TEXT");
/* backfill the cursors for rows created before the columns existed — NULLs
   would be invisible to the incremental mirror (`NULL >= x` is never true) */
db.prepare("UPDATE users SET updated_at = COALESCE(updated_at, created_at)").run();
db.prepare("UPDATE wallets SET updated_at = COALESCE(updated_at, ?)").run(nowIso());
db.prepare("UPDATE subscriptions SET updated_at = COALESCE(updated_at, ?)").run(nowIso());

/* Admin Panel (v1.4) — login audit trail: every auth event with IP and agent.
   user_id is nullable so failed attempts against unknown emails are recorded. */
db.exec(`
CREATE TABLE IF NOT EXISTS login_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  event TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_time ON login_events(created_at);
CREATE INDEX IF NOT EXISTS idx_login_user ON login_events(user_id, id);

/* External database mirror — per-table watermark (ISO cursor), survives restarts */
CREATE TABLE IF NOT EXISTS external_db_watermarks (
  table_name TEXT PRIMARY KEY,
  watermark TEXT NOT NULL DEFAULT '',
  synced_rows INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);
`);

/* GitHub OAuth (v1.5) — "Sign in with GitHub": durable identity link plus the
   authenticated star check the star-gate docs promised. The upstream access
   token stays server-side (never serialized to clients, never mirrored to the
   external database) and is used solely to verify repository stars. */
addColumnIfMissing("users", "github_id", "github_id TEXT");
addColumnIfMissing("users", "github_access_token", "github_access_token TEXT");
addColumnIfMissing("users", "github_login_at", "github_login_at TEXT");

/* Personalization studio (v1.5) — appearance beyond dark/light: a named color
   theme preset plus strictly validated UI preferences (density, font scale,
   motion intensity). Unknown shapes are rejected server-side, not trusted. */
addColumnIfMissing("users", "theme_preset", "theme_preset TEXT");
addColumnIfMissing("users", "ui_prefs", "ui_prefs TEXT");

/* Dashboard (v1.5) — pinned projects surface first in the workspace list. */
addColumnIfMissing("projects", "pinned", "pinned INTEGER NOT NULL DEFAULT 0");

/* OAuth handshake storage — short-lived, single-use, hashed at rest. */
db.exec(`
CREATE TABLE IF NOT EXISTS github_oauth_states (
  state_hash TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  intent TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oauth_states_expiry ON github_oauth_states(expires_at);
CREATE TABLE IF NOT EXISTS github_exchange_codes (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_exchange_expiry ON github_exchange_codes(expires_at);
`);

/* ── plans seed (server-enforced, mirrors backend/config/teka.php) ── */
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

const insertPlan = db.prepare(
  `INSERT INTO plans (id, code, name, description, price_monthly, pricing_status, credits_monthly, max_projects, features)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
   ON CONFLICT (code) DO UPDATE SET
     name = excluded.name, description = excluded.description, credits_monthly = excluded.credits_monthly,
     max_projects = excluded.max_projects, features = excluded.features`,
);
for (const p of PLANS) insertPlan.run(p.id, p.code, p.name, p.description, p.price_monthly, p.pricing_status, p.credits_monthly, p.max_projects, JSON.stringify(p.features));

/** Server-enforced credit costs (config/teka.php parity; prompt_to_layout defaults like the wizard). */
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

export const PLAN_FEATURES = Object.fromEntries(PLANS.map((p) => [p.code, p]));

/* ── row → API shape helpers ── */

function planRow(row) {
  return row && {
    id: row.id, code: row.code, name: row.name, description: row.description,
    price_monthly: row.price_monthly, pricing_status: row.pricing_status,
    credits_monthly: row.credits_monthly, max_projects: row.max_projects,
    features: JSON.parse(row.features ?? "{}"),
  };
}

export function getPlan(code) {
  return planRow(db.prepare("SELECT * FROM plans WHERE code = ?").get(code));
}

export function allPlans() {
  return db.prepare("SELECT * FROM plans ORDER BY credits_monthly ASC").all().map(planRow);
}

export function userRow(id) {
  return db.prepare("SELECT * FROM users WHERE id = ?").get(id);
}

export function userShape(row) {
  let uiPrefs = null;
  try { uiPrefs = row.ui_prefs ? JSON.parse(row.ui_prefs) : null; } catch { uiPrefs = null; }
  return {
    id: row.id, name: row.name, email: row.email, locale: row.locale, theme: row.theme,
    avatar_color: row.avatar_color, is_admin: Boolean(row.is_admin), created_at: row.created_at,
    github_username: row.github_username ?? null,
    github_star_verified_at: row.github_star_verified_at ?? null,
    /* v1.5 — personalization studio; github_access_token is deliberately NOT
       exposed: server-side secret, never serialized to any client. */
    theme_preset: row.theme_preset ?? null,
    ui_prefs: uiPrefs,
  };
}

/* ── GitHub OAuth (v1.5) — identity link helpers ── */

export function findUserByGithubId(githubId) {
  if (!githubId) return null;
  return db.prepare("SELECT * FROM users WHERE github_id = ?").get(String(githubId)) ?? null;
}

export function linkGithubIdentity(userId, { githubId, username, accessToken, at }) {
  db.prepare(
    "UPDATE users SET github_id = ?, github_username = ?, github_access_token = ?, github_login_at = ?, updated_at = ? WHERE id = ?",
  ).run(String(githubId), username, accessToken ?? null, at, nowIso(), userId);
}

export function findUserByEmail(email) {
  return db.prepare("SELECT * FROM users WHERE email = ? COLLATE NOCASE").get(email) ?? null;
}

export function walletShape(userId) {
  const w = db.prepare("SELECT * FROM wallets WHERE user_id = ?").get(userId);
  return { balance: w?.balance ?? 0, monthly_allowance: w?.monthly_allowance ?? 0, allowance_reset_at: w?.allowance_reset_at ?? null };
}

export function subscriptionShape(userId) {
  const s = db.prepare("SELECT * FROM subscriptions WHERE user_id = ?").get(userId);
  const plan = getPlan(s?.plan_code ?? "free");
  return {
    status: s?.status ?? "active",
    current_period_start: s?.current_period_start ?? null,
    current_period_end: s?.current_period_end ?? null,
    plan,
  };
}

/** Creates the full account bundle: user + wallet + subscription.
 *  v1.3 — new accounts start on the Free plan in `pending_star` state: the
 *  signup bonus and monthly allowance are granted by unlockFreePlan() once
 *  the GitHub star is verified. Accounts created before v1.3 keep 'active'. */
export function createAccount({ name, email, passwordHash }) {
  const id = newId("u");
  const now = nowIso();
  const resetAt = new Date(Date.now() + ALLOWANCE_RESET_DAYS * 86400_000).toISOString().slice(0, 10);
  withTransaction(() => {
    db.prepare(
      "INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(id, name, email, passwordHash, now, now);
    db.prepare("INSERT INTO subscriptions (user_id, status, plan_code, current_period_start, updated_at) VALUES (?, 'pending_star', 'free', ?, ?)").run(id, now, now);
    db.prepare("INSERT INTO wallets (user_id, balance, monthly_allowance, allowance_reset_at, updated_at) VALUES (?, 0, ?, ?, ?)").run(id, getPlan("free").credits_monthly, resetAt, now);
    pushNotification(id, "welcome", "Welcome to TEKA UNIVERSE",
      "One step before liftoff: star the TEKA UNIVERSE repository on GitHub — your Free plan (200 credits/month + 150 bonus) unlocks the moment the star is verified.");
  });
  return id;
}

/** GitHub Star Gate unlock — grants the Free plan's credits exactly once.
 *  Idempotent: calling it for an already-active account grants nothing and
 *  reports `already_unlocked`. Caller passes the verified GitHub username. */
export function unlockFreePlan(userId, { username }) {
  return withTransaction(() => {
    const sub = db.prepare("SELECT * FROM subscriptions WHERE user_id = ?").get(userId);
    if (!sub) return { unlocked: false, granted: 0 };
    if (sub.status !== "pending_star") return { unlocked: false, granted: 0, already_unlocked: true };
    const now = nowIso();
    const resetAt = new Date(Date.now() + ALLOWANCE_RESET_DAYS * 86400_000).toISOString().slice(0, 10);
    db.prepare("UPDATE subscriptions SET status = 'active', updated_at = ? WHERE user_id = ?").run(now, userId);
    db.prepare("UPDATE users SET github_username = ?, github_star_verified_at = ?, updated_at = ? WHERE id = ?").run(username, now, now, userId);
    db.prepare("UPDATE wallets SET monthly_allowance = ?, allowance_reset_at = ?, updated_at = ? WHERE user_id = ?").run(getPlan("free").credits_monthly, resetAt, now, userId);
    /* grantCredits returns the running balance, not the amount — count explicitly */
    const granted = SIGNUP_BONUS + getPlan("free").credits_monthly;
    grantCredits(userId, SIGNUP_BONUS, "signup_bonus", { via: "github_star" });
    grantCredits(userId, getPlan("free").credits_monthly, "monthly_allowance", { plan: "free", via: "github_star" });
    pushNotification(userId, "star_unlock", "Free plan unlocked — welcome aboard",
      "Your GitHub star was verified. 200 monthly credits + the 150 signup bonus are on your wallet. Describe your first website in the Generate studio.");
    pushActivity(userId, "star_gate.unlocked", "github_repo", "TEKAweb/TEKA-UNIVERSE", { username });
    return { unlocked: true, granted };
  });
}

/** True when the account still owes the GitHub star before Free-plan usage. */
export function isStarLocked(userId) {
  const sub = db.prepare("SELECT status FROM subscriptions WHERE user_id = ?").get(userId);
  return sub?.status === "pending_star";
}

/** Grants credits inside a ledger row. Caller must be inside a transaction or accept autocommit. */
export function grantCredits(userId, amount, reason, meta) {
  const w = db.prepare("SELECT * FROM wallets WHERE user_id = ?").get(userId);
  const balance = w.balance + amount;
  db.prepare("UPDATE wallets SET balance = ?, updated_at = ? WHERE user_id = ?").run(balance, nowIso(), userId);
  db.prepare(
    "INSERT INTO credit_transactions (user_id, amount, balance_after, reason, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(userId, amount, balance, reason, meta ? JSON.stringify(meta) : null, nowIso());
  return balance;
}

/** Atomically charges credits. Returns null when balance is insufficient. */
export function chargeCredits(userId, amount, reason, meta) {
  return withTransaction(() => {
    const w = db.prepare("SELECT * FROM wallets WHERE user_id = ?").get(userId);
    if (!w || w.balance < amount) return null;
    const balance = w.balance - amount;
    db.prepare("UPDATE wallets SET balance = ?, updated_at = ? WHERE user_id = ?").run(balance, nowIso(), userId);
    db.prepare(
      "INSERT INTO credit_transactions (user_id, amount, balance_after, reason, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(userId, -amount, balance, reason, meta ? JSON.stringify(meta) : null, nowIso());
    return balance;
  });
}

export function pushNotification(userId, type, title, body, data = null) {
  db.prepare(
    "INSERT INTO notifications (id, user_id, type, title, body, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(newId("n"), userId, type, title, body, data ? JSON.stringify(data) : null, nowIso());
}

export function pushActivity(userId, action, subjectType = null, subjectId = null, meta = null) {
  db.prepare(
    "INSERT INTO activity_log (user_id, action, subject_type, subject_id, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(userId, action, subjectType, subjectId, meta ? JSON.stringify(meta) : null, nowIso());
}

export function recordToken(userId, rawToken, days = 30) {
  const id = newId("tok");
  const expiresAt = new Date(Date.now() + days * 86400_000).toISOString();
  db.prepare("INSERT INTO tokens (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(id, userId, sha256(rawToken), expiresAt, nowIso());
  return id;
}

export function revokeToken(rawToken) {
  db.prepare("DELETE FROM tokens WHERE token_hash = ?").run(sha256(rawToken));
}

export function tokenUser(rawToken) {
  const row = db.prepare(
    `SELECT u.* FROM tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = ? AND t.expires_at > ?`,
  ).get(sha256(rawToken), nowIso());
  return row ?? null;
}

/** Grants the monthly allowance when the reset date has passed (real ledger row).
 *  Star-locked accounts stay at zero — the allowance arrives via unlockFreePlan(). */
export function refreshAllowance(userId) {
  if (isStarLocked(userId)) return;
  const w = db.prepare("SELECT * FROM wallets WHERE user_id = ?").get(userId);
  if (!w?.allowance_reset_at) return;
  if (w.allowance_reset_at > nowIso().slice(0, 10)) return;
  const sub = db.prepare("SELECT * FROM subscriptions WHERE user_id = ?").get(userId);
  const plan = getPlan(sub?.plan_code ?? "free");
  const nextReset = new Date(Date.now() + ALLOWANCE_RESET_DAYS * 86400_000).toISOString().slice(0, 10);
  withTransaction(() => {
    grantCredits(userId, plan.credits_monthly, "monthly_allowance", { plan: plan.code });
    db.prepare("UPDATE wallets SET monthly_allowance = ?, allowance_reset_at = ?, updated_at = ? WHERE user_id = ?")
      .run(plan.credits_monthly, nextReset, nowIso(), userId);
  });
}

/** Admin Panel — records one auth event (register | login | login_failed | logout)
 *  with IP and truncated user agent. Never throws: auditing must not break auth. */
export function recordLoginEvent({ userId = null, email, event, ip = null, userAgent = null }) {
  try {
    db.prepare(
      "INSERT INTO login_events (user_id, email, event, ip, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(userId, String(email ?? "").slice(0, 200), event, ip ? String(ip).slice(0, 80) : null, userAgent ? String(userAgent).slice(0, 180) : null, nowIso());
  } catch (err) {
    console.error("[teka] login event not recorded:", err.message);
  }
}
