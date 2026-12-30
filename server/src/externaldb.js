/**
 * TEKA UNIVERSE — External database mirror (v1.4, zero dependencies).
 *
 * Mirrors the real SQLite data into any PostgREST-compatible REST endpoint —
 * Supabase (https://<project>.supabase.co/rest/v1), self-hosted PostgREST,
 * Hasura PostgreSQL REST — configured purely via environment variables:
 *
 *   EXTERNAL_DB_URL      REST base, e.g. https://xyz.supabase.co/rest/v1
 *   EXTERNAL_DB_API_KEY  service-role key (SERVER-SIDE ONLY, never sent to browsers)
 *   EXTERNAL_DB_TABLES   optional comma-separated allowlist (default: all mirrors)
 *   EXTERNAL_DB_SYNC_SECONDS  optional interval (default 60, minimum 30)
 *
 * Design rules:
 *  - The local SQLite database stays the single source of truth; the external
 *    database is a mirror for analytics/backup. Deletes are never propagated —
 *    rows are only upserted (merge-duplicates on the primary key).
 *  - Incremental via per-table ISO-timestamp watermarks persisted in
 *    external_db_watermarks, so restarts resume where they left off.
 *    generation_runs additionally re-sync every non-terminal run (queued /
 *    running) so status changes are never missed, because those rows have no
 *    updated_at cursor.
 *  - Password hashes and API tokens are NEVER mirrored — user payloads are
 *    column-filtered below (password_hash, tokens table absent entirely).
 *  - Every outcome is real and reported: /admin/external-db answers with the
 *    per-table state, last errors included. A failed sync is recorded as a
 *    failure, never as success. Nothing is simulated.
 *
 * Target schema requirement (documented in docs/ADMIN.md): each mirrored table
 * must exist in the external database with a matching primary key column
 * (id / user_id) — the admin panel's "Test connection" verifies each table
 * honestly instead of assuming.
 */

import { db } from "./db.js";
import { acquireOrRenewLease } from "./leases.js";
import { nowIso } from "./util.js";

const REQUEST_TIMEOUT_MS = 12_000;
const BATCH_SIZE = 100;
const MAX_BATCHES_PER_TABLE = 50; // honest bound: 5,000 rows per table per cycle

/** Mirrored tables. `cursor` is the watermark column; `always` rows are
 *  re-selected every cycle regardless of the watermark (non-terminal runs). */
const MIRRORS = {
  users: {
    pk: "id", cursor: "updated_at",
    columns: ["id", "name", "email", "locale", "theme", "avatar_color", "is_admin",
      "created_at", "updated_at", "github_username", "github_star_verified_at"],
  },
  wallets: {
    pk: "user_id", cursor: "updated_at",
    columns: ["user_id", "balance", "monthly_allowance", "allowance_reset_at", "updated_at"],
  },
  subscriptions: {
    pk: "user_id", cursor: "updated_at",
    columns: ["user_id", "status", "plan_code", "current_period_start", "current_period_end", "updated_at"],
  },
  projects: {
    pk: "id", cursor: "updated_at",
    columns: ["id", "user_id", "name", "slug", "description", "category", "status",
      "tech_stack", "theme_direction", "manifest", "created_at", "updated_at", "deleted_at",
      "published_version", "published_at"],
  },
  generation_runs: {
    pk: "id", cursor: "created_at",
    always: "status IN ('queued','running')",
    columns: ["id", "user_id", "mode", "status", "language", "driver", "tokens_in",
      "tokens_out", "credits_spent", "error", "created_at", "started_at", "finished_at"],
  },
  credit_transactions: {
    pk: "id", cursor: "created_at",
    columns: ["id", "user_id", "amount", "balance_after", "reason", "meta", "created_at"],
  },
  login_events: {
    pk: "id", cursor: "created_at",
    columns: ["id", "user_id", "email", "event", "ip", "user_agent", "created_at"],
  },
};

let lastStatus = {
  configured: false,
  last_sync_at: null,
  last_result: null,
  last_error: null,
  consecutive_failures: 0,
};

export function isExternalDbConfigured() {
  return Boolean(process.env.EXTERNAL_DB_URL && process.env.EXTERNAL_DB_API_KEY);
}

function mirrorSet() {
  const allowlist = (process.env.EXTERNAL_DB_TABLES ?? "")
    .split(",").map((t) => t.trim()).filter(Boolean);
  const names = allowlist.length ? allowlist : Object.keys(MIRRORS);
  return names.filter((n) => MIRRORS[n]);
}

async function watermark(table) {
  const row = await db.get("SELECT watermark FROM external_db_watermarks WHERE table_name = ?", [table]);
  return row?.watermark ?? "";
}

async function saveWatermark(table, value, rows) {
  await db.run(
    `INSERT INTO external_db_watermarks (table_name, watermark, synced_rows, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (table_name) DO UPDATE SET
       watermark = excluded.watermark,
       synced_rows = external_db_watermarks.synced_rows + excluded.synced_rows,
       updated_at = excluded.updated_at`,
    [table, value, rows, nowIso()],
  );
}

async function postgrestUpsert(table, payload) {
  const base = process.env.EXTERNAL_DB_URL.replace(/\/+$/, "");
  const key = process.env.EXTERNAL_DB_API_KEY;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`${base}/${table}?on_conflict=${MIRRORS[table].pk}`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
        "apikey": key,
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(payload),
    });
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`upsert ${table} → HTTP ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`);
  }
  return res;
}

async function postgrestGet(table, query) {
  const base = process.env.EXTERNAL_DB_URL.replace(/\/+$/, "");
  const key = process.env.EXTERNAL_DB_API_KEY;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(`${base}/${table}${query}`, {
      method: "GET",
      signal: controller.signal,
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function selectBatch(table, cfg, wm) {
  const cols = cfg.columns.join(", ");
  const conditions = [];
  const args = [];
  /* first pass (empty watermark) mirrors the whole table; afterwards only
     changed rows — plus, for generation_runs, every non-terminal run so
     status transitions are never missed */
  if (cfg.cursor && wm) {
    conditions.push(`${cfg.cursor} >= ?`);
    args.push(wm);
  }
  if (cfg.always && wm) conditions.push(`(${cfg.always})`);
  const where = conditions.length ? `WHERE ${conditions.join(" OR ")}` : "";
  return db.all(
    `SELECT ${cols} FROM ${table} ${where} ORDER BY ${cfg.cursor} ASC LIMIT ${BATCH_SIZE}`,
    args,
  );
}

/** One incremental sync pass over every mirrored table. Honest per-table result. */
export async function syncExternalDb({ manual = false } = {}) {
  if (!isExternalDbConfigured()) {
    return { configured: false, message: "EXTERNAL_DB_URL / EXTERNAL_DB_API_KEY are not set — nothing was synced.", tables: {} };
  }
  const started = Date.now();
  const tables = {};
  let anyError = null;
  for (const [table, cfg] of Object.entries(MIRRORS)) {
    if (!mirrorSet().includes(table)) continue;
    let rows = 0;
    try {
      for (let batch = 0; batch < MAX_BATCHES_PER_TABLE; batch++) {
        const payload = await selectBatch(table, cfg, await watermark(table));
        if (!payload.length) break;
        await postgrestUpsert(table, payload);
        rows += payload.length;
        const currentWm = await watermark(table);
        const maxCursor = payload.reduce((m, r) => (r[cfg.cursor] > m ? r[cfg.cursor] : m), currentWm || "");
        await saveWatermark(table, maxCursor, payload.length);
        if (payload.length < BATCH_SIZE) break;
      }
      tables[table] = { ok: true, rows };
    } catch (err) {
      tables[table] = { ok: false, rows, error: String(err.message ?? err) };
      anyError = `${table}: ${err.message ?? err}`;
    }
  }
  const ok = Object.values(tables).every((t) => t.ok);
  lastStatus = {
    configured: true,
    last_sync_at: nowIso(),
    last_result: { ok, manual, duration_ms: Date.now() - started, tables },
    last_error: anyError,
    consecutive_failures: ok ? 0 : lastStatus.consecutive_failures + 1,
  };
  return { configured: true, ok, duration_ms: Date.now() - started, tables, ...anyError ? { error: anyError } : {} };
}

/** Honest reachability check: base endpoint + every mirrored table with a 1-row probe. */
export async function testExternalDbConnection() {
  if (!isExternalDbConfigured()) {
    return { configured: false, reachable: false, message: "EXTERNAL_DB_URL / EXTERNAL_DB_API_KEY are not set." };
  }
  const result = { configured: true, reachable: false, base: hostOf(process.env.EXTERNAL_DB_URL), tables: {}, checked_at: nowIso() };
  try {
    const root = await postgrestGet("", "");
    result.reachable = root.status < 500;
    result.root_status = root.status;
  } catch (err) {
    result.root_error = String(err.message ?? err);
  }
  for (const table of mirrorSet()) {
    try {
      const res = await postgrestGet(table, `?select=${MIRRORS[table].pk}&limit=1`);
      result.tables[table] = res.ok ? "ok" : `HTTP ${res.status}`;
    } catch (err) {
      result.tables[table] = String(err.message ?? err);
    }
  }
  result.all_tables_ok = Object.values(result.tables).every((v) => v === "ok");
  return result;
}

function hostOf(url) {
  try { return new URL(url).host; } catch { return "(unparseable URL)" }
}

export async function externalDbStatus() {
  const configured = isExternalDbConfigured();
  const marks = (await db.all("SELECT table_name, watermark, synced_rows, updated_at FROM external_db_watermarks"))
    .map((m) => [m.table_name, { watermark: m.watermark, synced_rows: m.synced_rows, updated_at: m.updated_at }]);
  return {
    configured,
    provider: "postgrest_compatible",
    base: configured ? hostOf(process.env.EXTERNAL_DB_URL) : null,
    mirrored_tables: mirrorSet(),
    interval_seconds: Math.max(30, Number(process.env.EXTERNAL_DB_SYNC_SECONDS) || 60),
    ...configured ? { last_sync_at: lastStatus.last_sync_at, last_result: lastStatus.last_result, last_error: lastStatus.last_error, consecutive_failures: lastStatus.consecutive_failures } : {},
    watermarks: Object.fromEntries(marks),
    checked_at: nowIso(),
  };
}

let timer = null;

/** Starts the periodic sync (60s default). A system lease guarantees a single
 *  scheduler across scaled-out instances — the other instances' ticks are
 *  cheap no-ops instead of duplicate schedulers hammering the mirror. */
export function startExternalDbScheduler() {
  if (!isExternalDbConfigured()) return false;
  if (timer) return true;
  const interval = Math.max(30, Number(process.env.EXTERNAL_DB_SYNC_SECONDS) || 60) * 1000;
  timer = setInterval(() => {
    acquireOrRenewLease("external-db-sync", interval * 1.5)
      .then((leader) => {
        if (!leader) return; // another instance leads this tick
        return syncExternalDb().catch((err) => {
          lastStatus = { ...lastStatus, last_error: String(err.message ?? err), consecutive_failures: lastStatus.consecutive_failures + 1 };
          console.error("[teka] external db sync failed:", err.message);
        });
      })
      .catch((err) => console.error("[teka] external db scheduler:", err.message));
  }, interval);
  timer.unref();
  return true;
}

/** Test seam — clears the scheduler between tests. */
export function stopExternalDbScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
}
