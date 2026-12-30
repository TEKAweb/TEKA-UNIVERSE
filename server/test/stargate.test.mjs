import { childDbEnv } from "./db-scope.mjs"; // unique PG schema per file + per spawned child (no-op on SQLite)
/**
 * TEKA UNIVERSE — GitHub Star Gate tests.
 * Boots real servers on ephemeral ports with TEKA_STAR_FIXTURE verdicts
 * (starred | not_starred | unreachable) so every branch of the gate is
 * exercised through the real HTTP routes without touching api.github.com.
 * The fixture seam is test-only; production always performs the real call.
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

function boot(fixture) {
  const scratch = mkdtempSync(join(tmpdir(), `teka-star-${fixture}-`));
  const PORT = 4400 + Math.floor(Math.random() * 400);
  const BASE = `http://127.0.0.1:${PORT}/api/v1`;
  const server = spawn(process.execPath, [join(root, "src", "index.js")], {
    env: {
      ...process.env, ...childDbEnv(), PORT: String(PORT), TEKA_DATA_DIR: scratch,
      TEKA_STATIC_DIR: join(root, "does-not-exist"), TEKA_STAR_FIXTURE: fixture,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", (d) => process.stderr.write(`[star:${fixture}] ${d}`));
  return { server, BASE, scratch,
    async wait() {
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        if (await fetch(`${BASE}/health`).then((r) => r.ok).catch(() => false)) return;
        await new Promise((r) => setTimeout(r, 150));
      }
      throw new Error(`server (${fixture}) did not start`);
    },
  };
}

async function api(BASE, path, { method = "GET", token, body } = {}) {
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
  try { json = await res.json(); } catch { /* no body */ }
  return { status: res.status, body: json };
}

async function register(BASE, email) {
  const r = await api(BASE, "/auth/register", { method: "POST", body: { name: "Star Tester", email, password: "supersecret1", password_confirmation: "supersecret1" } });
  assert.equal(r.status, 201, `register failed: ${JSON.stringify(r.body)}`);
  return r.body.token;
}

describe("GitHub Star Gate", () => {
  describe("locked account (fixture: not_starred)", () => {
    const s = boot("not_starred");
    let token;

    before(async () => { await s.wait(); token = await register(s.BASE, "locked@test.teka"); });
    after(() => { s.server.kill("SIGTERM"); setTimeout(() => rmSync(s.scratch, { recursive: true, force: true }), 300); });

    test("new accounts are locked: zero credits, pending_star, gate status reported", async () => {
      const me = await api(s.BASE, "/auth/me", { token });
      assert.equal(me.body.subscription.status, "pending_star");
      assert.equal(me.body.wallet.balance, 0);
      const gate = await api(s.BASE, "/me/github-star", { token });
      assert.equal(gate.body.repo, "TEKAweb/TEKA-UNIVERSE");
      assert.equal(gate.body.repo_url, "https://github.com/TEKAweb/TEKA-UNIVERSE");
      assert.equal(gate.body.required, true);
      assert.equal(gate.body.verified, false);
    });

    test("generation creation is gated with an actionable 403", async () => {
      const r = await api(s.BASE, "/generations", { method: "POST", token, body: { mode: "prompt_to_website", prompt: "A luxury portfolio" } });
      assert.equal(r.status, 403);
      assert.equal(r.body.code, "star_gate_locked");
      assert.equal(r.body.unlock.repo, "TEKAweb/TEKA-UNIVERSE");
    });

    test("AI edit is gated too", async () => {
      const made = await api(s.BASE, "/projects", { method: "POST", token, body: { name: "Locked Project" } });
      assert.equal(made.status, 201);
      const r = await api(s.BASE, `/ai/projects/${made.body.id}/edit`, { method: "POST", token, body: { instruction: "make the hero gold" } });
      assert.equal(r.status, 403);
      assert.equal(r.body.code, "star_gate_locked");
    });

    test("an honest not-starred answer — credits stay at zero", async () => {
      const r = await api(s.BASE, "/me/github-star/verify", { method: "POST", token, body: { username: "honest-dev" } });
      assert.equal(r.status, 403);
      assert.equal(r.body.code, "star_not_found");
      assert.match(r.body.message, /not starring/i);
      const me = await api(s.BASE, "/auth/me", { token });
      assert.equal(me.body.wallet.balance, 0);
      assert.equal(me.body.subscription.status, "pending_star");
    });

    test("invalid username → 422 field error", async () => {
      const r = await api(s.BASE, "/me/github-star/verify", { method: "POST", token, body: { username: "--bad name--" } });
      assert.equal(r.status, 422);
      assert.ok(r.body.errors.username);
    });

    test("verify requires authentication", async () => {
      const r = await api(s.BASE, "/me/github-star/verify", { method: "POST", body: { username: "someone" } });
      assert.equal(r.status, 401);
    });
  });

  describe("upstream failure (fixture: unreachable)", () => {
    const s = boot("unreachable");
    let token;

    before(async () => { await s.wait(); token = await register(s.BASE, "offline@test.teka"); });
    after(() => { s.server.kill("SIGTERM"); setTimeout(() => rmSync(s.scratch, { recursive: true, force: true }), 300); });

    test("GitHub outage → honest 502, nothing decided, no credits", async () => {
      const r = await api(s.BASE, "/me/github-star/verify", { method: "POST", token, body: { username: "offline-dev" } });
      assert.equal(r.status, 502);
      assert.equal(r.body.code, "github_unreachable");
      assert.match(r.body.message, /try again/i);
      const me = await api(s.BASE, "/auth/me", { token });
      assert.equal(me.body.wallet.balance, 0);
      assert.equal(me.body.subscription.status, "pending_star");
    });
  });

  describe("scan bound (fixture: exhausted)", () => {
    const s = boot("exhausted");
    let token;

    before(async () => { await s.wait(); token = await register(s.BASE, "hoarder@test.teka"); });
    after(() => { s.server.kill("SIGTERM"); setTimeout(() => rmSync(s.scratch, { recursive: true, force: true }), 300); });

    test("more starred repos than the scan bound → honest 502, never a guessed verdict", async () => {
      const r = await api(s.BASE, "/me/github-star/verify", { method: "POST", token, body: { username: "star-hoarder" } });
      assert.equal(r.status, 502);
      assert.equal(r.body.code, "star_check_exhausted");
      assert.match(r.body.message, /nothing was decided/i);
      const me = await api(s.BASE, "/auth/me", { token });
      assert.equal(me.body.wallet.balance, 0);
    });
  });

  describe("unlock path (fixture: starred)", () => {
    const s = boot("starred");
    let token;

    before(async () => { await s.wait(); token = await register(s.BASE, "unlock@test.teka"); });
    after(() => { s.server.kill("SIGTERM"); setTimeout(() => rmSync(s.scratch, { recursive: true, force: true }), 300); });

    test("verified star unlocks the plan exactly once", async () => {
      const r = await api(s.BASE, "/me/github-star/verify", { method: "POST", token, body: { username: "unlock-dev" } });
      assert.equal(r.status, 200);
      assert.equal(r.body.verified, true);
      assert.equal(r.body.newly_unlocked, true);
      assert.equal(r.body.credits_granted, 350);
      assert.equal(r.body.wallet.balance, 350);
      assert.equal(r.body.subscription.status, "active");
      assert.equal(r.body.user.github_username, "unlock-dev");
      assert.ok(r.body.user.github_star_verified_at);
    });

    test("unlock is idempotent — re-verify grants nothing", async () => {
      const r = await api(s.BASE, "/me/github-star/verify", { method: "POST", token, body: { username: "unlock-dev" } });
      assert.equal(r.status, 200);
      assert.equal(r.body.already_unlocked, true);
      assert.equal(r.body.wallet.balance, 350);
    });

    test("gate is lifted: generation creation passes the gate (proceeds past 403)", async () => {
      const r = await api(s.BASE, "/generations", { method: "POST", token, body: { mode: "prompt_to_website", prompt: "A tiny unlocked site" } });
      assert.notEqual(r.body.code, "star_gate_locked");
      assert.ok([201, 402, 422].includes(r.status), `expected past-the-gate status, got ${r.status}`);
    });

    test("gate status now reports verified with the stored username", async () => {
      const gate = await api(s.BASE, "/me/github-star", { token });
      assert.equal(gate.body.required, false);
      assert.equal(gate.body.verified, true);
      assert.equal(gate.body.username, "unlock-dev");
    });

    test("star verifications are rate limited (5/min per IP → 429)", async () => {
      // two verifications already used; three more are allowed, the sixth hits the limiter
      await api(s.BASE, "/me/github-star/verify", { method: "POST", token, body: { username: "unlock-dev" } });
      await api(s.BASE, "/me/github-star/verify", { method: "POST", token, body: { username: "unlock-dev" } });
      await api(s.BASE, "/me/github-star/verify", { method: "POST", token, body: { username: "unlock-dev" } });
      const r = await api(s.BASE, "/me/github-star/verify", { method: "POST", token, body: { username: "unlock-dev" } });
      assert.equal(r.status, 429);
    });

    test("ledger carries the star-gate provenance", async () => {
      const tx = await api(s.BASE, "/credits/transactions", { token });
      const rows = tx.body.data.filter((t) => t.reason === "signup_bonus" || t.reason === "monthly_allowance");
      assert.ok(rows.length >= 2);
      for (const row of rows) assert.equal(row.meta?.via, "github_star");
    });
  });
});
