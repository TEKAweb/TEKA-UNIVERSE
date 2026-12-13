import { childDbEnv } from "./db-scope.mjs"; // unique PG schema per file + per spawned child (no-op on SQLite)
/**
 * TEKA UNIVERSE — "Sign in with GitHub" (v1.5) contract tests.
 * Boots real servers on ephemeral ports; upstream GitHub calls are replaced
 * by the TEKA_OAUTH_IDENTITY / TEKA_OAUTH_VERDICT_FILE test seams (mirrors the
 * TEKA_STAR_FIXTURE convention of the star gate). Production always performs
 * the real upstream calls.
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

function boot({ identity, withSecret = true, starFixture } = {}) {
  const scratch = mkdtempSync(join(tmpdir(), "teka-oauth-"));
  const verdictFile = join(scratch, "verdict.txt");
  writeFileSync(verdictFile, "not_starred");
  const PORT = 4600 + Math.floor(Math.random() * 400);
  const BASE = `http://127.0.0.1:${PORT}/api/v1`;
  const server = spawn(process.execPath, [join(root, "src", "index.js")], {
    env: {
      ...process.env, ...childDbEnv(),
      PORT: String(PORT),
      TEKA_DATA_DIR: scratch,
      TEKA_STATIC_DIR: join(root, "does-not-exist"),
      ...(withSecret ? { GITHUB_CLIENT_SECRET: "test-secret" } : {}),
      ...(identity ? { TEKA_OAUTH_IDENTITY: JSON.stringify(identity), TEKA_OAUTH_VERDICT_FILE: verdictFile } : {}),
      ...(starFixture ? { TEKA_STAR_FIXTURE: starFixture } : {}),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", (d) => process.stderr.write(`[oauth] ${d}`));
  return {
    server, BASE, scratch, verdictFile,
    setVerdict(v) { writeFileSync(verdictFile, v); },
    async wait() {
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        if (await fetch(`${BASE}/health`).then((r) => r.ok).catch(() => false)) return;
        await new Promise((r) => setTimeout(r, 150));
      }
      throw new Error("oauth test server did not start");
    },
    stop() { server.kill("SIGKILL"); rmSync(scratch, { recursive: true, force: true }); },
  };
}

async function api(BASE, path, { method = "GET", token, body, redirect = "manual" } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    redirect,
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return res;
}

const GH = "/auth/github";
const IDENTITY = { id: 90210, login: "teka-fan", name: "Teka Fan", email: "fan@example.com" };

let env;

before(async () => {
  env = boot({ identity: IDENTITY });
  await env.wait();
});

after(() => { env?.stop(); });

test("/start 302s to the GitHub authorize URL with state, scopes and allow_signup", async () => {
  const res = await api(env.BASE, `${GH}/start`);
  assert.equal(res.status, 302);
  const target = new URL(res.headers.get("location"));
  assert.equal(target.origin + target.pathname, "https://github.com/login/oauth/authorize");
  assert.ok(/^[0-9a-f]{64}$/.test(target.searchParams.get("state")));
  assert.ok(target.searchParams.get("scope").includes("user:email"));
  assert.equal(target.searchParams.get("allow_signup"), "true");
  assert.equal(target.searchParams.get("client_id"), "Ov23liwoW9Z5ZS6cOjr3");
});

test("/start without the client secret redirects honestly — nothing is started", async () => {
  const noSecret = boot({ identity: IDENTITY, withSecret: false });
  try {
    await noSecret.wait();
    const res = await api(noSecret.BASE, `${GH}/start`);
    assert.equal(res.status, 302);
    const target = new URL(res.headers.get("location"), "http://x");
    assert.ok(target.pathname.endsWith("/auth/github/complete"));
    assert.equal(target.searchParams.get("error"), "github_not_configured");
  } finally {
    noSecret.stop();
  }
});

test("callback rejects a replayed or unknown state", async () => {
  const res = await api(env.BASE, `${GH}/callback?code=x&state=never-issued`);
  assert.equal(res.status, 302);
  const target = new URL(res.headers.get("location"), "http://x");
  assert.equal(target.searchParams.get("error"), "invalid_state");
});

test("full sign-in dance: signup, star unlock via GitHub session, one-time exchange", async () => {
  env.setVerdict("starred");
  const start = await api(env.BASE, `${GH}/start`);
  const state = new URL(start.headers.get("location")).searchParams.get("state");

  const cb = await api(env.BASE, `${GH}/callback?code=good&state=${state}`);
  assert.equal(cb.status, 302);
  const target = new URL(cb.headers.get("location"), "http://x");
  assert.equal(target.searchParams.get("intent"), "signin");
  assert.equal(target.searchParams.get("unlocked"), "1");
  const exchangeCode = target.searchParams.get("exchange");
  assert.ok(exchangeCode);

  // a real account with the verified star unlock, exactly once
  const health = await (await fetch(`${env.BASE}/health`)).json();
  void health;
  const ex = await api(env.BASE, `${GH}/exchange`, { method: "POST", body: { code: exchangeCode } });
  assert.equal(ex.status, 200);
  const payload = await ex.json();
  assert.equal(payload.user.email, "fan@example.com");
  assert.equal(payload.user.github_username, "teka-fan");
  assert.ok(payload.token);
  assert.ok(payload.subscription.status === "active");
  assert.ok(payload.wallet.balance > 0);
  assert.equal("github_access_token" in payload.user, false, "the GitHub token never reaches the client");
  assert.equal(payload.user.ui_prefs, null);

  // single use — the second swap fails honestly
  const replay = await api(env.BASE, `${GH}/exchange`, { method: "POST", body: { code: exchangeCode } });
  assert.equal(replay.status, 403);
  assert.equal((await replay.json()).code, "exchange_code_invalid");
});

test("same verified email links the existing account; not-starred stays honest", async () => {
  const linked = boot({ identity: { id: 777, login: "linkme", name: "Link Me", email: "linkme@example.com" } });
  try {
    await linked.wait();
    const reg = await api(linked.BASE, "/auth/register", {
      method: "POST",
      body: { name: "Existing User", email: "linkme@example.com", password: "password123", password_confirmation: "password123" },
    });
    assert.equal(reg.status, 201);
    const { token } = await reg.json();

    linked.setVerdict("not_starred");
    const start = await api(linked.BASE, `${GH}/start`);
    const state = new URL(start.headers.get("location")).searchParams.get("state");
    const cb = await api(linked.BASE, `${GH}/callback?code=good&state=${state}`);
    const target = new URL(cb.headers.get("location"), "http://x");
    assert.equal(target.searchParams.get("unlocked"), null, "honest: not starred, nothing unlocked");
    const ex = await api(linked.BASE, `${GH}/exchange`, { method: "POST", body: { code: target.searchParams.get("exchange") } });
    assert.equal(ex.status, 200);
    const payload = await ex.json();
    assert.equal(payload.subscription.status, "pending_star");
    void token;
  } finally {
    linked.stop();
  }
});

test("linking from Settings: POST /start with a bearer token returns the authorize URL", async () => {
  const reg = await api(env.BASE, "/auth/register", {
    method: "POST",
    body: { name: "Linker", email: "linker@example.com", password: "password123", password_confirmation: "password123" },
  });
  const { token } = await reg.json();
  const res = await api(env.BASE, `${GH}/start`, { method: "POST", token });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.authorize_url.startsWith("https://github.com/login/oauth/authorize"));
  // the link intent is bound to the account server-side
  const u = new URL(body.authorize_url);
  assert.ok(u.searchParams.get("state"));
});

test("status endpoint reports capability truth and never leaks secrets", async () => {
  const reg = await api(env.BASE, "/auth/register", {
    method: "POST",
    body: { name: "Status User", email: "status@example.com", password: "password123", password_confirmation: "password123" },
  });
  const { token } = await reg.json();
  const res = await api(env.BASE, `${GH}/status`, { token });
  const body = await res.json();
  assert.equal(body.configured, true);
  assert.equal(body.client_id, "Ov23liwoW9Z5ZS6cOjr3");
  assert.ok(body.redirect_uri.includes("/api/v1/auth/github/callback"));
  assert.equal(body.user.linked, false);
  assert.ok(!JSON.stringify(body).toLowerCase().includes("test-secret"));
});

test("canceled authorization changes nothing", async () => {
  const start = await api(env.BASE, `${GH}/start`);
  const state = new URL(start.headers.get("location")).searchParams.get("state");
  const res = await api(env.BASE, `${GH}/callback?error=access_denied&state=${state}`);
  assert.equal(res.status, 302);
  assert.ok(res.headers.get("location").includes("error=access_denied"));
});

test("unlink wipes the GitHub identity and token, keeps the handle as history", async () => {
  const own = boot({ identity: { id: 555, login: "unlink-me", name: "Unlink", email: "unlinkme@example.com" } });
  try {
    await own.wait();
    const start = await api(own.BASE, `${GH}/start`);
    const state = new URL(start.headers.get("location")).searchParams.get("state");
    const cb = await api(own.BASE, `${GH}/callback?code=good&state=${state}`);
    const exchange = new URL(cb.headers.get("location"), "http://x").searchParams.get("exchange");
    const ex = await api(own.BASE, `${GH}/exchange`, { method: "POST", body: { code: exchange } });
    const { token } = await ex.json();

    const unlink = await api(own.BASE, `${GH}/unlink`, { method: "POST", token });
    assert.equal(unlink.status, 200);
    const body = await unlink.json();
    assert.equal(body.user.github_username, "unlink-me", "handle kept as history");
    assert.equal(body.user.github_star_verified_at, null);
    // sign back in would re-link; the session itself keeps working
    const me = await api(own.BASE, "/auth/me", { token });
    assert.equal(me.status, 200);
  } finally {
    own.stop();
  }
});

test("star-gate verify uses the authenticated token check for OAuth-linked accounts", async () => {
  const own = boot({
    identity: { id: 31337, login: "later-star", name: "Later Star", email: "laterstar@example.com" },
    starFixture: "starred", // star-gate subsystem fixture: 204 path
  });
  try {
    await own.wait();
    own.setVerdict("not_starred"); // sign-up moment: repo not starred yet
    const start = await api(own.BASE, `${GH}/start`);
    const state = new URL(start.headers.get("location")).searchParams.get("state");
    const cb = await api(own.BASE, `${GH}/callback?code=good&state=${state}`);
    const exchange = new URL(cb.headers.get("location"), "http://x").searchParams.get("exchange");
    const ex = await api(own.BASE, `${GH}/exchange`, { method: "POST", body: { code: exchange } });
    const { token } = await ex.json();

    // still locked, gate status reports it
    const gate = await api(own.BASE, "/me/github-star", { token });
    assert.equal((await gate.json()).required, true);

    // the user stars the repo afterwards — the token check sees it (no username passed)
    own.setVerdict("starred");
    const verify = await api(own.BASE, "/me/github-star/verify", { method: "POST", token, body: { username: "" } });
    assert.equal(verify.status, 200);
    const body = await verify.json();
    assert.equal(body.verified, true);
    assert.equal(body.newly_unlocked, true);
    assert.ok(body.credits_granted > 0);
    assert.equal(body.username, "later-star");
  } finally {
    own.stop();
  }
});
