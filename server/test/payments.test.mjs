/**
 * TEKA UNIVERSE — ZarinPal payment flow tests.
 *
 * Boots the real server against a local ZarinPal double, then drives the whole
 * path a Persian user takes: pick a package → get a gateway URL → gateway
 * callback → credits land exactly once. Money invariants are asserted against
 * the real database, never against a mock of our own logic.
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const scratch = mkdtempSync(join(tmpdir(), "teka-pay-"));
process.env.TEKA_DATA_DIR = scratch;

const PORT = 4333;
const GW_PORT = 4334;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
const CALLBACK = `${BASE}/payments/verify`;

/* ── ZarinPal double ─────────────────────────────────────────────────────
   Implements the two v4 endpoints we call. Records every request so the test
   can assert what the server actually sent to the gateway. */
const gatewayCalls = [];
let nextAuthority = 0;
let gatewayMode = "ok"; // ok | reject | already_verified

const gateway = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => { raw += c; });
  req.on("end", () => {
    const body = raw ? JSON.parse(raw) : {};
    gatewayCalls.push({ path: req.url, body });
    res.setHeader("Content-Type", "application/json");
    if (req.url.includes("/request.json")) {
      if (gatewayMode === "reject") {
        return res.end(JSON.stringify({ data: null, errors: [{ code: -50, message: "merchant not found" }] }));
      }
      const authority = `AUTH-${++nextAuthority}`;
      return res.end(JSON.stringify({
        data: { code: 100, authority, payment_url: `https://bank.example/StartPay/${authority}` },
        errors: [],
      }));
    }
    if (req.url.includes("/verify.json")) {
      if (gatewayMode === "already_verified") {
        return res.end(JSON.stringify({ data: { code: 101, ref_id: 9001 }, errors: [] }));
      }
      if (gatewayMode === "reject") {
        return res.end(JSON.stringify({ data: null, errors: [{ code: -51, message: "not verified" }] }));
      }
      return res.end(JSON.stringify({ data: { code: 100, ref_id: 123456, card_pan: "621986******1234" }, errors: [] }));
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ data: null, errors: [] }));
  });
});

let server;

before(async () => {
  await new Promise((r) => gateway.listen(GW_PORT, "127.0.0.1", r));
  server = spawn(process.execPath, [join(root, "src", "index.js")], {
    env: {
      ...process.env,
      PORT: String(PORT),
      TEKA_DATA_DIR: scratch,
      TEKA_STATIC_DIR: join(root, "does-not-exist"),
      TEKA_STAR_FIXTURE: "starred",
      ZARINPAL_MERCHANT: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
      ZARINPAL_MERCHANT_ID: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
      ZARINPAL_CALLBACK_URL: CALLBACK,
      ZARINPAL_SANDBOX: "true",
      ZARINPAL_API_BASE: `http://127.0.0.1:${GW_PORT}/pg/v4/payment`,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", (d) => process.stderr.write(`[server] ${d}`));
  await waitFor(() => fetch(`${BASE}/health`).then((r) => r.ok).catch(() => false), 15000);
});

after(async () => {
  server?.kill("SIGTERM");
  await new Promise((r) => gateway.close(r));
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

async function api(path, { method = "GET", token, body, redirect = "manual", headers = {} } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    redirect,
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/json",
      ...headers,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* redirects have no body */ }
  return { status: res.status, json, headers: res.headers, text };
}

let token;
let userId;

test("register + read the payment catalog", async () => {
  const reg = await api("/auth/register", {
    method: "POST",
    headers: { "Accept-Language": "fa-IR,fa;q=0.9" },
    body: { name: "سارا محمدی", email: "sara.pay@example.com", password: "password123" },
  });
  assert.equal(reg.status, 201, reg.text);
  token = reg.json.token;
  userId = reg.json.user.id;
  assert.equal(reg.json.user.locale, "fa", "a Persian browser starts in Persian");

  const packages = await api("/payments/packages");
  assert.equal(packages.status, 200);
  assert.equal(packages.json.data.length, 3);
  assert.deepEqual(packages.json.data.map((p) => p.amountTomans), [50_000, 150_000, 400_000]);
  assert.equal(packages.json.gateway.gateway, "zarinpal");
  assert.equal(packages.json.gateway.currency_label, "تومان");
  assert.equal(packages.json.gateway.configured, true);
});

test("the plans API exposes Toman prices", async () => {
  const plans = await api("/plans");
  assert.equal(plans.status, 200);
  const pro = plans.json.plans.find((p) => p.code === "pro");
  assert.equal(pro.price_tomans, 490_000);
  assert.match(pro.price_tomans_label, /تومان/);
});

test("create rejects a tampered amount and an unknown package", async () => {
  const tampered = await api("/payments/create", {
    method: "POST", token, body: { packageId: "pk_plus", amount: 1000 },
  });
  assert.equal(tampered.status, 422);
  assert.equal(tampered.json.code, "amount_not_allowed");

  const unknown = await api("/payments/create", { method: "POST", token, body: { packageId: "pk_hack" } });
  assert.equal(unknown.status, 422);
  assert.equal(unknown.json.code, "invalid_package");
});

test("create returns a gateway URL for the server-priced amount", async () => {
  const created = await api("/payments/create", { method: "POST", token, body: { packageId: "pk_plus" } });
  assert.equal(created.status, 201, created.text);
  assert.equal(created.json.amountTomans, 150_000);
  assert.equal(created.json.credits, 2000);
  assert.match(created.json.paymentUrl, /^https:\/\/bank\.example\/StartPay\/AUTH-/);

  const request = gatewayCalls.find((c) => c.path.includes("/request.json"));
  assert.equal(request.body.amount, 150_000, "the gateway is told the server amount");
  assert.equal(request.body.callback_url, CALLBACK);
  assert.ok(request.body.description.length > 0);
  assert.ok(!JSON.stringify(request.body).includes("undefined"), "no undefined leaks into the gateway payload");
});

test("the gateway callback credits the wallet exactly once", async () => {
  const before = await api("/credits", { token });
  const balanceBefore = before.json.balance;

  // replay the exact callback ZarinPal would make for the payment created above
  const first = await api("/payments/verify?Authority=AUTH-1&Status=OK");
  assert.equal(first.status, 302);
  assert.match(first.headers.get("location"), /^\/payment\/success\?/);

  const after = await api("/credits", { token });
  assert.equal(after.json.balance, balanceBefore + 2000, "credits are granted once");

  // a second callback with the same authority must not double-credit
  const second = await api("/payments/verify?Authority=AUTH-1&Status=OK");
  assert.equal(second.status, 302);
  assert.match(second.headers.get("location"), /^\/payment\/success\?/);
  const again = await api("/credits", { token });
  assert.equal(again.json.balance, balanceBefore + 2000, "replay does not double-credit");

  const verifyCalls = gatewayCalls.filter((c) => c.path.includes("/verify.json"));
  assert.equal(verifyCalls.length, 2, "both callbacks consult the gateway");
  assert.equal(verifyCalls[0].body.amount, 150_000);
  assert.equal(verifyCalls[0].body.authority, "AUTH-1");

  const ledger = await api("/credits/transactions", { token });
  const purchase = ledger.json.data.find((t) => t.reason === "credit_purchase");
  assert.ok(purchase, "the purchase is visible in the ledger");
  assert.equal(purchase.amount, 2000);
});

test("a canceled callback never credits and lands on the failure page", async () => {
  const before = await api("/credits", { token });
  const created = await api("/payments/create", { method: "POST", token, body: { packageId: "pk_starter" } });
  assert.equal(created.status, 201);

  const res = await api("/payments/verify?Authority=AUTH-2&Status=NOK");
  assert.equal(res.status, 302);
  assert.match(res.headers.get("location"), /^\/payment\/failed\?reason=canceled/);

  const after = await api("/credits", { token });
  assert.equal(after.json.balance, before.json.balance, "no credits for a canceled payment");
});

test("an unknown authority is refused without touching money", async () => {
  const res = await api("/payments/verify?Authority=AUTH-NOPE&Status=OK");
  assert.equal(res.status, 302);
  assert.match(res.headers.get("location"), /reason=unknown_payment/);
});

test("a gateway rejection is recorded as a failed payment", async () => {
  gatewayMode = "reject";
  const created = await api("/payments/create", { method: "POST", token, body: { packageId: "pk_starter" } });
  assert.equal(created.status, 502);
  assert.equal(created.json.code, "gateway_rejected");

  const history = await api("/payments", { token });
  const failed = history.json.data.find((p) => p.status === "failed");
  assert.ok(failed, "the failed attempt is visible to its owner");
  gatewayMode = "ok";
});

test("payments are private to their owner", async () => {
  const other = await api("/auth/register", {
    method: "POST",
    body: { name: "Someone Else", email: "other.pay@example.com", password: "password123" },
  });
  const list = await api("/payments", { token: other.json.token });
  assert.equal(list.json.data.length, 0, "another account sees no payments");
});
