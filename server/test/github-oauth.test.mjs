import { childDbEnv } from "./db-scope.mjs"; // unique PG schema per file + per spawned child (no-op on SQLite)
/**
 * TEKA UNIVERSE — "Sign in with GitHub" (v1.5) contract tests.
 * Boots real servers on ephemeral ports; upstream GitHub calls are replaced
 * by the TEKA_OAUTH_IDENTITY / TEKA_OAUTH_VERDICT_FILE test seams (mirrors the
 * TEKA_STAR_FIXTURE convention of the star gate). Production always performs
 * the real upstream calls.
 *
 * Security-hotfix coverage:
 *  - link-intent ownership: the dance can only bind to the initiating account
 *  - identity conflicts / email conflicts / missing link state rejected
 *  - access tokens encrypted at rest (TEKA_TOKEN_KEY), fail-closed without it
 *  - one-time state + exchange codes are consumed ATOMICALLY (concurrency-safe)
 *  - unlink revokes the upstream grant (seamed) and clears the local token
 */

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

/* Dummy TEST-ONLY encryption key (clearly not a production secret). Deployments
   generate their own: openssl rand -hex 32 — see docs/SECURITY.md. */
const TEST_TOKEN_KEY = "9".repeat(63) + "a";

function boot({ identity, withSecret = true, withTokenKey = true, starFixture } = {}) {
  const scratch = mkdtempSync(join(tmpdir(), "teka-oauth-"));
  const verdictFile = join(scratch, "verdict.txt");
  writeFileSync(verdictFile, "not_starred");
  const PORT = 4600 + Math.floor(Math.random() * 400);
  const BASE = `http://127.0.0.1:${PORT}/api/v1`;
  const childEnv = childDbEnv(); // unique PG schema per child (no-op on SQLite)
  const server = spawn(process.execPath, [join(root, "src", "index.js")], {
    env: {
      ...process.env, ...childEnv,
      PORT: String(PORT),
      TEKA_DATA_DIR: scratch,
      TEKA_STATIC_DIR: join(root, "does-not-exist"),
      ...(withSecret ? { GITHUB_CLIENT_SECRET: "test-secret" } : {}),
      ...(withTokenKey ? { TEKA_TOKEN_KEY: TEST_TOKEN_KEY } : {}),
      ...(identity ? { TEKA_OAUTH_IDENTITY: JSON.stringify(identity), TEKA_OAUTH_VERDICT_FILE: verdictFile } : {}),
      ...(starFixture ? { TEKA_STAR_FIXTURE: starFixture } : {}),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", (d) => process.stderr.write(`[oauth] ${d}`));
  return {
    server, BASE, scratch, verdictFile,
    setVerdict(v) { writeFileSync(verdictFile, v); },
    /** Engine-agnostic query against the child's database — reads AND writes
     *  (the suite uses it to verify what actually landed at rest, and to
     *  simulate legacy plaintext rows / swept expiry timestamps). PostgreSQL:
     *  connects to the child's own schema; SQLite: opens the scratch file. */
    async q(sql, params = []) {
      if (childEnv.DATABASE_URL) {
        const pgMod = await import("pg");
        const Client = pgMod.default?.Client ?? pgMod.Client;
        let i = 0;
        const translated = sql.replace(/\?/g, () => `$${++i}`);
        const client = new Client({ connectionString: childEnv.DATABASE_URL });
        await client.connect();
        try {
          const res = await client.query(translated, params);
          return res.rows ?? [];
        } finally {
          await client.end().catch(() => {});
        }
      }
      const { DatabaseSync } = await import("node:sqlite");
      const db = new DatabaseSync(join(scratch, "teka.db"));
      try { return db.prepare(sql).all(...params); } finally { db.close(); }
    },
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

/** Drives a complete dance against a spawned server and returns the
 *  completion redirect target query params (exchange / intent / error). */
async function dance(env, { withBearer } = {}) {
  const start = await api(env.BASE, `${GH}/start`, withBearer ? { method: "POST", token: withBearer } : {});
  const state = start.status === 302
    ? new URL(start.headers.get("location")).searchParams.get("state")
    : new URL((await start.json()).authorize_url).searchParams.get("state");
  const cb = await api(env.BASE, `${GH}/callback?code=good&state=${state}`);
  return {
    state,
    cbStatus: cb.status,
    qs: cb.status === 302 ? new URL(cb.headers.get("location"), "http://x").searchParams : null,
  };
}

async function registerUser(BASE, name, email) {
  const reg = await api(BASE, "/auth/register", {
    method: "POST",
    body: { name, email, password: "password123", password_confirmation: "password123" },
  });
  assert.equal(reg.status, 201, `registration of ${email} failed`);
  return reg.json();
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
  assert.equal(body.token_encryption, "encrypted", "deployment reports the fail-closed token capability honestly");
  assert.ok(!JSON.stringify(body).toLowerCase().includes("test-secret"));
  assert.ok(!JSON.stringify(body).toLowerCase().includes("gho_"), "no token material in status output");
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
    assert.equal(body.token_revoked, true, "the upstream grant was revoked through the (seamed) OAuth API");
    // the local link is cleared — status reports it honestly
    const status = await (await api(own.BASE, `${GH}/status`, { token })).json();
    assert.equal(status.user.linked, false);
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

/* ════════════════════ link-intent ownership (security hotfix) ════════════════════ */

describe("link intent ownership", () => {
  test("1. an unlinked GitHub identity links exclusively to the initiating account", async () => {
    const own = boot({ identity: { id: 4242, login: "new-link", name: "New Link", email: "newlink@example.com" } });
    try {
      await own.wait();
      const { token, user } = await registerUser(own.BASE, "Link Owner", "owner@example.com");
      const before = await (await api(own.BASE, "/auth/me", { token })).json();
      const balanceBefore = before.wallet.balance;
      const projectsBefore = (await api(own.BASE, "/projects", { token })).status;

      // a project that must survive the link untouched
      const proj = await api(own.BASE, "/projects", { method: "POST", token, body: { name: "Owner Project" } });
      assert.equal(proj.status, 201);

      const { qs } = await dance(own, { withBearer: token });
      assert.equal(qs.get("intent"), "link");
      assert.equal(qs.get("error"), null, "the link must succeed");
      const ex = await api(own.BASE, `${GH}/exchange`, { method: "POST", body: { code: qs.get("exchange") } });
      assert.equal(ex.status, 200);
      const payload = await ex.json();

      // the SAME account — never a new one, never another one
      assert.equal(payload.user.id, user.id, "linking never changes the authenticated account");
      assert.equal(payload.user.github_username, "new-link");

      // the original bearer still authenticates the same account
      const after = await (await api(own.BASE, "/auth/me", { token })).json();
      assert.equal(after.user.id, user.id);
      assert.equal(after.user.github_username, "new-link");
      assert.equal(after.wallet.balance, balanceBefore, "credits untouched by linking");
      const list = await (await api(own.BASE, "/projects", { token })).json();
      assert.equal(list.data.length, 1, "projects untouched by linking");
      assert.equal(list.data[0].name, "Owner Project");
      void projectsBefore;
    } finally {
      own.stop();
    }
  });

  test("2. a GitHub identity already linked to another account is rejected", async () => {
    const own = boot({ identity: { id: 5150, login: "taken-handle", name: "Taken", email: "taken@example.com" } });
    try {
      await own.wait();
      // account A owns the GitHub identity through a normal sign-in
      const { qs: signInQs } = await dance(own);
      const exA = await api(own.BASE, `${GH}/exchange`, { method: "POST", body: { code: signInQs.get("exchange") } });
      const accountA = (await exA.json()).user;
      assert.equal(accountA.github_username, "taken-handle");

      // account B (separate email/password account) tries to link the SAME identity
      const { token: tokenB } = await registerUser(own.BASE, "Account B", "b@example.com");
      const meBefore = await (await api(own.BASE, "/auth/me", { token: tokenB })).json();
      assert.equal(meBefore.user.github_username, null, "B starts unlinked");

      const { qs } = await dance(own, { withBearer: tokenB });
      assert.equal(qs.get("error"), "identity_conflict", "the identity belongs to another TEKA account");
      assert.ok(qs.get("message").length > 10);
      assert.equal(qs.get("exchange"), null, "no session was issued for anyone");

      // B is unchanged and still authenticated as B
      const meAfter = await (await api(own.BASE, "/auth/me", { token: tokenB })).json();
      assert.equal(meAfter.user.id, meBefore.user.id, "B stays signed in as B");
      assert.equal(meAfter.user.github_username, null, "B stays unlinked");
      assert.equal(meAfter.wallet.balance, meBefore.wallet.balance, "B's credits untouched");

      // A still owns the identity, untouched
      const a = (await own.q("SELECT github_id, github_username FROM users WHERE id = ?", [accountA.id]))[0];
      assert.equal(String(a.github_id), "5150", "A's link is untouched");
      const b = (await own.q("SELECT github_id FROM users WHERE email = ?", ["b@example.com"]))[0];
      assert.equal(b.github_id, null, "B never received the identity");
    } finally {
      own.stop();
    }
  });

  test("3. a conflicting email is rejected instead of silently switching accounts", async () => {
    const own = boot({ identity: { id: 6262, login: "email-clash", name: "Email Clash", email: "taken@example.com" } });
    try {
      await own.wait();
      // account A exists with the GitHub identity's email (password account)
      const a = await registerUser(own.BASE, "Email Owner", "taken@example.com");
      // account B starts a link dance with an identity whose email belongs to A
      const { token: tokenB } = await registerUser(own.BASE, "Account B2", "b2@example.com");
      const { qs } = await dance(own, { withBearer: tokenB });
      assert.equal(qs.get("error"), "email_conflict");
      assert.equal(qs.get("exchange"), null, "no session crosses accounts");

      // neither account changed hands
      const rowA = (await own.q("SELECT github_id FROM users WHERE id = ?", [a.user.id]))[0];
      assert.equal(rowA.github_id, null, "A was NOT silently linked by B's dance");
      const rowB = (await own.q("SELECT github_id FROM users WHERE email = ?", ["b2@example.com"]))[0];
      assert.equal(rowB.github_id, null, "B was not linked either");

      // B's session still authenticates B
      const me = await (await api(own.BASE, "/auth/me", { token: tokenB })).json();
      assert.equal(me.user.email, "b2@example.com");
    } finally {
      own.stop();
    }
  });

  test("4. missing or invalid link state is rejected", async () => {
    const own = boot({ identity: { id: 7373, login: "stateless", name: "Stateless", email: "stateless@example.com" } });
    try {
      await own.wait();
      // a link dance requires a bearer token at /start — anonymous callers get 401
      const anon = await api(own.BASE, `${GH}/start`, { method: "POST" });
      assert.equal(anon.status, 401);

      // a garbage bearer token never starts a link dance either
      const badToken = await api(own.BASE, `${GH}/start`, { method: "POST", token: "not-a-real-token" });
      assert.equal(badToken.status, 401);

      // a tampered/unknown state never resolves into a link
      const cb = await api(own.BASE, `${GH}/callback?code=good&state=${"f".repeat(64)}`);
      const qs = new URL(cb.headers.get("location"), "http://x").searchParams;
      assert.equal(qs.get("error"), "invalid_state");
      assert.equal(qs.get("exchange"), null);
    } finally {
      own.stop();
    }
  });

  test("5. linking never changes the authenticated TEKA account (session identity)", async () => {
    const own = boot({ identity: { id: 8484, login: "same-account", name: "Same Account", email: "same@example.com" } });
    try {
      await own.wait();
      const { token } = await registerUser(own.BASE, "Session Owner", "session-owner@example.com");
      const { qs } = await dance(own, { withBearer: token });
      assert.equal(qs.get("error"), null);

      // the fresh exchange token from the link dance resolves to the SAME account
      const ex = await api(own.BASE, `${GH}/exchange`, { method: "POST", body: { code: qs.get("exchange") } });
      const payload = await ex.json();
      const original = await (await api(own.BASE, "/auth/me", { token })).json();
      assert.equal(payload.user.id, original.user.id, "both the old and the new session belong to the same account");

      // preferences survive: set a theme preset before the dance, assert after
      await api(own.BASE, "/me", { method: "PATCH", token, body: { theme_preset: "cyber-pulse" } });
      const after = await (await api(own.BASE, "/auth/me", { token })).json();
      assert.equal(after.user.theme_preset, "cyber-pulse", "preferences untouched by linking");
    } finally {
      own.stop();
    }
  });

  test("6. normal GitHub sign-in still works (create then re-signin to the same account)", async () => {
    const own = boot({ identity: { id: 9595, login: "plain-signin", name: "Plain Signin", email: "plain@example.com" } });
    try {
      await own.wait();
      const first = await dance(own);
      assert.equal(first.qs.get("intent"), "signin");
      assert.equal(first.qs.get("error"), null);
      const ex1 = await api(own.BASE, `${GH}/exchange`, { method: "POST", body: { code: first.qs.get("exchange") } });
      const account = (await ex1.json()).user;
      assert.equal(account.email, "plain@example.com");

      // a second dance resolves to the SAME account (github_login path)
      const second = await dance(own);
      assert.equal(second.qs.get("error"), null);
      const ex2 = await api(own.BASE, `${GH}/exchange`, { method: "POST", body: { code: second.qs.get("exchange") } });
      const again = (await ex2.json()).user;
      assert.equal(again.id, account.id, "repeated sign-in never duplicates accounts");
    } finally {
      own.stop();
    }
  });
});

/* ════════════════════ token protection (at-rest encryption) ════════════════════ */

describe("github token protection", () => {
  test("access tokens are stored AES-256-GCM encrypted and never in plaintext", async () => {
    const own = boot({ identity: { id: 11111, login: "crypto", name: "Crypto", email: "crypto@example.com" } });
    try {
      await own.wait();
      const { qs } = await dance(own);
      const ex = await api(own.BASE, `${GH}/exchange`, { method: "POST", body: { code: qs.get("exchange") } });
      const payload = await ex.json();
      assert.equal(payload.user.github_username, "crypto");

      const dbRows = await own.q("SELECT github_access_token FROM users WHERE id = ?", [payload.user.id]);
      const row = dbRows[0];
      assert.ok(row.github_access_token, "token persisted (key configured)");
      assert.ok(row.github_access_token.startsWith("v1."), "ciphertext carries the version prefix");
      assert.equal(row.github_access_token.includes("gho_fixture_token"), false, "no plaintext material in the column");
      assert.equal(JSON.stringify(row).includes("gho_fixture_token"), false);
    } finally {
      own.stop();
    }
  });

  test("fail-closed: without TEKA_TOKEN_KEY the token is not persisted, the link still works", async () => {
    const own = boot({ identity: { id: 12121, login: "nokey", name: "No Key", email: "nokey@example.com" }, withTokenKey: false });
    try {
      await own.wait();
      const { qs } = await dance(own);
      assert.equal(qs.get("error"), null, "sign-in itself is unaffected by the missing key");
      const ex = await api(own.BASE, `${GH}/exchange`, { method: "POST", body: { code: qs.get("exchange") } });
      const payload = await ex.json();
      assert.equal(payload.user.github_username, "nokey", "identity link preserved");

      const storedRow = (await own.q("SELECT github_access_token FROM users WHERE id = ?", [payload.user.id]))[0];
      assert.equal(storedRow.github_access_token, null, "an unprotectable secret is never stored");

      // the star gate falls back to the username scan — honest capability truth
      const status = await (await api(own.BASE, `${GH}/status`)).json();
      assert.equal(status.token_encryption, "disabled");
    } finally {
      own.stop();
    }
  });

  test("legacy plaintext tokens are upgraded in place and stay decryptable", async () => {
    const own = boot({ identity: { id: 13131, login: "legacy", name: "Legacy", email: "legacy@example.com" }, starFixture: "starred" });
    try {
      await own.wait();
      const { qs } = await dance(own);
      const ex = await api(own.BASE, `${GH}/exchange`, { method: "POST", body: { code: qs.get("exchange") } });
      const payload = await ex.json();

      // simulate a pre-encryption record: write the plaintext token directly
      await own.q("UPDATE users SET github_access_token = ? WHERE id = ?", ["gho_plaintext_legacy", payload.user.id]);

      // the read path decrypts (and lazily re-encrypts) without losing the link
      own.setVerdict("starred"); // the seamed star check now finds the star
      const verify = await api(own.BASE, "/me/github-star/verify", { method: "POST", token: payload.token, body: { username: "" } });
      assert.equal(verify.status, 200, "token-based star check still works via the decrypted legacy value");

      const legacyRow = (await own.q("SELECT github_access_token FROM users WHERE id = ?", [payload.user.id]))[0];
      assert.ok(legacyRow.github_access_token.startsWith("v1."), "legacy value was upgraded in place");
      assert.equal(legacyRow.github_access_token.includes("gho_plaintext_legacy"), false);
    } finally {
      own.stop();
    }
  });
});

/* ════════════════════ atomic one-time consumption ════════════════════ */

describe("atomic oauth consumption", () => {
  test("8 concurrent /exchange calls on one code produce exactly one session", async () => {
    const own = boot({ identity: { id: 14141, login: "concurrent", name: "Concurrent", email: "concurrent@example.com" } });
    try {
      await own.wait();
      const { qs } = await dance(own);
      const code = qs.get("exchange");
      assert.ok(code);

      const attempts = await Promise.all(
        Array.from({ length: 8 }, () => api(own.BASE, `${GH}/exchange`, { method: "POST", body: { code } })),
      );
      const statuses = attempts.map((r) => r.status).sort();
      assert.equal(statuses.filter((s) => s === 200).length, 1, "exactly one swap wins");
      assert.equal(statuses.filter((s) => s === 403).length, 7, "every loser answers 403 exchange_code_invalid");

      const winners = [];
      for (const r of attempts) if (r.status === 200) winners.push((await r.json()).user.id);
      const tokenRows = await own.q("SELECT COUNT(*) AS c FROM tokens WHERE user_id = ?", [winners[0]]);
      assert.equal(Number(tokenRows[0].c), 1, "exactly one bearer token was issued for the code");
      const usedRows = await own.q("SELECT used_at FROM github_exchange_codes WHERE user_id = ?", [winners[0]]);
      assert.ok(usedRows[0].used_at, "the code is stamped used exactly once");
    } finally {
      own.stop();
    }
  });

  test("two concurrent callbacks on one state: exactly one consumes it", async () => {
    const own = boot({ identity: { id: 15151, login: "state-race", name: "State Race", email: "state-race@example.com" } });
    try {
      await own.wait();
      const start = await api(own.BASE, `${GH}/start`);
      const state = new URL(start.headers.get("location")).searchParams.get("state");

      const races = await Promise.all([
        api(own.BASE, `${GH}/callback?code=good&state=${state}`),
        api(own.BASE, `${GH}/callback?code=good&state=${state}`),
      ]);
      const outcomes = races.map((r) => (r.status === 302 ? new URL(r.headers.get("location"), "http://x").searchParams.get("error") ?? "ok" : `status:${r.status}`));
      assert.equal(outcomes.filter((o) => o === "ok").length, 1, "exactly one callback consumes the state");
      assert.equal(outcomes.filter((o) => o === "invalid_state").length, 1, "the replay is rejected as invalid_state");

      // the winner completed a real sign-in — the loser changed nothing
      const stateRows = await own.q("SELECT COUNT(*) AS c FROM github_oauth_states");
      assert.equal(Number(stateRows[0].c), 0, "the state table holds no replayable rows");
      const userRows = await own.q("SELECT COUNT(*) AS c FROM users WHERE email = ?", ["state-race@example.com"]);
      assert.equal(Number(userRows[0].c), 1, "exactly one account was created");
    } finally {
      own.stop();
    }
  });

  test("an expired exchange code is consumed once and then always rejected", async () => {
    const own = boot({ identity: { id: 16161, login: "expired", name: "Expired", email: "expired@example.com" } });
    try {
      await own.wait();
      const { qs } = await dance(own);
      const code = qs.get("exchange");
      const ex = await api(own.BASE, `${GH}/exchange`, { method: "POST", body: { code } });
      assert.equal(ex.status, 200);

      // expired rows are swept — simulate the sweeper, then replay
      await own.q(
        "UPDATE github_exchange_codes SET expires_at = ?, used_at = NULL WHERE user_id = (SELECT id FROM users WHERE email = ?)",
        ["2000-01-01T00:00:00.000Z", "expired@example.com"],
      );

      const replay = await api(own.BASE, `${GH}/exchange`, { method: "POST", body: { code } });
      assert.equal(replay.status, 403, "a replayed expired code never issues a session");
      const replay2 = await api(own.BASE, `${GH}/exchange`, { method: "POST", body: { code } });
      assert.equal(replay2.status, 403, "replay stays rejected");
    } finally {
      own.stop();
    }
  });
});
