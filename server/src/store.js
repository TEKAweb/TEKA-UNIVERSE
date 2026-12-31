/**
 * TEKA UNIVERSE — persistence engine (v4).
 *
 * Two real engines behind ONE async facade:
 *
 *   - SQLite (node:sqlite, WAL)  — local development, tests and single-host
 *     deployments on a persistent disk. Selected when DATABASE_URL is unset.
 *   - PostgreSQL (pg)            — the authoritative production database.
 *     Selected when DATABASE_URL is set (postgres:// or postgresql://).
 *
 * Every call goes through `run/get/all/exec/withTransaction`. Callers are
 * dialect-agnostic: SQL uses `?` placeholders and TEXT-typed timestamps
 * (ISO-8601 strings sort chronologically on both engines).
 *
 * Concurrency and correctness:
 *   - SQLite: a single connection is shared; every operation is queued on a
 *     promise chain, and a transaction holds the queue until it commits, so
 *     no statement from another request can ever interleave into an open
 *     transaction (node:sqlite BEGIN/COMMIT is connection-global).
 *   - PostgreSQL: statements inside a transaction run on the SAME pool
 *     client (transaction scope is carried by AsyncLocalStorage), so
 *     `SELECT ... FOR UPDATE`, retries and multi-row effects are atomic.
 *     `int8` values (COUNT/SUM results) are parsed back to JS numbers.
 *
 * Production policy (v4 — the persistence incident):
 *   - A SQLite file on a serverless host lives in a temporary directory that
 *     is wiped on every instance recycle and redeploy. Accounts, sessions and
 *     projects would silently vanish. Production therefore REFUSES to boot on
 *     an ephemeral store unless the operator opts in explicitly with
 *     TEKA_ALLOW_EPHEMERAL_STORE=1 (demo / preview deployments).
 *   - TLS to PostgreSQL is on by default with full certificate verification
 *     for non-loopback hosts (TEKA_PG_SSL and the URL's sslmode can relax it).
 *   - The migration runner is serialized by a PostgreSQL advisory lock, so
 *     concurrent cold boots (Vercel scales instances up in parallel) cannot
 *     race their DDL or double-record a step.
 *
 * The schema is defined once in schema.js and rendered per dialect by the
 * versioned migration runner below. Migrations are additive and data
 * preserving; every applied step is recorded in `teka_migrations`.
 */

import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import { MIGRATIONS } from "./schema.js";

const here = dirname(fileURLToPath(import.meta.url));

export const DATABASE_URL = process.env.DATABASE_URL ?? "";
export const IS_PG = /^(postgres|postgresql):\/\//.test(DATABASE_URL);
export const IS_SERVERLESS = process.env.VERCEL === "1";
export const IS_PRODUCTION = process.env.NODE_ENV === "production";

/* PostgreSQL — BIGINT (int8) results must be numbers, not strings: COUNT(*),
   SUM(amount) and id columns are compared with === and stored in JSON. */
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));

let sqlite = null;       // DatabaseSync — SQLite engine only
let pool = null;         // pg.Pool — PostgreSQL engine only
let closed = false;      // true between closeStore() and the next initStore()
const queueChain = { tail: Promise.resolve() }; // SQLite global write/read queue
const txStorage = new AsyncLocalStorage();

/* Once the store is closed (graceful shutdown, restart in progress) no query
 * may lazily reopen it: a straggler request answers a controlled 503 instead
 * of opening a fresh connection in the middle of a drain. */
function assertOpen() {
  if (closed) throw new StoreUnavailableError();
}

export function engine() {
  return IS_PG ? "postgres" : "sqlite";
}

/* ── production persistence policy ─────────────────────────────────────── */

/** How durable the selected store actually is:
 *   durable      — managed PostgreSQL (production)
 *   volume       — SQLite at an operator-provided TEKA_DATA_DIR (single host)
 *   local-file   — SQLite under server/data (development)
 *   ephemeral    — SQLite in the serverless temp directory: wiped at any time */
export function persistenceClass() {
  if (IS_PG) return "durable";
  if (process.env.TEKA_DATA_DIR) return IS_SERVERLESS ? "ephemeral" : "volume";
  return IS_SERVERLESS ? "ephemeral" : "local-file";
}

/** True when nothing written to this store can be expected to survive a restart. */
export function isEphemeral() {
  return persistenceClass() === "ephemeral";
}

/** Operator opt-in for a non-durable store in production (demo / preview). */
export function ephemeralStoreAllowed() {
  return process.env.TEKA_ALLOW_EPHEMERAL_STORE === "1";
}

/** Thrown at boot when production is asked to run without a durable database. */
export class StoreConfigError extends Error {
  constructor(message, hint) {
    super(message);
    this.name = "StoreConfigError";
    this.code = "database_not_configured";
    this.hint = hint;
  }
}

function assertDurableProductionStore() {
  if (!IS_PRODUCTION || !isEphemeral() || ephemeralStoreAllowed()) return;
  throw new StoreConfigError(
    "Production needs a persistent database: set DATABASE_URL to a managed PostgreSQL connection string.",
    "SQLite on a serverless host is stored in a temporary directory and is erased on every instance recycle — accounts, sessions and projects would be lost. Provision PostgreSQL (see docs/DATABASE.md) and set DATABASE_URL, or set TEKA_ALLOW_EPHEMERAL_STORE=1 for an explicitly non-durable demo deployment.",
  );
}

/** Thrown when a request arrives while the store is closed (shutdown, or a
 *  restart in progress). Surfaces as a controlled 503 database_unavailable. */
export class StoreUnavailableError extends Error {
  constructor(message = "the store is closed — the server is shutting down or restarting") {
    super(message);
    this.name = "StoreUnavailableError";
    this.code = "database_unavailable";
  }
}

function sqlError(context, err) {
  const e = err instanceof StoreUnavailableError ? err : new Error(`${context}: ${err?.message ?? err}`);
  if (!(err instanceof StoreUnavailableError)) e.cause = err;
  return e;
}

/* ── SQLite engine ──────────────────────────────────────────────────────── */

function sqliteDataDir() {
  return process.env.TEKA_DATA_DIR
    ?? (IS_SERVERLESS ? "/tmp/teka-data" : join(here, "..", "data"));
}

function openSqlite() {
  assertDurableProductionStore();
  const dataDir = sqliteDataDir();
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, "teka.db"));
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("PRAGMA busy_timeout = 5000");
  if (isEphemeral() && ephemeralStoreAllowed()) {
    console.warn("[teka-store] WARNING: running on an EPHEMERAL store by explicit opt-in (TEKA_ALLOW_EPHEMERAL_STORE=1) — all data is lost when the instance recycles.");
  }
  return db;
}

/** Queues a SQLite operation so concurrent requests never interleave. */
function sqliteEnqueue(fn) {
  const run = queueChain.tail.then(fn, fn);
  queueChain.tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/* ── PostgreSQL engine ──────────────────────────────────────────────────── */

function parseDatabaseUrl() {
  try { return new URL(process.env.DATABASE_URL ?? ""); } catch { return null; }
}

function isLoopback(host) {
  return host === "" || host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
}

/** Resolves the TLS mode for the PostgreSQL connection.
 *   verify      — TLS + trusted CA chain + hostname check (default off-loopback)
 *   no-verify   — TLS without certificate verification (sslmode=require)
 *   disable     — plaintext (default for loopback only; TEKA_PG_SSL=disable)
 * Precedence: TEKA_PG_SSL > the URL's sslmode > the loopback-aware default. */
export function resolveSslMode() {
  const url = parseDatabaseUrl();
  const env = String(process.env.TEKA_PG_SSL ?? "").trim().toLowerCase();
  if (["verify", "no-verify", "disable"].includes(env)) return env;
  const fromUrl = {
    disable: "disable", allow: "disable",
    require: "no-verify", prefer: "verify",
    "verify-ca": "verify", "verify-full": "verify",
  }[String(url?.searchParams.get("sslmode") ?? "").toLowerCase()];
  if (fromUrl) return fromUrl;
  return isLoopback(url?.hostname ?? "") ? "disable" : "verify";
}

function sslOption(mode) {
  if (mode === "disable") return false;
  if (mode === "no-verify") return { rejectUnauthorized: false };
  return { rejectUnauthorized: true };
}

function intEnv(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function pgPool() {
  if (!pool) {
    /* Serverless: every warm instance holds its own connections, so the pool
       must stay small and drop idle clients quickly; a long-running server can
       afford the larger default. Both are operator-tunable. */
    pool = new pg.Pool({
      connectionString: DATABASE_URL,
      max: intEnv("TEKA_PG_POOL_MAX", IS_SERVERLESS ? 3 : 10),
      idleTimeoutMillis: intEnv("TEKA_PG_IDLE_MS", IS_SERVERLESS ? 10_000 : 30_000),
      connectionTimeoutMillis: intEnv("TEKA_PG_CONNECT_TIMEOUT_MS", 10_000),
      /* a hung statement must never pin a serverless instance */
      query_timeout: intEnv("TEKA_PG_QUERY_TIMEOUT_MS", 30_000),
      application_name: "teka-universe",
      ssl: sslOption(resolveSslMode()),
    });
    pool.on("error", (err) => {
      console.error("[teka-store] idle pg client error:", err.message);
    });
  }
  return pool;
}

/** `?` → `$n` placeholder translation. TEKA SQL never contains literal "?" */
function pgParams(sql) {
  let i = 0;
  return [sql.replace(/\?/g, () => `$${++i}`)];
}

function cleanParams(params) {
  return (params ?? []).map((p) => (p === undefined ? null : p));
}

/* ── facade ─────────────────────────────────────────────────────────────── */

async function execute(mode, sql, params = []) {
  assertOpen();
  const paramsOut = cleanParams(params);
  if (IS_PG) {
    const ctx = txStorage.getStore();
    if (ctx?.kind === "pg") {
      const translated = pgParams(sql)[0];
      return ctx.client.query(translated, paramsOut);
    }
    const [translated] = pgParams(sql);
    return pgPool().query(translated, paramsOut);
  }
  // SQLite — statement methods MUST match the operation kind: node:sqlite
  // silently "runs" SELECTs through .run() and answers with a changes stub.
  const exec = () => {
    if (!sqlite) throw new StoreUnavailableError();
    const stmt = sqlite.prepare(sql);
    if (mode === "all") return stmt.all(...paramsOut);
    if (mode === "get") return stmt.get(...paramsOut);
    return stmt.run(...paramsOut);
  };
  const ctx = txStorage.getStore();
  if (ctx?.kind === "sqlite") return exec(); // inside a tx — queue already held
  return sqliteEnqueue(exec);
}

/** Runs a mutating statement. Resolves { changes } (rows affected). */
export async function run(sql, params = []) {
  try {
    const result = await execute("run", sql, params);
    if (result && typeof result.rowCount === "number") return { changes: result.rowCount, rows: [] };
    return { changes: Number(result?.changes ?? 0), rows: [] };
  } catch (err) {
    throw sqlError("run failed", err);
  }
}

/** Returns the first row or undefined. */
export async function get(sql, params = []) {
  try {
    const result = await execute("get", sql, params);
    if (result && Array.isArray(result.rows)) return result.rows[0];
    return result;
  } catch (err) {
    throw sqlError("get failed", err);
  }
}

/** Returns every row as an array. */
export async function all(sql, params = []) {
  try {
    const result = await execute("all", sql, params);
    if (result && Array.isArray(result.rows)) return result.rows;
    return Array.isArray(result) ? result : [];
  } catch (err) {
    throw sqlError("all failed", err);
  }
}

/** DDL / multi-statement execution (no parameters). Joins an open
 *  transaction when one is in scope, so migrations stay atomic. */
export async function exec(sql) {
  assertOpen();
  if (IS_PG) {
    const ctx = txStorage.getStore();
    if (ctx?.kind === "pg") return ctx.client.query(sql);
    return pgPool().query(sql);
  }
  if (!sqlite) throw new StoreUnavailableError();
  return sqlite.exec(sql);
}

/**
 * Transaction. `fn` may be sync or async; every run/get/all/exec inside `fn`
 * joins the same transaction. Nested calls join the enclosing transaction.
 * The result of `fn` is the result of withTransaction.
 */
export async function withTransaction(fn) {
  assertOpen();
  const outer = txStorage.getStore();
  if (outer) return fn(); // already inside a transaction — join it

  if (!IS_PG) {
    return sqliteEnqueue(async () => {
      sqlite.exec("BEGIN");
      try {
        const out = await txStorage.run({ kind: "sqlite" }, fn);
        sqlite.exec("COMMIT");
        return out;
      } catch (err) {
        try { sqlite.exec("ROLLBACK"); } catch { /* already rolled back */ }
        throw err;
      }
    });
  }

  const client = await pgPool().connect();
  try {
    await client.query("BEGIN");
    const out = await txStorage.run({ kind: "pg", client }, fn);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch { /* connection broken */ }
    throw err;
  } finally {
    client.release();
  }
}

/* ── migration runner ───────────────────────────────────────────────────── */

async function columnExists(table, column) {
  if (IS_PG) {
    /* scoped to the CURRENT schema — information_schema spans every schema
       in the database and must not see other installs' columns */
    const row = await get(
      "SELECT 1 AS ok FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ? AND column_name = ?",
      [table, column],
    );
    return Boolean(row);
  }
  const cols = await all(`PRAGMA table_info(${table})`);
  return cols.some((c) => c.name === column);
}

const MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS teka_migrations (
    id TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
  )`;

/** One advisory-lock key for every TEKA install (constant, not secret). */
const MIGRATION_LOCK_KEY = 0x7e6b_1a7; // "teka" in hex-ish
const MIGRATION_LOCK_TIMEOUT_MS = intEnv("TEKA_MIGRATION_LOCK_TIMEOUT_MS", 60_000);

/** Applies every pending step once. Must run with the migration lock held on
 *  PostgreSQL (or on a single-process SQLite connection). */
async function applyMigrations() {
  const appliedRows = await all("SELECT id FROM teka_migrations");
  const applied = new Set(appliedRows.map((r) => r.id));

  for (const step of MIGRATIONS) {
    if (applied.has(step.id)) continue;
    const ddl = IS_PG ? step.postgres : step.sqlite;
    if (typeof ddl !== "string") continue; // dialect skipped intentionally

    /* guarded column additions: when an older boot path already added the
       column, record the step and move on — never re-ALTER a live database */
    if (step.guardColumn && (await columnExists(step.guardColumn.table, step.guardColumn.column))) {
      await run("INSERT INTO teka_migrations (id, applied_at) VALUES (?, ?)", [step.id, new Date().toISOString()]);
      continue;
    }
    await exec(ddl);
    await run("INSERT INTO teka_migrations (id, applied_at) VALUES (?, ?)", [step.id, new Date().toISOString()]);
  }
}

export async function migrate() {
  if (IS_PG) {
    /* Serialized across instances: a concurrent cold boot waits for the lock,
       then re-reads the applied set inside the lock and finds nothing to do.
       The whole run is one transaction — a failing step leaves no half-applied
       schema, and the transaction-level lock dies with the connection. */
    const client = await pgPool().connect();
    try {
      for (let attempt = 1; ; attempt++) {
        await client.query("BEGIN");
        try {
          await client.query("SELECT set_config('lock_timeout', $1, true)", [String(MIGRATION_LOCK_TIMEOUT_MS)]);
          await client.query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK_KEY]);
          break; // lock held by this transaction
        } catch (err) {
          await client.query("ROLLBACK").catch(() => {});
          const busy = String(err?.code ?? "") === "55P03";
          if (!busy || attempt >= 3) throw err;
          console.warn(`[teka-store] migration lock busy (attempt ${attempt}) — another instance is migrating; retrying`);
        }
      }
      try {
        await txStorage.run({ kind: "pg", client }, async () => {
          await exec(MIGRATIONS_TABLE);
          await applyMigrations();
        });
        await client.query("COMMIT");
      } catch (err) {
        try { await client.query("ROLLBACK"); } catch { /* connection broken */ }
        throw err;
      }
    } finally {
      client.release();
    }
    return;
  }

  if (!sqlite) sqlite = openSqlite();
  await exec(MIGRATIONS_TABLE);
  await applyMigrations();
}

/** Init the engine + schema. Idempotent; awaited by app bootstrap.
 *  PostgreSQL: when DATABASE_URL scopes the connection to a dedicated schema
 *  (`?options=-c search_path=teka,...`), that schema is created if missing —
 *  one connection string can then host fully isolated installs (tests, staging). */
export async function initStore() {
  closed = false;
  if (IS_PG) {
    const row = await get("SELECT current_setting('search_path') AS sp");
    const first = String(row?.sp ?? "public").split(",")[0].trim().replace(/^"+|"+$/g, "");
    if (first && first !== "public") {
      await exec(`CREATE SCHEMA IF NOT EXISTS "${first}"`);
    }
  }
  await migrate();
}

/** True for errors that mean the database itself is unavailable — not a
 *  query bug: refused/reset/timeout connections, server shutdown, exhausted
 *  resources, or a disk the local engine cannot read. The API turns these
 *  into a controlled 503 (retryable) instead of a generic 500. */
export function isDatabaseUnavailableError(err) {
  const e = err ?? {};
  if (e instanceof StoreUnavailableError || e.code === "database_unavailable") return true;
  const code = String(e.cause?.code ?? e.code ?? "");
  const msg = String(e.cause?.message ?? e.message ?? "");
  if (/^(08\d{3}|53\d{3}|57P01|57P03|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|EPIPE)$/.test(code)) return true;
  if (/Cannot use a pool after calling end/i.test(msg)) return true; // store closed underneath the request
  return /connection (terminated|refused|reset|ended|closed unexpectedly)|the database system is (shutting down|starting up)|server closed the connection unexpectedly|timeout exceeded when trying to connect|remaining connection slots are reserved|too many clients|SQLITE_(IOERR|BUSY|CANTOPEN|CORRUPT)/i.test(msg);
}

/** Non-secret runtime facts for health checks and operators. */
export async function storeDiagnostics() {
  const applicable = MIGRATIONS.filter((m) => typeof (IS_PG ? m.postgres : m.sqlite) === "string").length;
  let applied = [];
  try { applied = await all("SELECT id FROM teka_migrations"); } catch { /* reported through `reachable` */ }
  return {
    engine: engine(),
    persistence: persistenceClass(),
    ephemeral: isEphemeral(),
    migrations: { applied: applied.length, known: applicable, pending: Math.max(0, applicable - applied.length) },
    pool: IS_PG && pool ? { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount, max: pool.options.max } : null,
    ...(IS_PG ? { tls: resolveSslMode() } : {}),
  };
}

/** Graceful lifecycle close (workers, tests, shutdown). */
export async function closeStore() {
  closed = true;
  if (pool) {
    await pool.end();
    pool = null;
  }
  if (sqlite) {
    try { sqlite.close(); } catch { /* already closed */ }
    sqlite = null;
  }
}

/** Test/ops helper — raw engine handle (never used by route code). */
export function rawEngine() {
  return IS_PG ? pgPool() : sqlite;
}
