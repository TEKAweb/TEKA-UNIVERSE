/**
 * Authentication completion (v5):
 *   · password recovery — forgot always answers the same way (no email probing),
 *     the reset link is delivered through the configured mail webhook, the
 *     token is single-use and expires, resetting revokes every session
 *   · change password — requires the current password, revokes other sessions
 *   · per-account brute-force guard — too many failures answer 429
 *   · email verification — resend + confirm, single-use tokens
 *   · password policy enforced on register, reset and change
 */

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { childDbEnv } from "./db-scope.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const scratch = mkdtempSync(join(tmpdir(), "teka-auth-recovery-"));
const PORT = 4714;
const MAIL_PORT = 4715;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
let server;
let mailServer;
const mails = [];

async function waitFor(fn, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await new Promise((r) => setTimeout(r, 150)); }
  throw new Error("server did not start");
}

async function api(path, { method = "GET", token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, { method, headers: { "Accept": "application/json", "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await res.json(); } catch { /* ignore */ }
  return { status: res.status, json };
}

const linkOf = (mail, path) => mail.text.match(new RegExp(`http://[^\\s]+${path.replace("/", "\\/")}\\?token=([^\\s]+)`))?.[1] ?? null;

before(async () => {
  mailServer = createServer((req, res) => {
    let data = "";
    req.on("data", (c) => { data += c; });
    req.on("end", () => { mails.push(JSON.parse(data)); res.writeHead(204, { "Content-Length": "0" }); res.end(); });
  });
  await new Promise((r) => mailServer.listen(MAIL_PORT, "127.0.0.1", r));
  server = spawn(process.execPath, [join(root, "src", "index.js")], {
    env: {
      ...process.env, ...childDbEnv(), PORT: String(PORT), TEKA_DATA_DIR: scratch, TEKA_STATIC_DIR: join(root, "does-not-exist"),
      TEKA_STAR_FIXTURE: "starred", TEKA_LOCAL_ONLY: "1", TEKA_APP_URL: "http://teka.test",
      TEKA_MAIL_WEBHOOK_URL: `http://127.0.0.1:${MAIL_PORT}/mail`, TEKA_MAIL_WEBHOOK_TOKEN: "mail-secret", TEKA_RATE_LIMIT_MULTIPLIER: "50",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", (d) => process.stderr.write(`[auth-recovery] ${d}`));
  await waitFor(() => fetch(`${BASE}/health`).then((r) => r.ok).catch(() => false), 20000);
});

after(async () => {
  server?.kill("SIGTERM");
  mailServer?.close();
  await new Promise((r) => setTimeout(r, 300));
  rmSync(scratch, { recursive: true, force: true });
});

describe("Authentication completion", () => {
  const email = "recover@test.teka";
  const password = "supersecret1";
  let token;

  test("registration sends a confirmation email through the webhook; the password policy is enforced", async () => {
    const short = await api("/auth/register", { method: "POST", body: { name: "Short", email: "short@test.teka", password: "abc" } });
    assert.equal(short.status, 422);
    assert.equal(short.json.errors.password[0], "must be at least 8 characters");
    const long = await api("/auth/register", { method: "POST", body: { name: "Long", email: "long@test.teka", password: "x".repeat(129) } });
    assert.equal(long.status, 422);
    assert.match(long.json.errors.password[0], /at most 128/);

    const r = await api("/auth/register", { method: "POST", body: { name: "Recover Tester", email, password } });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.user.email_verified_at, null);
    token = r.json.token;
    await waitFor(() => mails.some((m) => m.to === email), 5000);
    const mail = mails.find((m) => m.to === email);
    assert.match(mail.subject, /confirm your email/i);
    assert.ok(linkOf(mail, "/verify-email"), "verification link present");
  });

  test("email confirmation consumes the token once", async () => {
    const t = linkOf(mails.find((m) => m.to === email), "/verify-email");
    const ok = await api("/auth/email/verify", { method: "POST", body: { token: t } });
    assert.equal(ok.status, 200, JSON.stringify(ok.json));
    assert.equal(ok.json.email_verified, true);
    const again = await api("/auth/email/verify", { method: "POST", body: { token: t } });
    assert.equal(again.status, 422);
    assert.equal(again.json.code, "verify_token_invalid");
    const me = await api("/auth/me", { token });
    assert.ok(me.json.user.email_verified_at, "user shape reports verification");
    const resend = await api("/auth/email/resend", { method: "POST", token });
    assert.equal(resend.json.email_verified, true);
  });

  test("forgot answers identically for unknown and known accounts; only the known one gets a mail", async () => {
    const before = mails.length;
    const unknown = await api("/auth/password/forgot", { method: "POST", body: { email: "nobody@test.teka" } });
    const known = await api("/auth/password/forgot", { method: "POST", body: { email } });
    assert.equal(unknown.status, 200);
    assert.deepEqual(unknown.json, known.json);
    assert.equal(unknown.json.code, "reset_requested");
    await waitFor(() => mails.length > before, 5000);
    assert.equal(mails.slice(before).filter((m) => m.to === "nobody@test.teka").length, 0);
    const mail = mails.slice(before).find((m) => m.to === email);
    assert.match(mail.subject, /reset your password/i);
    const resetToken = linkOf(mail, "/reset-password");
    assert.ok(resetToken);
    assert.ok(mail.text.includes("http://teka.test/reset-password"), "links use TEKA_APP_URL");

    // invalid/expired tokens are refused with a precise code; nothing changes
    const bad = await api("/auth/password/reset", { method: "POST", body: { token: "atk_bogus", password: "anotherpass1" } });
    assert.equal(bad.status, 422);
    assert.equal(bad.json.code, "reset_token_invalid");
    const weak = await api("/auth/password/reset", { method: "POST", body: { token: resetToken, password: "short" } });
    assert.equal(weak.status, 422);
    // the weak attempt did not consume the token
    const ok = await api("/auth/password/reset", { method: "POST", body: { token: resetToken, password: "brandnewpass1" } });
    assert.equal(ok.status, 200, JSON.stringify(ok.json));
    assert.ok(ok.json.token, "reset signs the user in");
    const reuse = await api("/auth/password/reset", { method: "POST", body: { token: resetToken, password: "againpass12" } });
    assert.equal(reuse.status, 422);
    assert.equal(reuse.json.code, "reset_token_invalid");
  });

  test("after a reset the old password and every old session are dead", async () => {
    const old = await api("/auth/login", { method: "POST", body: { email, password } });
    assert.equal(old.status, 422);
    const stale = await api("/auth/me", { token });
    assert.equal(stale.status, 401);
    const fresh = await api("/auth/login", { method: "POST", body: { email, password: "brandnewpass1" } });
    assert.equal(fresh.status, 200);
    token = fresh.json.token;
  });

  test("change password requires the current password and signs out other sessions", async () => {
    const second = await api("/auth/login", { method: "POST", body: { email, password: "brandnewpass1" } });
    const otherToken = second.json.token;
    const wrong = await api("/me/password", { method: "POST", token, body: { current_password: "nope-nope", new_password: "finalpass123" } });
    assert.equal(wrong.status, 422);
    assert.ok(wrong.json.errors.current_password);
    const same = await api("/me/password", { method: "POST", token, body: { current_password: "brandnewpass1", new_password: "brandnewpass1" } });
    assert.equal(same.status, 422);
    const ok = await api("/me/password", { method: "POST", token, body: { current_password: "brandnewpass1", new_password: "finalpass123" } });
    assert.equal(ok.status, 200, JSON.stringify(ok.json));
    assert.equal((await api("/auth/me", { token })).status, 200, "current session survives");
    assert.equal((await api("/auth/me", { token: otherToken })).status, 401, "other sessions revoked");
    assert.equal((await api("/auth/login", { method: "POST", body: { email, password: "finalpass123" } })).status, 200);
    const anon = await api("/me/password", { method: "POST", body: { current_password: "x", new_password: "finalpass123" } });
    assert.equal(anon.status, 401);
  });

  test("too many failed sign-ins for one account answer 429 — even with the right password", async () => {
    const victim = "brute@test.teka";
    await api("/auth/register", { method: "POST", body: { name: "Brute", email: victim, password: "supersecret1" } });
    let last = null;
    for (let i = 0; i < 10; i += 1) last = await api("/auth/login", { method: "POST", body: { email: victim, password: "wrong-password" } });
    assert.equal(last.status, 422);
    const blocked = await api("/auth/login", { method: "POST", body: { email: victim, password: "supersecret1" } });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.json.code, "too_many_attempts");
    // a different account is unaffected
    assert.equal((await api("/auth/login", { method: "POST", body: { email, password: "finalpass123" } })).status, 200);
  });
});
