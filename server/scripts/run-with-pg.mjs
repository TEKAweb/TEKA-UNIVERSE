/**
 * Boots a real PostgreSQL 17 (the embedded-postgres platform binary shipped as
 * a devDependency) and runs the requested command against it with DATABASE_URL
 * set — the same contract as the CI `server-postgres` job. Usage:
 *   node scripts/run-with-pg.mjs npm run test:pg
 */
import { spawnSync } from "node:child_process";
import { openSync, closeSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const BIN = join(root, "node_modules", "@embedded-postgres", "linux-x64", "native", "bin");
const dataDir = "/tmp/teka-embedded-pg";
const port = 55432;
const LOG = "/tmp/teka-embedded-pg.log";

rmSync(dataDir, { recursive: true, force: true });

const pwFile = "/tmp/teka-pg-pwfile";
writeFileSync(pwFile, "teka_local\n");

const init = spawnSync(join(BIN, "initdb"), [
  "-D", dataDir, "-U", "teka", "--pwfile=" + pwFile, "-E", "UTF8", "-A", "scram-sha-256",
], { stdio: ["ignore", "ignore", "inherit"] });
if (init.status !== 0) {
  console.error("initdb failed");
  process.exit(1);
}

closeSync(openSync(LOG, "a"));
const start = spawnSync(join(BIN, "pg_ctl"), [
  "-D", dataDir, "-l", LOG, "-o", `-p ${port} -c listen_addresses=127.0.0.1`, "start",
], { stdio: "inherit" });
if (start.status !== 0) {
  console.error("pg_ctl start failed — see " + LOG);
  process.exit(1);
}

// wait for readiness — TCP probe (pg_isready is not shipped in the slim bundle)
import net from "node:net";
let ready = false;
for (let i = 0; i < 80 && !ready; i++) {
  ready = await new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("error", () => resolve(false));
    setTimeout(() => { socket.destroy(); resolve(false); }, 400);
  });
  if (!ready) await new Promise((r) => setTimeout(r, 250));
}
if (!ready) {
  console.error("postgres never became ready");
  process.exit(1);
}

// create the test database via pg (createdb/psql are not shipped in the slim bundle)
const pgModule = await import("pg");
const Client = pgModule.Client ?? pgModule.default?.Client;
const admin = new Client({ connectionString: `postgres://teka:teka_local@127.0.0.1:${port}/postgres` });
await admin.connect();
await admin.query("CREATE DATABASE teka_local");
await admin.end();

const url = `postgres://teka:teka_local@127.0.0.1:${port}/teka_local`;
const args = process.argv.slice(2);
const cmd = args[0] ?? "npm";
const cmdArgs = args.slice(1).length ? args.slice(1) : ["run", "test:pg"];
const result = spawnSync(cmd, cmdArgs, {
  stdio: "inherit",
  cwd: root,
  env: { ...process.env, DATABASE_URL: url },
});

spawnSync(join(BIN, "pg_ctl"), ["-D", dataDir, "stop"], { stdio: "ignore" });
process.exit(result.status ?? 1);
