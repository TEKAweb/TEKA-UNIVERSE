/**
 * TEKA UNIVERSE — signature Iranian templates.
 *
 * Every template must be a valid, RTL, Persian manifest with a real conversion
 * path, and must install into an owned project exactly like an engine template.
 */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { IRAN_TEMPLATES, IRAN_TEMPLATE_IDS } from "../src/iran-templates.js";
import { marketplaceCatalog, findTemplate } from "../src/marketplace.js";
import { validateManifest } from "../dist/shared.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const scratch = mkdtempSync(join(tmpdir(), "teka-tpl-"));
process.env.TEKA_DATA_DIR = scratch;

const PORT = 4361;
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
let server;

before(async () => {
  server = spawn(process.execPath, [join(root, "src", "index.js")], {
    env: {
      ...process.env, PORT: String(PORT), TEKA_DATA_DIR: scratch,
      TEKA_STATIC_DIR: join(root, "does-not-exist"), TEKA_STAR_FIXTURE: "starred",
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

test("exactly seven hand-authored Iranian templates", () => {
  assert.equal(IRAN_TEMPLATES.length, 7);
  assert.equal(IRAN_TEMPLATE_IDS.size, 7);
  const ids = IRAN_TEMPLATES.map((t) => t.id);
  assert.deepEqual(ids, [
    "tpl_ir_restaurant", "tpl_ir_clinic", "tpl_ir_beauty", "tpl_ir_realestate",
    "tpl_ir_instashop", "tpl_ir_academy", "tpl_ir_services",
  ]);
});

test("every template is a valid RTL Persian manifest", () => {
  for (const tpl of IRAN_TEMPLATES) {
    const errors = validateManifest(tpl.manifest);
    assert.deepEqual(errors, [], `${tpl.id} must validate`);
    assert.equal(tpl.manifest.theme.dir, "rtl", `${tpl.id} is RTL`);
    assert.equal(tpl.featured_iran, true);
    assert.equal(tpl.badge, "پیشنهاد ویژه ایران");
    assert.ok(tpl.name.length > 3 && /[\u0600-\u06FF]/.test(tpl.name), `${tpl.id} has a Persian name`);
  }
});

test("every template carries a conversion element", () => {
  const CONVERSION = new Set(["whatsapp", "telegram", "contactForm"]);
  for (const tpl of IRAN_TEMPLATES) {
    const types = tpl.manifest.pages.flatMap((p) => p.blocks.map((b) => b.type));
    const hits = types.filter((t) => CONVERSION.has(t));
    assert.ok(hits.length >= 2, `${tpl.id} needs a floating action and a contact path`);
    assert.ok(types.includes("enamad"), `${tpl.id} includes the Enamad trust badge`);
    assert.ok(types.includes("footer"), `${tpl.id} includes a footer`);
  }
});

test("the catalog puts Iranian templates first for Persian callers", () => {
  const fa = marketplaceCatalog({ lang: "fa" });
  const en = marketplaceCatalog({ lang: "en" });
  assert.equal(fa[0].id, "tpl_ir_restaurant");
  assert.equal(fa.filter((t) => t.featured_iran).length, 7);
  assert.equal(en[0].featured_iran, false, "non-Persian callers keep the generic catalog first");
  for (const t of fa.filter((x) => x.featured_iran)) {
    assert.equal(t.language, "fa");
    assert.equal(t.preview.direction, "rtl");
  }
});

test("installing an Iranian template creates an owned project", async () => {
  const reg = await fetch(`${BASE}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Shirin Azizi", email: "shirin.tpl@example.com", password: "password123" }),
  }).then((r) => r.json());

  const installed = await fetch(`${BASE}/marketplace/templates/tpl_ir_restaurant/install`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${reg.token}` },
    body: JSON.stringify({ name: "سفره شب — شعبه ونک" }),
  });
  assert.equal(installed.status, 201);
  const project = await installed.json();
  assert.equal(project.name, "سفره شب — شعبه ونک");
  assert.equal(project.manifest.theme.dir, "rtl");
  assert.ok(project.manifest.pages[0].blocks.some((b) => b.type === "whatsapp"));
  assert.equal(project.page_count, 1);

  const stored = await fetch(`${BASE}/projects/${project.id}`, {
    headers: { Authorization: `Bearer ${reg.token}` },
  }).then((r) => r.json());
  assert.equal(stored.manifest.theme.dir, "rtl", "the manifest round-trips through the database intact");
});

test("findTemplate resolves both catalog kinds", () => {
  assert.equal(findTemplate("tpl_ir_clinic")?.handAuthored, true);
  assert.equal(findTemplate("tpl_luxury_studio")?.handAuthored, false);
  assert.equal(findTemplate("tpl_missing"), null);
});
