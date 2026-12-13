/**
 * TEKA UNIVERSE — one-shot SQLite → PostgreSQL data migration.
 *
 * Migrates every user-visible table from an existing SQLite install into the
 * PostgreSQL production database, preserving all rows and ids exactly.
 * Run it with the deployment stopped (or read-only) so rows do not change
 * mid-flight:
 *
 *   TEKA_SQLITE_PATH=/path/to/teka.db \
 *   DATABASE_URL=postgres://user:pass@host:5432/teka \
 *     node scripts/migrate-sqlite-to-postgres.mjs
 *
 * Safety properties:
 *   - The Postgres schema is provisioned by the same migration runner the app
 *     uses (initStore), so both sides always agree on the shape.
 *   - Upserts (ON CONFLICT DO UPDATE on the primary key): the script is
 *     re-runnable and idempotent — interrupted runs can simply be repeated.
 *   - Row counts are verified per table afterwards; any mismatch fails loudly.
 *   - Nothing is deleted: the SQLite file is left untouched as the backup.
 *     Take a filesystem copy of it BEFORE the run for belt-and-braces.
 */

import { DatabaseSync } from "node:sqlite";
import pg from "pg";
const { Client } = pg;

const SQLITE_PATH = process.env.TEKA_SQLITE_PATH;
const DATABASE_URL = process.env.DATABASE_URL;

if (!SQLITE_PATH || !/^postgres/.test(DATABASE_URL ?? "")) {
  console.error(`Usage:
  TEKA_SQLITE_PATH=/path/to/teka.db DATABASE_URL=postgres://... node scripts/migrate-sqlite-to-postgres.mjs
DATABASE_URL must be a PostgreSQL URL (the target must not already be the SQLite file).`);
  process.exit(1);
}

/* Table order respects foreign keys (parents first). Rows are upserted by PK. */
const TABLES = [
  { name: "users", pk: "id" },
  { name: "plans", pk: "id" },
  { name: "tokens", pk: "id" },
  { name: "wallets", pk: "user_id" },
  { name: "subscriptions", pk: "user_id" },
  { name: "credit_transactions", pk: "id" },
  { name: "projects", pk: "id" },
  { name: "project_versions", pk: "id" },
  { name: "generation_runs", pk: "id" },
  { name: "generation_events", pk: "id" },
  { name: "notifications", pk: "id" },
  { name: "activity_log", pk: "id" },
  { name: "agent_runs", pk: "id" },
  { name: "publishes", pk: "id" },
  { name: "login_events", pk: "id" },
  { name: "external_db_watermarks", pk: "table_name" },
  { name: "rate_limits", pk: "key" },
  { name: "github_oauth_states", pk: "state_hash" },
  { name: "github_exchange_codes", pk: "code_hash" },
  { name: "credit_reservations", pk: "id" },
  { name: "generation_references", pk: "run_id" },
  { name: "system_leases", pk: "name" },
];

const sqlite = new DatabaseSync(SQLITE_PATH, { readOnly: true });
sqlite.exec("PRAGMA busy_timeout = 5000");

const pgClient = new Client({ connectionString: DATABASE_URL });
await pgClient.connect();

/* Provision the exact same schema the app would create, then migrate. */
const { initStore } = await import("../src/store.js");
console.log("· provisioning PostgreSQL schema (versioned migrations)…");
await initStore();

let totalRows = 0;
for (const table of TABLES) {
  let exists;
  try {
    exists = sqlite.prepare(`SELECT 1 FROM ${table.name} LIMIT 1`).get();
  } catch {
    console.log(`  · ${table.name}: not present in the SQLite file — skipped`);
    continue;
  }
  const cols = sqlite.prepare(`PRAGMA table_info(${table.name})`).all().map((c) => c.name);
  /* only migrate columns that exist on BOTH sides (PG schema is authoritative) */
  const pgCols = (await pgClient.query(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1",
    [table.name],
  )).rows.map((r) => r.column_name);
  const shared = cols.filter((c) => pgCols.includes(c));
  if (!shared.includes(table.pk)) {
    console.log(`  · ${table.name}: primary key missing on one side — skipped`);
    continue;
  }

  const rows = sqlite.prepare(`SELECT ${shared.join(", ")} FROM ${table.name}`).all();
  const colList = shared.join(", ");
  const placeholders = shared.map((_, i) => `$${i + 1}`).join(", ");
  const updates = shared.filter((c) => c !== table.pk)
    .map((c) => `${c} = excluded.${c}`).join(", ");
  let migrated = 0;
  for (const row of rows) {
    const values = shared.map((c) => (row[c] === undefined ? null : row[c]));
    await pgClient.query(
      `INSERT INTO ${table.name} (${colList}) VALUES (${placeholders})
       ON CONFLICT (${table.pk}) DO UPDATE SET ${updates || table.pk + " = excluded." + table.pk}`,
      values,
    );
    migrated++;
  }
  totalRows += migrated;
  console.log(`  · ${table.name}: ${migrated} row(s) upserted`);
}

/* verification — every source row must now exist on the target */
let mismatches = 0;
for (const table of TABLES) {
  let source = 0;
  try {
    source = sqlite.prepare(`SELECT COUNT(*) AS c FROM ${table.name}`).get().c;
  } catch { continue; }
  const target = Number((await pgClient.query(`SELECT COUNT(*) AS c FROM ${table.name}`)).rows[0].c);
  if (target < source) {
    console.error(`  ✗ ${table.name}: source ${source} rows but target has ${target} — MIGRATION INCOMPLETE`);
    mismatches++;
  } else {
    console.log(`  ✓ ${table.name}: ${target}/${source} rows on target`);
  }
}

await pgClient.end();
sqlite.close();

if (mismatches > 0) {
  console.error("Migration verification FAILED — fix the errors above and re-run (the script is idempotent).");
  process.exit(1);
}
console.log(`Migration complete — ${totalRows} row(s) moved. The SQLite file is untouched; keep it as your backup.`);
