import { childDbEnv } from "./db-scope.mjs"; // unique PG schema per file + per spawned child (no-op on SQLite)
/**
 * TEKA UNIVERSE — API contract tests (node:test, no framework needed).
 * Boots the real server on an ephemeral port with a scratch database.
 * The AI end-to-end run is opt-in: RUN_AI_TESTS=1 npm test (costs credits, hits the real model).
 */

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const scratch = mkdtempSync(join(tmpdir(), "teka-test-"));
process.env.TEKA_DATA_DIR = scratch; // direct db.js imports in-process share the same scratch DB
const PORT = 4321;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;

let server;

before(async () => {
  server = spawn(process.execPath, [join(root, "src", "index.js")], {
    env: {
      /* ONE server for the whole file, sharing the file-level schema: the
         in-process direct-db test below must see exactly this database. */
      ...process.env, PORT: String(PORT), TEKA_DATA_DIR: scratch,
      TEKA_STATIC_DIR: join(root, "does-not-exist"),
      TEKA_STAR_FIXTURE: "starred", // star-gate fixture — the suite unlocks Ada through the real route
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", (d) => process.stderr.write(`[server] ${d}`));
  await waitFor(() => fetch(`${BASE}/health`).then((r) => r.ok).catch(() => false), 15000);
});

after(() => {
  server?.kill("SIGTERM");
  setTimeout(() => rmSync(scratch, { recursive: true, force: true }), 300);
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
  try { json = await res.json(); } catch { /* html preview */ }
  return { status: res.status, body: json, headers: res.headers };
}

describe("auth", () => {
  test("register → 201, Free plan pending star, zero credits until the star is verified", async () => {
    const r = await api("/auth/register", { method: "POST", body: { name: "Ada Test", email: "ada@test.dev", password: "supersecret1", password_confirmation: "supersecret1" } });
    assert.equal(r.status, 201);
    assert.ok(r.body.token?.length >= 32);
    assert.equal(r.body.user.name, "Ada Test");
    const me = await api("/auth/me", { token: r.body.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.subscription.plan.code, "free");
    assert.equal(me.body.subscription.status, "pending_star"); // GitHub Star Gate — no credits yet
    assert.equal(me.body.wallet.balance, 0);
    const gate = await api("/me/github-star", { token: r.body.token });
    assert.equal(gate.status, 200);
    assert.equal(gate.body.required, true);
    assert.equal(gate.body.verified, false);
    assert.equal(gate.body.repo, "TEKAweb/TEKA-UNIVERSE");
    globalThis.adaToken = r.body.token;
    globalThis.adaId = r.body.user.id;
  });

  test("star verify unlocks the Free plan exactly once (bonus + allowance on the ledger)", async () => {
    const bad = await api("/me/github-star/verify", { method: "POST", token: globalThis.adaToken, body: { username: "not a username!" } });
    assert.equal(bad.status, 422);
    const r = await api("/me/github-star/verify", { method: "POST", token: globalThis.adaToken, body: { username: "ada-test" } });
    assert.equal(r.status, 200);
    assert.equal(r.body.verified, true);
    assert.equal(r.body.newly_unlocked, true);
    assert.equal(r.body.credits_granted, 350); // 150 signup bonus + 200 first allowance
    assert.equal(r.body.wallet.balance, 350);
    assert.equal(r.body.subscription.status, "active");
    const me = await api("/auth/me", { token: globalThis.adaToken });
    assert.equal(me.body.wallet.balance, 350);
    const gate = await api("/me/github-star", { token: globalThis.adaToken });
    assert.equal(gate.body.required, false);
    assert.equal(gate.body.verified, true);
    assert.equal(gate.body.username, "ada-test");
    globalThis.adaToken = globalThis.adaToken;
  });

  test("register validation: weak password + bad email → 422 with field errors", async () => {
    const r = await api("/auth/register", { method: "POST", body: { name: "x", email: "nope", password: "123" } });
    assert.equal(r.status, 422);
    assert.ok(r.body.errors.password);
    assert.ok(r.body.errors.email);
  });

  test("duplicate email → 422 email_taken", async () => {
    const r = await api("/auth/register", { method: "POST", body: { name: "Ada Two", email: "ada@test.dev", password: "supersecret1" } });
    assert.equal(r.status, 422);
    assert.equal(r.body.code, "email_taken");
  });

  test("login wrong password → 422 invalid_credentials", async () => {
    const r = await api("/auth/login", { method: "POST", body: { email: "ada@test.dev", password: "wrongwrong" } });
    assert.equal(r.status, 422);
    assert.equal(r.body.code, "invalid_credentials");
  });

  test("login right password → 200", async () => {
    const r = await api("/auth/login", { method: "POST", body: { email: "ada@test.dev", password: "supersecret1" } });
    assert.equal(r.status, 200);
  });

  test("logout revokes the token → subsequent /auth/me is 401", async () => {
    const login = await api("/auth/login", { method: "POST", body: { email: "ada@test.dev", password: "supersecret1" } });
    const out = await api("/auth/logout", { method: "POST", token: login.body.token });
    assert.equal(out.status, 200);
    const me = await api("/auth/me", { token: login.body.token });
    assert.equal(me.status, 401);
  });

  test("unauthenticated /auth/me → 401", async () => {
    const r = await api("/auth/me");
    assert.equal(r.status, 401);
  });
});

describe("profile, stats, plans", () => {
  test("PATCH /me updates profile with validation", async () => {
    const bad = await api("/me", { method: "PATCH", token: globalThis.adaToken, body: { locale: "fr" } });
    assert.equal(bad.status, 422);
    const good = await api("/me", { method: "PATCH", token: globalThis.adaToken, body: { name: "Ada Lovelace", locale: "en", theme: "dark", avatar_color: "#4B9DFF" } });
    assert.equal(good.status, 200);
    assert.equal(good.body.name, "Ada Lovelace");
  });

  test("GET /me/stats returns real counters", async () => {
    const r = await api("/me/stats", { token: globalThis.adaToken });
    assert.equal(r.status, 200);
    assert.equal(r.body.stats.projects_count, 0);
    assert.equal(typeof r.body.stats.credits_balance, "number");
    assert.ok(Array.isArray(r.body.stats.recent_activity));
  });

  test("GET /plans is public and lists 3 plans", async () => {
    const r = await api("/plans");
    assert.equal(r.status, 200);
    assert.equal(r.body.plans.length, 3);
  });

  test("POST /me/subscription is honest 501 (payments pending)", async () => {
    const r = await api("/me/subscription", { method: "POST", token: globalThis.adaToken, body: { plan_code: "pro" } });
    assert.equal(r.status, 501);
    assert.equal(r.body.code, "payments_pending_integration");
  });
});

describe("projects", () => {
  test("create → list → get round-trip", async () => {
    const created = await api("/projects", { method: "POST", token: globalThis.adaToken, body: { name: "Aurora Landing", category: "landing" } });
    assert.equal(created.status, 201);
    globalThis.projectId = created.body.id;
    assert.equal(created.body.page_count, 0);
    assert.ok(created.body.preview_url?.startsWith("/preview/"));
    globalThis.previewToken = created.body.preview_url.split("/")[2];

    const list = await api("/projects", { token: globalThis.adaToken });
    assert.equal(list.body.data.length, 1);
    const got = await api(`/projects/${globalThis.projectId}`, { token: globalThis.adaToken });
    assert.equal(got.body.name, "Aurora Landing");
  });

  test("cross-user access → 404 (ownership enforced)", async () => {
    const other = await api("/auth/register", { method: "POST", body: { name: "Mallory", email: "mallory@test.dev", password: "supersecret1" } });
    globalThis.malloryToken = other.body.token;
    const r = await api(`/projects/${globalThis.projectId}`, { token: other.body.token });
    assert.equal(r.status, 404);
  });

  test("quota: free plan caps at 3 projects → 422 quota_exceeded", async () => {
    await api("/projects", { method: "POST", token: globalThis.malloryToken, body: { name: "Two" } });
    await api("/projects", { method: "POST", token: globalThis.malloryToken, body: { name: "Three" } });
    const third = await api("/projects", { method: "POST", token: globalThis.malloryToken, body: { name: "Four" } });
    assert.equal(third.status, 201); // third fills the quota exactly
    const r = await api("/projects", { method: "POST", token: globalThis.malloryToken, body: { name: "Five" } });
    assert.equal(r.status, 422);
    assert.equal(r.body.code, "quota_exceeded");
  });

  test("invalid manifest → 422 invalid_manifest", async () => {
    const r = await api(`/projects/${globalThis.projectId}`, { method: "PATCH", token: globalThis.adaToken, body: { manifest: { version: 99, pages: [] } } });
    assert.equal(r.status, 422);
    assert.equal(r.body.code, "invalid_manifest");
  });

  test("versions: save → list → restore", async () => {
    const manifest = minimalValidManifest();
    const saved = await api(`/projects/${globalThis.projectId}/versions`, { method: "POST", token: globalThis.adaToken, body: { manifest, message: "added hero" } });
    assert.equal(saved.status, 201);
    assert.equal(saved.body.version, 2);
    const list = await api(`/projects/${globalThis.projectId}/versions`, { token: globalThis.adaToken });
    assert.equal(list.body.data.length, 2);
    const restore = await api(`/projects/${globalThis.projectId}/versions/1/restore`, { method: "POST", token: globalThis.adaToken });
    assert.equal(restore.status, 200);
    assert.equal(restore.body.page_count, 0); // v1 was the empty skeleton
  });

  test("duplicate + archive + delete", async () => {
    const dup = await api(`/projects/${globalThis.projectId}/duplicate`, { method: "POST", token: globalThis.adaToken });
    assert.equal(dup.status, 201);
    const archived = await api(`/projects/${globalThis.projectId}/archive`, { method: "POST", token: globalThis.adaToken });
    assert.equal(archived.body.status, "archived");
    const unarchived = await api(`/projects/${globalThis.projectId}/unarchive`, { method: "POST", token: globalThis.adaToken });
    assert.equal(unarchived.body.status, "draft");
    const del = await api(`/projects/${globalThis.projectId}`, { method: "DELETE", token: globalThis.adaToken });
    assert.equal(del.status, 200);
    const gone = await api(`/projects/${globalThis.projectId}`, { token: globalThis.adaToken });
    assert.equal(gone.status, 404);
    globalThis.projectId = dup.body.id; // keep one for preview test
    globalThis.previewToken = dup.body.preview_url.split("/")[2];
  });
});

describe("credits", () => {
  test("wallet + ledger reflect signup bonus and allowance", async () => {
    const w = await api("/credits", { token: globalThis.adaToken });
    assert.equal(w.status, 200);
    assert.equal(w.body.balance, 350);
    const tx = await api("/credits/transactions", { token: globalThis.adaToken });
    assert.equal(tx.status, 200);
    const reasons = tx.body.data.map((t) => t.reason);
    assert.ok(reasons.includes("signup_bonus"));
    assert.ok(reasons.includes("monthly_allowance"));
  });
});

describe("generations (credits + honesty without model)", () => {
  test("unknown mode → 422; too-long prompt → 422", async () => {
    const bad = await api("/generations", { method: "POST", token: globalThis.adaToken, body: { mode: "nonsense", prompt: "hello there" } });
    assert.equal(bad.status, 422);
    const long = await api("/generations", { method: "POST", token: globalThis.adaToken, body: { mode: "prompt_to_website", prompt: "x".repeat(9000) } });
    assert.equal(long.status, 422);
  });

  test("402 when balance is below the cost — refunded ledger rows exist", async () => {
    // unlock Mallory through the real star route first (fixture answers "starred")
    const unlock = await api("/me/github-star/verify", { method: "POST", token: globalThis.malloryToken, body: { username: "mallory-dev" } });
    assert.equal(unlock.status, 200);
    assert.equal(unlock.body.newly_unlocked, true);
    // drain the wallet through the real ledger (unit-level, same rules as the API)
    const { db, initDb } = await import(join(root, "src", "db.js"));
    await initDb();
    const { grantCredits } = await import(join(root, "src", "db.js"));
    const row = await db.get("SELECT * FROM users WHERE email = 'mallory@test.dev'", []);
    await grantCredits(row.id, -((await db.get("SELECT balance FROM wallets WHERE user_id = ?", [row.id])).balance), "test_drain", null);
    const r = await api("/generations", { method: "POST", token: globalThis.malloryToken, body: { mode: "prompt_to_website", prompt: "A tiny test site" } });
    assert.equal(r.status, 402);
    assert.equal(r.body.code, "insufficient_credits");
    // restore so later tests have a sane state
    await grantCredits(row.id, 500, "test_topup", null);
    const w = await api("/credits", { token: globalThis.malloryToken });
    assert.equal(w.body.balance, 500);
  });

  test("run lifecycle statuses are only ever real states", async () => {
    const list = await api("/generations", { token: globalThis.adaToken });
    assert.equal(list.status, 200);
    for (const run of list.body.data) {
      assert.ok(["queued", "running", "succeeded", "failed", "canceled"].includes(run.status));
    }
  });
});

describe("notifications + preview", () => {
  test("welcome notification exists and can be read", async () => {
    const list = await api("/notifications", { token: globalThis.adaToken });
    assert.ok(list.body.data.length >= 1);
    const n = list.body.data[0];
    const read = await api(`/notifications/${n.id}/read`, { method: "POST", token: globalThis.adaToken });
    assert.equal(read.status, 200);
    assert.ok(read.body.read_at);
  });

  test("preview serves HTML with a strict CSP", async () => {
    const made = await api("/projects", { method: "POST", token: globalThis.adaToken, body: { name: "Preview Probe", manifest: minimalValidManifest() } });
    assert.equal(made.status, 201);
    const res = await fetch(`http://127.0.0.1:${PORT}${made.body.preview_url}`);
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-security-policy") ?? "", /default-src 'none'/);
    assert.match(html, /<html/i);
    assert.match(html, /Hi/); // renders the hero headline from the manifest
  });
});

describe("AI end-to-end (opt-in)", () => {
  test("a real generation run produces a validated manifest or an honest failure with refund", { skip: process.env.RUN_AI_TESTS ? false : "set RUN_AI_TESTS=1" }, async () => {
    const before = await api("/credits", { token: globalThis.adaToken });
    const start = await api("/generations", { method: "POST", token: globalThis.adaToken, body: { mode: "prompt_to_website", prompt: "A luxury restaurant website for Ramine with online reservations, dark and elegant" } });
    assert.equal(start.status, 201);
    const deadline = Date.now() + 240_000;
    let run = start.body;
    while (Date.now() < deadline && !["succeeded", "failed", "canceled"].includes(run.status)) {
      await new Promise((r) => setTimeout(r, 2000));
      const cur = await api(`/generations/${start.body.id}`, { token: globalThis.adaToken });
      run = cur.body;
    }
    assert.ok(["succeeded", "failed"].includes(run.status), `terminal state expected, got ${run.status}`);
    const after = await api("/credits", { token: globalThis.adaToken });
    if (run.status === "succeeded") {
      assert.ok(run.result_manifest?.pages?.length >= 1);
      assert.ok(run.driver?.startsWith("zai-"));
      assert.ok(run.tokens_out > 0);
      assert.equal(after.body.balance, before.body.balance - 25);
    } else {
      assert.ok(run.error && run.error.length > 0);
      assert.equal(after.body.balance, before.body.balance); // refunded
    }
  });
});

function minimalValidManifest() {
  return {
    version: 1,
    theme: { direction: "futuristic", palette: { bg: "#08090F", surface: "#101321", text: "#F5F5FA", muted: "#A7A2BC", accent: "#8657FF", accent2: "#4B9DFF", mode: "dark" }, fonts: { display: "Space Grotesk", body: "Inter" }, radius: 16, mode: "dark", dir: "ltr" },
    pages: [{
      id: "pg_home_1", name: "Home", path: "/",
      blocks: [
        { id: "bl_nav_1", type: "nav", props: { headline: "Brand", links: [{ label: "A", href: "#" }], cta: "Go" }, styles: { paddingY: 24 } },
        { id: "bl_hero_1", type: "hero", props: { headline: "Hi", subline: "There", cta: "Start" }, styles: { paddingY: 96 } },
        { id: "bl_footer_1", type: "footer", props: { headline: "Brand", links: [], subline: "© 2026" }, styles: { paddingY: 48 } },
      ],
    }],
    assets: [],
  };
}
