/**
 * TEKA UNIVERSE — persistence engine (v3).
 *
 * Two real engines behind ONE async facade:
 *
 *   - SQLite (node:sqlite, WAL)  — local development, tests, single-host
 *     deployments. Selected when DATABASE_URL is unset.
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

/* PostgreSQL — BIGINT (int8) results must be numbers, not strings: COUNT(*),
   SUM(amount) and id columns are compared with === and stored in JSON. */
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));

let sqlite = null;       // DatabaseSync — SQLite engine only
let pool = null;         // pg.Pool — PostgreSQL engine only
const queueChain = { tail: Promise.resolve() }; // SQLite global write/read queue
const txStorage = new AsyncLocalStorage();

export function engine() {
  return IS_PG ? "postgres" : "sqlite";
}

function sqlError(context, err) {
  const e = new Error(`${context}: ${err?.message ?? err}`);
  e.cause = err;
  return e;
}

/* ── SQLite engine ──────────────────────────────────────────────────────── */

function openSqlite() {
  const dataDir = process.env.TEKA_DATA_DIR
    ?? (process.env.VERCEL === "1" ? "/tmp/teka-data" : join(here, "..", "data"));
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, "teka.db"));
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("PRAGMA busy_timeout = 5000");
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

function pgPool() {
  if (!pool) {
    pool = new pg.Pool({
      connectionString: DATABASE_URL,
      max: Number(process.env.TEKA_PG_POOL_MAX ?? 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      application_name: "teka-universe",
      ssl: /sslmode=require/.test(DATABASE_URL) ? { rejectUnauthorized: false } : undefined,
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

/** DDL / multi-statement execution (no parameters). */
export async function exec(sql) {
  if (IS_PG) return pgPool().query(sql);
  return sqlite.exec(sql);
}

/**
 * Transaction. `fn` may be sync or async; every run/get/all/exec inside `fn`
 * joins the same transaction. Nested calls join the enclosing transaction.
 * The result of `fn` is the result of withTransaction.
 */
export async function withTransaction(fn) {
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

export async function migrate() {
  if (!IS_PG && !sqlite) sqlite = openSqlite();

  await exec(`CREATE TABLE IF NOT EXISTS teka_migrations (
    id TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
  )`);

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

/** Init the engine + schema. Idempotent; awaited by app bootstrap.
 *  PostgreSQL: when DATABASE_URL scopes the connection to a dedicated schema
 *  (`?options=-c search_path=teka,...`), that schema is created if missing —
 *  one connection string can then host fully isolated installs (tests, staging). */
export async function initStore() {
  if (IS_PG) {
    const row = await get("SELECT current_setting('search_path') AS sp");
    const first = String(row?.sp ?? "public").split(",")[0].trim().replace(/^"+|"+$/g, "");
    if (first && first !== "public") {
      await exec(`CREATE SCHEMA IF NOT EXISTS "${first}"`);
    }
  }
  await migrate();
}

/** Graceful lifecycle close (workers, tests, shutdown). */
export async function closeStore() {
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
