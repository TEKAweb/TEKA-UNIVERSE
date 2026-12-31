/**
 * TEKA UNIVERSE — database acceptance suite (P0: persistence reliability).
 *
 * Proves the ten persistence guarantees on BOTH engines — SQLite by default,
 * PostgreSQL when DATABASE_URL is set (CI `server-postgres` job, or locally
 * `node scripts/run-with-pg.mjs npm run test:pg`):
 *
 *   1  a new user can register
 *   2  the user is still in the database after the backend restarts
 *   3  login works with the registered account after the restart
 *   4  the session issued before the restart is still valid (refresh-safe)
 *   5  user A cannot reach user B's project (read, write, delete, versions)
 *   6  a project created before the restart survives it
 *   7  project updates persist across the restart
 *   8  concurrent credit charges stay consistent (wallet === ledger sum)
 *   9  failed / impossible transactions never produce a wrong balance
 *  10  a database outage answers controlled 503s — never 500s, never lies
 *
 * plus two production invariants:
 *  ·  production refuses an ephemeral (temporary-file) store unless the
 *     operator opts in — no silent fallback to an empty database
 *  ·  two instances cold-booting against the same empty PostgreSQL schema
 *     both come up: migrations are serialized by an advisory lock
 *
 * Every HTTP check talks to the real server process; the restart tests boot
 * a second process against the SAME store (same SQLite directory / same
 * PostgreSQL schema) exactly like a redeploy.
 */

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";

import { childDbEnv } from "./db-scope.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const IS_PG = /^(postgres|postgresql):\/\//.test(process.env.DATABASE_URL ?? "");

/* in-process store for ledger pins */
process.env.TEKA_DATA_DIR = process.env.TEKA_DATA_DIR ?? mkdtempSync(join(tmpdir(), "teka-accept-"));
process.env.TEKA_LOCAL_ONLY = "1";
const store = await import("../src/store.js");
const { initDb, createAccount, grantCredits, chargeCredits, reconcileWallet, withTransaction, db } = await import("../src/db.js");

/* ────────────────────────── HTTP harness ────────────────────────── */

async function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/** Boots the real server against `storeEnv` (a data dir or a schema). */
async function bootServer(storeEnv, extraEnv = {}) {
  const PORT = await freePort();
  const BASE = `http://127.0.0.1:${PORT}/api/v1`;
  const child = spawn(process.execPath, [join(root, "src", "index.js")], {
    env: {
      ...process.env, ...storeEnv,
      PORT: String(PORT), TEKA_STATIC_DIR: join(root, "does-not-exist"),
      TEKA_STAR_FIXTURE: "starred", TEKA_LOCAL_ONLY: "1",
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (d) => { stderr += d.toString(); });
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`server exited early (${child.exitCode}): ${stderr.slice(-400)}`);
    if (await fetch(`${BASE}/health`).then((r) => r.ok).catch(() => false)) break;
    await new Promise((r) => setTimeout(r, 120));
  }
  let up = false;
  try { up = (await fetch(`${BASE}/health`)).ok; } catch { up = false; }
  if (!up) { child.kill("SIGKILL"); throw new Error(`server never became healthy: ${stderr.slice(-400)}`); }
  return {
    BASE, child,
    async stop() {
      child.kill("SIGTERM");
      await new Promise((r) => { child.once("exit", r); setTimeout(r, 4000); });
    },
  };
}

/** The store shared by every boot of one scenario: a scratch SQLite dir, or
 *  one dedicated PostgreSQL schema reused across "redeploys". */
function sharedStoreEnv() {
  if (IS_PG) return childDbEnv(); // same schema → same durable state
  return { DATABASE_URL: "", TEKA_DATA_DIR: mkdtempSync(join(tmpdir(), "teka-accept-store-")) };
}

async function api(BASE, path, { method = "GET", token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Accept": "application/json", "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* non-JSON */ }
  return { status: res.status, body: json, headers: res.headers, text: json === null ? await res.text() : null };
}

const PASSWORD = "correct-horse-battery";
async function registerUnlocked(BASE, email, name = "Acceptance User") {
  const r = await api(BASE, "/auth/register", { method: "POST", body: { name, email, password: PASSWORD } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const v = await api(BASE, "/me/github-star/verify", { method: "POST", token: r.body.token, body: { username: email.split("@")[0] } });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  return r.body.token;
}

const MANIFEST = {
  version: 1,
  theme: {
    direction: "minimal", mode: "dark", dir: "rtl", radius: 12,
    palette: { bg: "#0B0C10", surface: "#14161C", text: "#F4F4F6", muted: "#9A9DAB", accent: "#C9A24B", accent2: "#5B8DEF" },
    fonts: { display: "Vazirmatn", body: "Vazirmatn" },
  },
  pages: [{ id: "pg_home", name: "خانه", path: "/", blocks: [
    { id: "bl_hero", type: "hero", props: { headline: "سلام دنیا", subline: "اولین صفحه" }, styles: { paddingY: 64 } },
  ] }],
  assets: [],
};

/* ──────────────────── 1–7 · register, restart, isolate ──────────────────── */

describe("accounts and projects survive a backend restart", () => {
  const storeEnv = sharedStoreEnv();
  let first, second;
  let tokenA, tokenB, projectId;

  test("1 · a new user can register", async () => {
    first = await bootServer(storeEnv);
    const r = await api(first.BASE, "/auth/register", { method: "POST", body: { name: "Restart Tester", email: "restart@accept.teka", password: PASSWORD } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.user.email, "restart@accept.teka");
    assert.match(r.body.token, /^[a-f0-9]{64}$/);
    tokenA = r.body.token;
  });

  test("6 · a project created before the restart is stored", async () => {
    const created = await api(first.BASE, "/projects", { method: "POST", token: tokenA, body: { name: "پروژه‌ی پایدار", manifest: MANIFEST } });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    projectId = created.body.id;
  });

  test("7 · project updates are written before the restart", async () => {
    const patched = await api(first.BASE, `/projects/${projectId}`, { method: "PATCH", token: tokenA, body: { name: "نام جدید پس از ویرایش", description: "توضیح پایدار" } });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.name, "نام جدید پس از ویرایش");
  });

  test("5 · user B cannot read, modify, delete or version user A's project", async () => {
    tokenB = await registerUnlocked(first.BASE, "intruder@accept.teka", "Intruder");
    const attempts = [
      ["GET", `/projects/${projectId}`],
      ["PATCH", `/projects/${projectId}`, { name: "hijacked" }],
      ["DELETE", `/projects/${projectId}`],
      ["GET", `/projects/${projectId}/versions`],
      ["POST", `/projects/${projectId}/versions`, { manifest: MANIFEST }],
      ["POST", `/projects/${projectId}/publish`],
      ["POST", `/projects/${projectId}/duplicate`],
    ];
    for (const [method, path, body] of attempts) {
      const r = await api(first.BASE, path, { method, token: tokenB, body });
      assert.equal(r.status, 404, `${method} ${path} by another user must be 404, got ${r.status}`);
    }
    const listB = await api(first.BASE, "/projects", { token: tokenB });
    assert.equal(listB.body.data.some((p) => p.id === projectId), false, "A's project never appears in B's list");
    const intact = await api(first.BASE, `/projects/${projectId}`, { token: tokenA });
    assert.equal(intact.body.name, "نام جدید پس از ویرایش", "A's project is untouched");
  });

  test("the backend restarts against the same store (redeploy)", async () => {
    await first.stop();
    second = await bootServer(storeEnv);
  });

  test("2 · the user is still in the database after the restart", async () => {
    const again = await api(second.BASE, "/auth/register", { method: "POST", body: { name: "Restart Tester", email: "restart@accept.teka", password: PASSWORD } });
    assert.equal(again.status, 422);
    assert.equal(again.body.code, "email_taken", "the account row survived the restart");
  });

  test("3 · login works with the registered account after the restart", async () => {
    const login = await api(second.BASE, "/auth/login", { method: "POST", body: { email: "restart@accept.teka", password: PASSWORD } });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    assert.equal(login.body.user.email, "restart@accept.teka");
    const wrong = await api(second.BASE, "/auth/login", { method: "POST", body: { email: "restart@accept.teka", password: "not-the-password" } });
    assert.equal(wrong.status, 422);
  });

  test("4 · the session issued before the restart still restores the account", async () => {
    const me = await api(second.BASE, "/auth/me", { token: tokenA });
    assert.equal(me.status, 200, JSON.stringify(me.body));
    assert.equal(me.body.user.email, "restart@accept.teka");
    assert.ok(me.body.wallet, "the wallet row survived too");
  });

  test("6+7 · the project and its update survived the restart", async () => {
    const list = await api(second.BASE, "/projects", { token: tokenA });
    assert.equal(list.body.data.length, 1);
    const project = await api(second.BASE, `/projects/${projectId}`, { token: tokenA });
    assert.equal(project.status, 200);
    assert.equal(project.body.name, "نام جدید پس از ویرایش");
    assert.equal(project.body.description, "توضیح پایدار");
    assert.equal(project.body.page_count, 1);
  });

  test("logout revokes the session durably", async () => {
    const out = await api(second.BASE, "/auth/logout", { method: "POST", token: tokenA });
    assert.equal(out.status, 200);
    const me = await api(second.BASE, "/auth/me", { token: tokenA });
    assert.equal(me.status, 401, "a revoked token never authenticates again");
  });

  after(async () => {
    await first?.stop().catch(() => {});
    await second?.stop().catch(() => {});
  });
});

/* ──────────────────── 8–9 · ledger consistency ──────────────────── */

describe("credit ledger stays consistent under concurrency and failure", () => {
  let userId;

  before(async () => {
    await initDb();
    userId = await createAccount({ name: "Ledger", email: `ledger-${Date.now()}@accept.teka`, passwordHash: "x" });
    await grantCredits(userId, 350, "acceptance_topup");
  });

  test("8 · concurrent charges never overdraw and the wallet equals the ledger sum", async () => {
    const rounds = 20;
    const results = await Promise.all(Array.from({ length: rounds }, () => chargeCredits(userId, 100, "acceptance_charge")));
    const succeeded = results.filter((v) => v !== null).length;
    assert.equal(succeeded, 3, "350 credits can fund exactly three 100-credit charges, whatever the interleaving");
    const wallet = await db.get("SELECT balance FROM wallets WHERE user_id = ?", [userId]);
    assert.equal(Number(wallet.balance), 50);
    const report = await reconcileWallet(userId);
    assert.equal(report.consistent, true, `drift ${report.drift}`);
  });

  test("9 · an impossible charge changes nothing", async () => {
    const before = (await db.get("SELECT balance FROM wallets WHERE user_id = ?", [userId])).balance;
    const rowsBefore = Number((await db.get("SELECT COUNT(*) AS c FROM credit_transactions WHERE user_id = ?", [userId])).c);
    const outcome = await chargeCredits(userId, 1_000_000, "acceptance_greedy");
    assert.equal(outcome, null, "an unfundable charge is refused, not partially applied");
    assert.equal((await db.get("SELECT balance FROM wallets WHERE user_id = ?", [userId])).balance, before);
    assert.equal(Number((await db.get("SELECT COUNT(*) AS c FROM credit_transactions WHERE user_id = ?", [userId])).c), rowsBefore, "no ledger row for a refused charge");
  });

  test("9 · a transaction that fails midway rolls back every write", async () => {
    const before = (await db.get("SELECT balance FROM wallets WHERE user_id = ?", [userId])).balance;
    const rowsBefore = Number((await db.get("SELECT COUNT(*) AS c FROM credit_transactions WHERE user_id = ?", [userId])).c);
    await assert.rejects(
      withTransaction(async () => {
        await grantCredits(userId, 75, "acceptance_doomed");
        throw new Error("simulated failure after the first write");
      }),
      /simulated failure/,
    );
    assert.equal((await db.get("SELECT balance FROM wallets WHERE user_id = ?", [userId])).balance, before, "the grant inside the failed transaction was rolled back");
    assert.equal(Number((await db.get("SELECT COUNT(*) AS c FROM credit_transactions WHERE user_id = ?", [userId])).c), rowsBefore, "no orphan ledger row");
    assert.equal((await reconcileWallet(userId)).consistent, true);
  });

  test("9 · a retried charge with the same idempotency key is applied once", async () => {
    const key = `acceptance-retry:${userId}`;
    const [a, b, c] = await Promise.all([
      chargeCredits(userId, 10, "acceptance_retry", null, { idempotencyKey: key }),
      chargeCredits(userId, 10, "acceptance_retry", null, { idempotencyKey: key }),
      chargeCredits(userId, 10, "acceptance_retry", null, { idempotencyKey: key }),
    ]);
    assert.ok(a !== null && a === b && b === c, "every retry returns the one real post-charge balance");
    const rows = await db.all("SELECT id FROM credit_transactions WHERE idempotency_key = ?", [key]);
    assert.equal(rows.length, 1, "exactly one ledger row for three retries");
    assert.equal((await reconcileWallet(userId)).consistent, true);
  });
});

/* ──────────────────── 10 · outage → controlled 503 ──────────────────── */

describe("a database outage is answered honestly", () => {
  test("the store going away mid-flight yields retryable 503s, and it recovers", async () => {
    process.env.TEKA_STATIC_DIR = join(root, "does-not-exist");
    const { default: app, shutdownApp } = await import("../src/app.js");
    const server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const origin = `http://127.0.0.1:${server.address().port}`;
    try {
      assert.equal((await fetch(`${origin}/api/v1/plans`)).status, 200, "healthy before the outage");

      await store.closeStore(); // the database disappears under a running app

      const plans = await fetch(`${origin}/api/v1/plans`);
      assert.equal(plans.status, 503, "a data route answers 503, not 500");
      assert.equal(plans.headers.get("retry-after"), "5");
      const body = await plans.json();
      assert.equal(body.code, "database_unavailable");

      const ready = await fetch(`${origin}/api/v1/health/ready`);
      assert.equal(ready.status, 503);
      assert.equal((await ready.json()).database, "unreachable");
      assert.equal((await fetch(`${origin}/api/v1/health`)).status, 200, "liveness stays honest: the process is up");

      const login = await fetch(`${origin}/api/v1/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      assert.equal(login.status, 503);
      assert.equal((await login.json()).code, "database_unavailable", "auth never half-succeeds against a dead store");

      await initDb(); // the database comes back
      assert.equal((await fetch(`${origin}/api/v1/plans`)).status, 200, "requests succeed again after recovery");
    } finally {
      await shutdownApp(1_000).catch(() => {});
      await new Promise((r) => server.close(r));
      await initDb(); // leave the in-process store open for later suites
    }
  });

  test("10 · a backend whose database is unreachable at boot answers 503 store_unavailable (PostgreSQL)", { skip: !IS_PG }, async () => {
    const child = spawn(process.execPath, [join(root, "src", "index.js")], {
      env: { ...process.env, DATABASE_URL: "postgres://nobody:nothing@127.0.0.1:1/nowhere", PORT: "0", TEKA_STATIC_DIR: join(root, "does-not-exist") },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (d) => { stderr += d.toString(); });
    const code = await new Promise((r) => { child.once("exit", r); setTimeout(() => { child.kill("SIGKILL"); r(null); }, 20_000); });
    assert.notEqual(code, 0, "the long-running server refuses to listen without its database");
    assert.match(stderr, /refusing to listen/);
  });

  test("production refuses an ephemeral store unless the operator opts in", async () => {
    const script = `const s = await import(${JSON.stringify(join(root, "src", "store.js"))}); await s.initStore(); console.log(JSON.stringify({ engine: s.engine(), persistence: s.persistenceClass() }));`;
    const run = (env) => new Promise((r) => {
      const c = spawn(process.execPath, ["--input-type=module", "-e", script], {
        env: { ...process.env, NODE_ENV: "production", VERCEL: "1", DATABASE_URL: "", ...env },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let out = "", err = "";
      c.stdout.on("data", (d) => { out += d; }); c.stderr.on("data", (d) => { err += d; });
      c.once("exit", (code) => r({ code, out, err }));
    });
    const refused = await run({ TEKA_DATA_DIR: mkdtempSync(join(tmpdir(), "teka-ephemeral-")) });
    assert.notEqual(refused.code, 0, "production + serverless + SQLite must fail at boot");
    assert.match(refused.err, /database_not_configured|persistent database/);

    const optedIn = await run({ TEKA_DATA_DIR: mkdtempSync(join(tmpdir(), "teka-ephemeral-")), TEKA_ALLOW_EPHEMERAL_STORE: "1" });
    assert.equal(optedIn.code, 0, "explicit opt-in boots a demo store");
    const reported = JSON.parse(optedIn.out.trim().split("\n").at(-1));
    assert.equal(reported.persistence, "ephemeral");
    assert.match(optedIn.err, /EPHEMERAL/, "and warns that the data is not durable");
  });

  test("PostgreSQL connections verify TLS by default off-loopback and stay plaintext on loopback", { skip: IS_PG }, () => {
    const saved = process.env.DATABASE_URL;
    const cases = [
      ["postgres://u:p@ep-cool-pooler.eu-central-1.pg.neon.tech/db", "verify"],
      ["postgres://u:p@ep-cool-pooler.eu-central-1.pg.neon.tech/db?sslmode=require", "no-verify"],
      ["postgres://u:p@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?sslmode=verify-full", "verify"],
      ["postgres://u:p@127.0.0.1:55432/teka_local", "disable"],
    ];
    try {
      for (const [url, expected] of cases) {
        process.env.DATABASE_URL = url;
        assert.equal(store.resolveSslMode(), expected, url);
      }
    } finally {
      process.env.DATABASE_URL = saved;
    }
  });
});

/* ──────────────────── concurrent cold boots share one schema ──────────────────── */

describe("two instances cold-booting on the same empty PostgreSQL schema", { skip: !IS_PG }, () => {
  test("both come up and every migration is applied exactly once", async () => {
    const shared = childDbEnv(); // ONE schema for both instances
    const [a, b] = await Promise.all([bootServer(shared), bootServer(shared)]);
    try {
      for (const s of [a, b]) {
        const ready = await api(s.BASE, "/health/ready");
        assert.equal(ready.status, 200, JSON.stringify(ready.body));
        assert.equal(ready.body.store.migrations.pending, 0);
        assert.equal(ready.body.store.migrations.applied, ready.body.store.migrations.known);
      }
      /* both instances write through the same tables without conflicting */
      const ta = await registerUnlocked(a.BASE, "boot-a@accept.teka", "Boot A");
      const tb = await registerUnlocked(b.BASE, "boot-b@accept.teka", "Boot B");
      assert.equal((await api(a.BASE, "/auth/me", { token: tb })).status, 200, "a session created on B is valid on A: one database, one truth");
      assert.equal((await api(b.BASE, "/auth/me", { token: ta })).status, 200);
    } finally {
      await a.stop(); await b.stop();
    }
  });
});

after(async () => {
  await store.closeStore().catch(() => {});
});
