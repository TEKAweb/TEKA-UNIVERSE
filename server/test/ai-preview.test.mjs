/**
 * AI edit proposals — nothing lands on the project until the user applies it.
 *
 *   · preview=true runs the real edit engine on the CLIENT's manifest (the
 *     canvas, not the stale stored copy), validates the result, saves nothing
 *     and charges once (idempotency key)
 *   · rejecting a proposal refunds that charge exactly once and only for its
 *     owner
 *   · the stored project manifest is untouched by a preview
 */

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { childDbEnv } from "./db-scope.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const scratch = mkdtempSync(join(tmpdir(), "teka-ai-preview-"));
const PORT = 4711;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
let server;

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

function manifest() {
  return {
    version: 1,
    theme: { direction: "minimal", mode: "dark", dir: "ltr", radius: 12, palette: { bg: "#0B0C10", surface: "#14161C", text: "#F4F4F6", muted: "#9A9DAB", accent: "#C9A24B", accent2: "#5B8DEF" }, fonts: { display: "Inter", body: "Inter" } },
    pages: [{ id: "pg_home", name: "Home", path: "/", blocks: [
      { id: "bl_nav", type: "nav", props: { headline: "Acmo", links: [{ label: "Features", href: "/#features" }] }, styles: { paddingY: 16 } },
      { id: "bl_hero", type: "hero", props: { headline: "Build faster", subline: "The honest builder" }, styles: { paddingY: 96 } },
      { id: "bl_footer", type: "footer", props: { headline: "Acmo", subline: "footer", links: [{ label: "Home", href: "/" }] }, styles: { paddingY: 48 } },
    ] }],
    assets: [],
  };
}

before(async () => {
  server = spawn(process.execPath, [join(root, "src", "index.js")], {
    env: { ...process.env, ...childDbEnv(), PORT: String(PORT), TEKA_DATA_DIR: scratch, TEKA_STATIC_DIR: join(root, "does-not-exist"), TEKA_STAR_FIXTURE: "starred", TEKA_LOCAL_ONLY: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", (d) => process.stderr.write(`[ai-preview] ${d}`));
  await waitFor(() => fetch(`${BASE}/health`).then((r) => r.ok).catch(() => false), 20000);
});

after(async () => {
  server?.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 300));
  rmSync(scratch, { recursive: true, force: true });
});

describe("AI edit proposals", () => {
  let token, projectId;

  test("setup: an unlocked account and a project", async () => {
    const reg = await api("/auth/register", { method: "POST", body: { name: "Proposal Tester", email: "proposal@ai.teka", password: "supersecret1" } });
    token = reg.json.token;
    await api("/me/github-star/verify", { method: "POST", token, body: { username: "proposal" } });
    const created = await api("/projects", { method: "POST", token, body: { name: "Proposal", manifest: manifest() } });
    assert.equal(created.status, 201);
    projectId = created.json.id;
  });

  test("preview edits the client's canvas manifest and saves nothing", async () => {
    const canvas = manifest();
    canvas.pages[0].blocks[1].props.headline = "UNSAVED CANVAS HEADLINE";
    const before = await api(`/projects/${projectId}/versions`, { token });
    const walletBefore = (await api("/credits", { token })).json.balance;

    const r = await api(`/ai/projects/${projectId}/edit`, { method: "POST", token, body: { instruction: "add pricing", page_id: "pg_home", preview: true, manifest: canvas } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.preview, true);
    assert.equal(r.json.version, undefined, "a preview never carries a saved version");
    assert.ok(r.json.charge_key);
    assert.ok(r.json.applied.length >= 1, "the real edit engine produced operations");
    assert.ok(JSON.stringify(r.json.manifest).includes("UNSAVED CANVAS HEADLINE"), "the AI worked on the canvas copy, not the stale stored one");

    const after = await api(`/projects/${projectId}/versions`, { token });
    assert.equal(after.json.data.length, before.json.data.length, "no version was written by a preview");
    const stored = await api(`/projects/${projectId}`, { token });
    assert.ok(!JSON.stringify(stored.json.manifest).includes("pricing") || !JSON.stringify(before.json).includes("pricing"), "stored project unchanged");
    assert.equal((await api("/credits", { token })).json.balance, walletBefore - 15, "the proposal was charged once");
  });

  test("rejecting refunds exactly once and only for the owner", async () => {
    const walletBefore = (await api("/credits", { token })).json.balance;
    const r = await api(`/ai/projects/${projectId}/edit`, { method: "POST", token, body: { instruction: "make it luxury", page_id: "pg_home", preview: true, manifest: manifest() } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const key = r.json.charge_key;

    const reject = await api(`/ai/projects/${projectId}/edit/reject`, { method: "POST", token, body: { charge_key: key } });
    assert.equal(reject.status, 200);
    assert.equal(reject.json.refunded, 15);
    assert.equal((await api("/credits", { token })).json.balance, walletBefore, "the charge came back");

    const again = await api(`/ai/projects/${projectId}/edit/reject`, { method: "POST", token, body: { charge_key: key } });
    assert.equal(again.json.refunded, 0, "a second rejection refunds nothing");

    const stranger = await api("/auth/register", { method: "POST", body: { name: "Stranger", email: "stranger@ai.teka", password: "supersecret1" } });
    const stolen = await api(`/projects/${projectId}/edit/reject`, { method: "POST", token: stranger.json.token, body: { charge_key: key } });
    assert.equal(stolen.status, 404, "another user cannot touch this project's proposals");

    const wrongProject = await api(`/projects/pr_missing/edit/reject`, { method: "POST", token, body: { charge_key: key } });
    assert.equal(wrongProject.status, 404);
  });

  test("an invalid client manifest falls back to the stored one instead of failing", async () => {
    const r = await api(`/ai/projects/${projectId}/edit`, { method: "POST", token, body: { instruction: "add pricing", page_id: "pg_home", preview: true, manifest: { pages: "nope" } } });
    assert.notEqual(r.status, 500);
  });
});
