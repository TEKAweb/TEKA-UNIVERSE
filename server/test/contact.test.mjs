/**
 * TEKA UNIVERSE — Telegram contact channel tests.
 *
 * The bot token must be encrypted at rest and must never appear in an API
 * response. The public submit endpoint is what generated sites call, so it is
 * exercised end to end against a local Telegram double.
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const scratch = mkdtempSync(join(tmpdir(), "teka-contact-"));
process.env.TEKA_DATA_DIR = scratch;

const PORT = 4351;
const TG_PORT = 4352;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
const TOKEN = "123456789:AAHkQmZxvVbNnBbBbBbBbBbBbBbBbBbBbBb";

const telegramCalls = [];
const telegram = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => { raw += c; });
  req.on("end", () => {
    telegramCalls.push({ url: req.url, body: raw ? JSON.parse(raw) : null });
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ ok: true, result: { message_id: 1 } }));
  });
});

let server;

before(async () => {
  await new Promise((r) => telegram.listen(TG_PORT, "127.0.0.1", r));
  server = spawn(process.execPath, [join(root, "src", "index.js")], {
    env: {
      ...process.env,
      PORT: String(PORT),
      TEKA_DATA_DIR: scratch,
      TEKA_STATIC_DIR: join(root, "does-not-exist"),
      TEKA_STAR_FIXTURE: "starred",
      TEKA_TOKEN_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      TEKA_TELEGRAM_API_BASE: `http://127.0.0.1:${TG_PORT}`,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", (d) => process.stderr.write(`[server] ${d}`));
  await waitFor(() => fetch(`${BASE}/health`).then((r) => r.ok).catch(() => false), 15000);
});

after(async () => {
  server?.kill("SIGTERM");
  await new Promise((r) => telegram.close(r));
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
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, json, text };
}

let token;
let channelId;

test("register", async () => {
  const reg = await api("/auth/register", {
    method: "POST",
    body: { name: "Nima Rahimi", email: "nima.contact@example.com", password: "password123" },
  });
  assert.equal(reg.status, 201, reg.text);
  token = reg.json.token;
});

test("a bot token is validated and never echoed back", async () => {
  const bad = await api("/contact", { method: "POST", token, body: { kind: "telegram", chatId: "@shop", botToken: "nope" } });
  assert.equal(bad.status, 422);
  assert.equal(bad.json.code, "invalid_bot_token");

  const created = await api("/contact", {
    method: "POST",
    token,
    body: { kind: "telegram", chatId: "@shop", botToken: TOKEN, label: "فروشگاه" },
  });
  assert.equal(created.status, 201, created.text);
  channelId = created.json.id;
  assert.equal(created.json.configured, true);
  assert.equal(created.json.chat_id, "@shop");
  assert.ok(!JSON.stringify(created.json).includes(TOKEN), "the token never leaves the server");
});

test("the token is encrypted at rest", async () => {
  /* engine-agnostic: read the stored value through the same database the
     server writes to — the SQLite file directly, or the PostgreSQL schema
     through the store facade (the server and this test share DATABASE_URL) */
  let secret;
  if (/^(postgres|postgresql):\/\//.test(process.env.DATABASE_URL ?? "")) {
    const { db, closeStore } = await import("../src/db.js");
    try {
      secret = (await db.get("SELECT secret FROM contact_channels WHERE id = ?", [channelId]))?.secret;
    } finally {
      await closeStore();
    }
  } else {
    const db = new DatabaseSync(join(scratch, "teka.db"));
    secret = db.prepare("SELECT secret FROM contact_channels WHERE id = ?").get(channelId)?.secret;
    db.close();
  }
  assert.ok(secret, "a secret is stored");
  assert.notEqual(secret, TOKEN, "the stored value is not the plaintext token");
  assert.ok(!String(secret).includes(TOKEN.slice(0, 12)), "no plaintext fragment leaks");
});

test("the public submit endpoint delivers the message to Telegram", async () => {
  const sent = await api(`/contact/${channelId}/submit`, {
    method: "POST",
    body: { name: "Sara", phone: "09121234567", message: "قیمت محصول چقدر است؟" },
  });
  assert.equal(sent.status, 200, sent.text);
  assert.equal(sent.json.ok, true);

  const call = telegramCalls.at(-1);
  assert.match(call.url, /^\/bot\d+:/);
  assert.equal(call.body.chat_id, "@shop");
  assert.match(call.body.text, /Sara/);
  assert.match(call.body.text, /09121234567/);
  assert.match(call.body.text, /قیمت محصول چقدر است؟/);
});

test("validation and ownership are enforced", async () => {
  const empty = await api(`/contact/${channelId}/submit`, { method: "POST", body: { name: "", message: "" } });
  assert.equal(empty.status, 422);

  const unknown = await api("/contact/ch_missing/submit", { method: "POST", body: { name: "A", message: "B" } });
  assert.equal(unknown.status, 404);

  const other = await api("/auth/register", {
    method: "POST",
    body: { name: "Other Person", email: "other.contact@example.com", password: "password123" },
  });
  const list = await api("/contact", { token: other.json.token });
  assert.equal(list.json.data.length, 0, "channels are private to their owner");

  const del = await api(`/contact/${channelId}`, { method: "DELETE", token: other.json.token });
  assert.equal(del.status, 404, "another account cannot delete it");
});
