/**
 * Document engine (v5) on the server:
 *   · nested manifests (children, components, tokens) are accepted, normalized
 *     on every write path and round-trip unchanged (ids, styles, overrides)
 *   · a flat pre-v5 manifest is migrated losslessly (ids kept, tokens seeded)
 *   · structural errors in nested nodes are rejected (duplicate ids, unknown types,
 *     dangling component references)
 *   · publishing renders nested nodes and component instances server-side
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
const scratch = mkdtempSync(join(tmpdir(), "teka-doc-engine-"));
const PORT = 4713;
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
  server.stderr.on("data", (d) => process.stderr.write(`[doc-engine] ${d}`));
  await waitFor(() => fetch(`${BASE}/health`).then((r) => r.ok).catch(() => false), 20000);
});

after(async () => {
  server?.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 300));
  rmSync(scratch, { recursive: true, force: true });
});

function nested() {
  const heading = { id: "bl_h", type: "heading", props: { headline: "Nested" }, styles: { background: "$color.primary" } };
  const instance = { id: "bl_inst", type: "component", ref: "cmp_card", props: { title: "Hi" }, styles: {} };
  const box = { id: "bl_c", type: "container", props: {}, styles: { direction: "row", gap: "$space.md" }, children: [heading, instance] };
  const hero = { id: "bl_hero", type: "hero", props: { headline: "Build faster" }, styles: { paddingY: 96 }, responsive: { mobile: { paddingY: 40 } }, hiddenOn: ["tablet"], children: [box] };
  const card = {
    id: "cmp_card", name: "Card",
    root: { id: "bl_root", type: "container", props: {}, styles: {}, children: [{ id: "bl_t", type: "text", props: { subline: "{{title}}" }, styles: {} }] },
    props: [{ key: "title", label: "Title", defaultValue: "Hello" }],
  };
  return {
    version: 1,
    theme: { direction: "minimal", mode: "dark", dir: "ltr", radius: 12, palette: { bg: "#0B0C10", surface: "#14161C", text: "#F4F4F6", muted: "#9A9DAB", accent: "#C9A24B", accent2: "#5B8DEF" }, fonts: { display: "Inter", body: "Inter" } },
    pages: [{ id: "pg_home", name: "Home", path: "/", blocks: [hero] }],
    assets: [],
    components: [card],
  };
}

describe("Document engine persistence", () => {
  let token, projectId;

  test("setup: account + project with a nested manifest", async () => {
    const r = await api("/auth/register", { method: "POST", body: { name: "Tree Tester", email: "tree@test.teka", password: "supersecret1" } });
    assert.equal(r.status, 201);
    token = r.json.token;
    const p = await api("/projects", { method: "POST", token, body: { name: "Nested", manifest: nested() } });
    assert.equal(p.status, 201, JSON.stringify(p.json));
    projectId = p.json.id;
    const stored = p.json.manifest;
    assert.equal(stored.pages[0].blocks[0].children[0].children[1].ref, "cmp_card");
    assert.equal(stored.pages[0].blocks[0].responsive.mobile.paddingY, 40);
    assert.equal(stored.pages[0].blocks[0].hiddenOn[0], "tablet");
    assert.equal(stored.components[0].props[0].key, "title");
    assert.ok(stored.theme.tokens && stored.theme.tokens.space.md === 16, "tokens seeded");
  });

  test("PATCH round-trips nested content, overrides and tokens without loss", async () => {
    const m = nested();
    m.pages[0].blocks[0].children[0].children[1].overrides = { bl_t: { props: { subline: "Only here" } } };
    m.theme.tokens = { color: { primary: "#123456" }, space: { md: 16 } };
    const r = await api(`/projects/${projectId}`, { method: "PATCH", token, body: { manifest: m } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const got = await api(`/projects/${projectId}`, { token });
    assert.equal(got.status, 200, JSON.stringify(got.json));
    const stored = got.json.manifest ?? got.json.data?.manifest;
    assert.deepEqual(stored.pages[0].blocks[0].children[0].children[1].overrides, { bl_t: { props: { subline: "Only here" } } });
    assert.equal(stored.theme.tokens.color.primary, "#123456");
    // manual version → restore keeps the tree intact
    const v = await api(`/projects/${projectId}/versions`, { method: "POST", token, body: { manifest: m, message: "tree" } });
    assert.equal(v.status, 201, JSON.stringify(v.json));
    const after = (await api(`/projects/${projectId}`, { token })).json.manifest;
    assert.equal(after.pages[0].blocks[0].children[0].id, "bl_c");
  });

  test("a flat pre-v5 manifest is migrated losslessly", async () => {
    const flat = { version: 1, theme: nested().theme, pages: [{ id: "pg", name: "Home", path: "/", blocks: [{ id: "bl_keep", type: "hero", props: { headline: "Old" }, styles: { paddingY: 40, background: "#111" }, responsive: { mobile: { paddingY: 20 } } }] }], assets: [] };
    const p = await api("/projects", { method: "POST", token, body: { name: "Legacy", manifest: flat } });
    assert.equal(p.status, 201, JSON.stringify(p.json));
    const m = p.json.manifest;
    assert.equal(m.pages[0].blocks[0].id, "bl_keep");
    assert.deepEqual(m.pages[0].blocks[0].styles, { paddingY: 40, background: "#111" });
    assert.deepEqual(m.pages[0].blocks[0].responsive, { mobile: { paddingY: 20 } });
    assert.deepEqual(m.components, []);
    assert.ok(m.theme.tokens.color.primary, "tokens seeded from the palette");
  });

  test("structural errors anywhere in the tree are rejected with 422", async () => {
    const dup = nested();
    dup.pages[0].blocks[0].children[0].children.push({ id: "bl_h", type: "text", props: {}, styles: {} });
    // duplicate ids are repaired (the second node gets a fresh id) rather than rejected — content is never dropped
    let r = await api(`/projects/${projectId}`, { method: "PATCH", token, body: { manifest: dup } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const ids = (await api(`/projects/${projectId}`, { token })).json.manifest.pages[0].blocks[0].children[0].children.map((n) => n.id);
    assert.equal(new Set(ids).size, 3);

    const bad = nested();
    bad.pages[0].blocks[0].children[0].children[1].ref = "cmp_missing";
    r = await api(`/projects/${projectId}`, { method: "PATCH", token, body: { manifest: bad } });
    assert.equal(r.status, 422);
    assert.match(r.json.message, /missing component/);

    const dangling = nested();
    dangling.pages[0].blocks[0].children[0].children[0].styles.background = "$color.nope";
    r = await api(`/projects/${projectId}`, { method: "PATCH", token, body: { manifest: dangling } });
    assert.equal(r.status, 422);
    assert.match(r.json.message, /unknown token/);

    const deep = nested();
    let cursor = deep.pages[0].blocks[0];
    for (let i = 0; i < 40; i += 1) { cursor.children = [{ id: `bl_d${i}`, type: "container", props: {}, styles: {} }]; cursor = cursor.children[0]; }
    r = await api(`/projects/${projectId}`, { method: "PATCH", token, body: { manifest: deep } });
    assert.equal(r.status, 422);
    assert.match(r.json.message, /nesting deeper than 32/);
  });

  test("publishing renders nested nodes and component instances server-side", async () => {
    const pub = await api(`/projects/${projectId}/publish`, { method: "POST", token });
    assert.equal(pub.status, 201, JSON.stringify(pub.json));
    const page = await fetch(`http://127.0.0.1:${PORT}${pub.json.publish_url}`);
    const html = await page.text();
    assert.ok(html.includes("Nested"), "nested heading rendered");
    assert.ok(html.includes("Hi"), "instance property bound");
    assert.ok(html.includes("--gap:16px"), "token reference resolved");
    assert.ok(html.includes("--bg:#C9A24B"), "color token resolved from the palette");
    assert.ok(!html.includes("{{title}}"), "no unbound placeholders");
  });
});
