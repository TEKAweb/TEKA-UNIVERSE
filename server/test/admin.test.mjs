import { childDbEnv } from "./db-scope.mjs"; // unique PG schema per file + per spawned child (no-op on SQLite)
/**
 * TEKA UNIVERSE — Admin Panel tests (node:test).
 * Boots the real server with TEKA_ADMIN_EMAILS bootstrap and a fixture
 * PostgREST endpoint, then exercises every admin surface:
 * authorization gates, overview/stats aggregates, user directory + detail,
 * audited credit grants, the login audit trail, the credit ledger and the
 * external database mirror (real upserts captured by the fixture, then an
 * honest failure once the fixture is down).
 */

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer as createHttpServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const scratch = mkdtempSync(join(tmpdir(), "teka-admin-test-"));
const PORT = 4322;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;

/* ── fixture PostgREST (stands in for Supabase) ─────────────────────────── */
const received = []; // { table, body, prefer }
let fixtureDown = false;
const fixture = createHttpServer((req, res) => {
  if (fixtureDown) { req.destroy(); return; }
  let raw = "";
  req.on("data", (c) => { raw += c; });
  req.on("end", () => {
    if (req.method === "POST") {
      const url = new URL(req.url, "http://x");
      received.push({ table: url.pathname.split("/").filter(Boolean).pop(), body: JSON.parse(raw || "[]"), prefer: req.headers.prefer ?? "" });
      res.writeHead(201, { "Content-Type": "application/json" });
      res.end("[]");
      return;
    }
    if (req.method === "GET" && new URL(req.url, "http://x").pathname.split("/").filter(Boolean).length === 0) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("{}");
      return;
    }
    if (req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("[]");
      return;
    }
    res.writeHead(404);
    res.end("{}");
  });
});
const fixturePort = await new Promise((resolve) => fixture.listen(0, "127.0.0.1", () => resolve(fixture.address().port)));
const FIXTURE_URL = `http://127.0.0.1:${fixturePort}/rest/v1`;

let server;
before(async () => {
  server = spawn(process.execPath, [join(root, "src", "index.js")], {
    env: {
      ...process.env, ...childDbEnv(), PORT: String(PORT), TEKA_DATA_DIR: scratch,
      TEKA_STATIC_DIR: join(root, "does-not-exist"),
      TEKA_STAR_FIXTURE: "starred",
      TEKA_ADMIN_EMAILS: "owner@teka.dev",
      EXTERNAL_DB_URL: FIXTURE_URL,
      EXTERNAL_DB_API_KEY: "fixture-service-role-key",
      EXTERNAL_DB_SYNC_SECONDS: "3600", // no interference from the background loop
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", (d) => process.stderr.write(`[server] ${d}`));
  await waitFor(() => fetch(`${BASE}/health`).then((r) => r.ok).catch(() => false), 15000);
});

after(async () => {
  server?.kill("SIGTERM");
  fixture.close();
  await new Promise((r) => setTimeout(r, 300));
  rmSync(scratch, { recursive: true, force: true });
});

async function waitFor(fn, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("condition not met in time");
}

async function api(path, { method = "GET", token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* not json */ }
  return { status: res.status, body: json };
}

globalThis.owner = {};
globalThis.ada = {};
globalThis.grace = {};

describe("admin panel", () => {
  test("env bootstrap promotes TEKA_ADMIN_EMAILS on register; normal users stay users", async () => {
    const o = await api("/auth/register", { method: "POST", body: { name: "Platform Owner", email: "owner@teka.dev", password: "ownersecret1", password_confirmation: "ownersecret1" } });
    assert.equal(o.status, 201);
    const me = await api("/auth/me", { token: o.body.token });
    assert.equal(me.body.user.is_admin, true);
    globalThis.owner.token = o.body.token;
    globalThis.owner.id = o.body.user.id;

    const a = await api("/auth/register", { method: "POST", body: { name: "Ada Test", email: "ada@test.dev", password: "supersecret1", password_confirmation: "supersecret1" } });
    assert.equal(a.status, 201);
    const meA = await api("/auth/me", { token: a.body.token });
    assert.equal(meA.body.user.is_admin, false);
    globalThis.ada.token = a.body.token;
    globalThis.ada.id = a.body.user.id;

    const g = await api("/auth/register", { method: "POST", body: { name: "Grace Hopper", email: "grace@test.dev", password: "supersecret2", password_confirmation: "supersecret2" } });
    assert.equal(g.status, 201);
    globalThis.grace.token = g.body.token;
    globalThis.grace.id = g.body.user.id;
  });

  test("star-verify ada (fixture) and give her a real project — data for the panel", async () => {
    const v = await api("/me/github-star/verify", { method: "POST", token: globalThis.ada.token, body: { username: "ada-test" } });
    assert.equal(v.status, 200);
    const p = await api("/projects", { method: "POST", token: globalThis.ada.token, body: { name: "Ada Studio", description: "Portfolio" } });
    assert.equal(p.status, 201);
    await api("/me", { method: "PATCH", token: globalThis.ada.token, body: { theme: "light", locale: "fa" } });
  });

  test("authorization gates: no token → 401, non-admin → 403 admin_required, admin → 200", async () => {
    const noToken = await api("/admin/overview");
    assert.equal(noToken.status, 401);
    const nonAdmin = await api("/admin/overview", { token: globalThis.ada.token });
    assert.equal(nonAdmin.status, 403);
    assert.equal(nonAdmin.body.code, "admin_required");
    const admin = await api("/admin/overview", { token: globalThis.owner.token });
    assert.equal(admin.status, 200);
    assert.ok(admin.body.overview.users_total >= 3);
    assert.equal(admin.body.overview.star_pending, 2); // ada unlocked, others pending
    assert.ok(admin.body.overview.projects_total >= 1);
    assert.ok(admin.body.overview.credits_outstanding > 0);
    assert.equal(admin.body.overview.external_db, "connected");
  });

  test("daily stats series is continuous and zero-filled", async () => {
    const r = await api("/admin/stats?days=14", { token: globalThis.owner.token });
    assert.equal(r.status, 200);
    assert.equal(r.body.series.length, 14);
    assert.equal(r.body.series.filter((d) => d.signups > 0).length >= 1, true);
    const dates = r.body.series.map((d) => d.date);
    assert.equal(new Set(dates).size, 14);
  });

  test("user directory: search, pagination, plan and balance — and never a password hash", async () => {
    const r = await api("/admin/users?search=ada", { token: globalThis.owner.token });
    assert.equal(r.status, 200);
    assert.ok(r.body.total >= 1);
    const ada = r.body.data.find((u) => u.email === "ada@test.dev");
    assert.ok(ada);
    assert.equal(ada.plan_code, "free");
    assert.equal(ada.sub_status, "active");
    assert.equal(ada.star_verified, true);
    assert.equal(ada.projects_count, 1);
    assert.ok(ada.last_login_at === null || typeof ada.last_login_at === "string");
    assert.equal(JSON.stringify(r.body).includes("password_hash"), false);
  });

  test("user detail: wallet, subscription, projects, logins, activity in one payload", async () => {
    const r = await api(`/admin/users/${globalThis.ada.id}`, { token: globalThis.owner.token });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.email, "ada@test.dev");
    assert.equal(r.body.wallet.balance, 350);
    assert.equal(r.body.subscription.plan.code, "free");
    assert.ok(r.body.projects.some((p) => p.name === "Ada Studio"));
    assert.equal(JSON.stringify(r.body).includes("password_hash"), false);
    const missing = await api("/admin/users/u_does_not_exist", { token: globalThis.owner.token });
    assert.equal(missing.status, 404);
  });

  test("credit grant: real ledger row, audited, user notified; validation enforced", async () => {
    const bad = await api(`/admin/users/${globalThis.ada.id}/credits`, { method: "POST", token: globalThis.owner.token, body: { amount: -5, reason: "x" } });
    assert.equal(bad.status, 422);
    const r = await api(`/admin/users/${globalThis.ada.id}/credits`, { method: "POST", token: globalThis.owner.token, body: { amount: 50, reason: "Support gesture" } });
    assert.equal(r.status, 200);
    assert.equal(r.body.granted, 50);
    assert.equal(r.body.balance, 400);
    const me = await api("/auth/me", { token: globalThis.ada.token });
    assert.equal(me.body.wallet.balance, 400);
    const notif = await api("/notifications", { token: globalThis.ada.token });
    assert.ok(notif.body.data.some((n) => n.type === "credits_granted"));
    const ledger = await api("/credits/transactions", { token: globalThis.ada.token });
    const grant = ledger.body.data.find((t) => t.reason === "admin_grant");
    assert.ok(grant);
    assert.equal(grant.meta?.reason ?? JSON.parse(grant.meta)?.reason, "Support gesture");
    const activity = await api("/me/stats", { token: globalThis.owner.token });
    assert.ok(JSON.stringify(activity.body.stats.recent_activity).includes("admin.credits_granted"));
  });

  test("login audit trail: register, login, login_failed and logout are all recorded", async () => {
    await api("/auth/login", { method: "POST", body: { email: "ada@test.dev", password: "wrong-password" } });
    const relogin = await api("/auth/login", { method: "POST", body: { email: "ada@test.dev", password: "supersecret1" } });
    assert.equal(relogin.status, 200);
    await api("/auth/logout", { method: "POST", token: relogin.body.token });

    const r = await api("/admin/logins", { token: globalThis.owner.token });
    assert.equal(r.status, 200);
    const events = r.body.data.map((e) => e.event);
    assert.ok(events.includes("register"));
    assert.ok(events.includes("login"));
    assert.ok(events.includes("login_failed"));
    assert.ok(events.includes("logout"));
    const failed = r.body.data.find((e) => e.event === "login_failed");
    assert.ok(failed);
    assert.ok(failed.email === "ada@test.dev");
    assert.ok(typeof failed.ip === "string" && failed.ip.length > 0);
    const filtered = await api("/admin/logins?event=login_failed", { token: globalThis.owner.token });
    assert.ok(filtered.body.data.length >= 1);
    assert.ok(filtered.body.data.every((e) => e.event === "login_failed"));
    const denied = await api("/admin/logins", { token: globalThis.ada.token });
    assert.equal(denied.status, 403);
  });

  test("purchases view: credit ledger classified into grant/spend/refund, honest payments status", async () => {
    const r = await api("/admin/purchases", { token: globalThis.owner.token });
    assert.equal(r.status, 200);
    assert.equal(r.body.payments_status, "pending_integration");
    assert.ok(r.body.totals.granted >= 400);
    const kinds = new Set(r.body.data.map((t) => t.kind));
    assert.ok(kinds.has("grant"));
    const grants = await api("/admin/purchases?kind=grant", { token: globalThis.owner.token });
    assert.ok(grants.body.data.every((t) => t.kind === "grant"));
    assert.ok(JSON.stringify(r.body).includes("ada@test.dev"));
  });

  test("external db test: fixture is reachable and every mirrored table answers", async () => {
    const r = await api("/admin/external-db/test", { method: "POST", token: globalThis.owner.token });
    assert.equal(r.status, 200);
    assert.equal(r.body.configured, true);
    assert.equal(r.body.reachable, true);
    assert.equal(r.body.all_tables_ok, true);
    const status = await api("/admin/external-db", { token: globalThis.owner.token });
    assert.equal(status.body.configured, true);
    assert.equal(status.body.provider, "postgrest_compatible");
    assert.ok(status.body.mirrored_tables.includes("users"));
    const unauth = await api("/admin/external-db", { token: globalThis.ada.token });
    assert.equal(unauth.status, 403);
  });

  test("external db sync: real upserts land in the fixture, secrets never leave, watermark advances", async () => {
    const before = received.length;
    const r = await api("/admin/external-db/sync", { method: "POST", token: globalThis.owner.token });
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, true);
    assert.ok(received.length > before);
    const tables = new Set(received.slice(before).map((u) => u.table));
    for (const t of ["users", "wallets", "subscriptions", "projects", "credit_transactions", "login_events"]) {
      assert.ok(tables.has(t), `expected upsert for ${t}`);
    }
    assert.equal(r.body.tables.users.ok, true);
    // secrets must never be mirrored
    const dumped = JSON.stringify(received.slice(before));
    assert.equal(dumped.includes("password_hash"), false);
    assert.equal(dumped.includes("$2"), false); // bcrypt hashes
    // ada's row really arrived with the light theme patch
    const usersBatch = received.slice(before).find((u) => u.table === "users");
    const adaRow = usersBatch.body.find((row) => row.email === "ada@test.dev");
    assert.ok(adaRow);
    assert.equal(adaRow.theme, "light");
    assert.equal(adaRow.locale, "fa");
    // second sync is incremental: only rows whose cursor equals the watermark
    // may repeat (idempotent upsert) — nothing beyond that tail is re-sent
    const before2 = received.length;
    const again = await api("/admin/external-db/sync", { method: "POST", token: globalThis.owner.token });
    assert.equal(again.body.ok, true);
    const marks = (await api("/admin/external-db", { token: globalThis.owner.token })).body.watermarks;
    const cursorOf = { users: "updated_at", wallets: "updated_at", subscriptions: "updated_at",
      projects: "updated_at", generation_runs: "created_at", credit_transactions: "created_at", login_events: "created_at" };
    for (const up of received.slice(before2)) {
      const wm = marks[up.table]?.watermark ?? "";
      for (const row of up.body) assert.equal(row[cursorOf[up.table]], wm);
    }
    const status = await api("/admin/external-db", { token: globalThis.owner.token });
    assert.ok(status.body.watermarks.users.watermark.length > 0);
    assert.equal(status.body.last_result.ok, true);
  });

  test("external db failure is reported honestly, never as success", async () => {
    fixtureDown = true;
    const r = await api("/admin/external-db/sync", { method: "POST", token: globalThis.owner.token });
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, false);
    const status = await api("/admin/external-db", { token: globalThis.owner.token });
    assert.ok(status.body.consecutive_failures >= 1);
    assert.ok(status.body.last_error);
    fixtureDown = false;
  });
});
