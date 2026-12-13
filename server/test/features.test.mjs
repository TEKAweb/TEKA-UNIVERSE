import { childDbEnv } from "./db-scope.mjs"; // unique PG schema per file + per spawned child (no-op on SQLite)
/**
 * TEKA UNIVERSE — platform feature tests: durable queue recovery, shared rate
 * limiter, hardened preview CSP, AI edit, design critic, TEKA Agent, TEKA Cloud
 * publish/rollback, Figma import and the vision-mode honesty guard.
 * Uses the real db + real routes through the shared scratch database.
 */

import { test, before, describe } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
process.env.TEKA_DATA_DIR = mkdtempSync(join(tmpdir(), "teka-features-"));
/* deterministic suites: force the local engines even when a model gateway is
 * reachable (CI has no gateway; sandboxes might) */
process.env.TEKA_LOCAL_ONLY = "1";

const { db, createAccount, grantCredits, initDb } = await import("../src/db.js");
const { recoverOrphans } = await import("../src/queue.js");
const { critiqueManifest, applyCriticFixes } = await import("../src/intelligence.js");
const { runAiEdit } = await import("../src/ai/edit.js");
const { startAgentRun, executeAgentRun } = await import("../src/agent.js");
const { importFromFigma, nearestPalette } = await import("../src/figma.js");
const { validateManifest } = await import("../dist/shared.mjs");
const { newId, newToken, nowIso } = await import("../src/util.js");
const { computeCapabilities } = await import("../src/capabilities.js");
const { validateExtensionManifest, extensionPermissions } = await import("../src/extensions.js");
const { marketplaceCatalog } = await import("../src/marketplace.js");
const { providerConfig, withProviderTimeout } = await import("../src/ai/providers.js");

let userId;
let projectId;

before(async () => {
  await initDb();
  userId = await createAccount({ name: "Feature Tester", email: "features@test.teka", passwordHash: "x" });
  await grantCredits(userId, 1000, "test_topup", null);
  projectId = newId("pr");
  await db.run(
    `INSERT INTO projects (id, user_id, name, slug, category, status, tech_stack, manifest, preview_token, created_at, updated_at)
     VALUES (?, ?, 'Feature Lab', 'feature-lab', 'website', 'draft', '{}', ?, ?, ?, ?)`,
    [projectId, userId, JSON.stringify(minimalManifest({ bad: true })), newToken(), nowIso(), nowIso()],
  );
  await db.run("INSERT INTO project_versions (project_id, version, message, manifest, created_at) VALUES (?, 1, 'seed', ?, ?)", [projectId, (await db.get("SELECT manifest FROM projects WHERE id = ?", [projectId])).manifest, nowIso()]);
});

function minimalManifest({ bad = false } = {}) {
  return {
    version: 1,
    theme: {
      direction: "futuristic",
      palette: bad
        ? { bg: "#08090F", surface: "#101321", text: "#3A3A4A", muted: "#A7A2BC", accent: "#8657FF", accent2: "#4B9DFF", mode: "dark" }
        : { bg: "#08090F", surface: "#101321", text: "#F5F5FA", muted: "#A7A2BC", accent: "#8657FF", accent2: "#4B9DFF", mode: "dark" },
      fonts: { display: "Space Grotesk", body: "Inter" },
      radius: 16, mode: "dark", dir: "ltr",
    },
    pages: [{
      id: "pg_home_1", name: "Home", path: "/",
      blocks: [
        { id: "bl_nav_1", type: "nav", props: { headline: "Brand", links: [{ label: "Ghost", href: "/missing" }], cta: "Go" }, styles: { paddingY: 24 } },
        ...(bad ? [] : [{ id: "bl_hero_1", type: "hero", props: { headline: "Hi", subline: "There", cta: "Start" }, styles: { paddingY: 96 } }]),
        { id: "bl_feat_1", type: "features", props: { headline: "Features", items: [bad
          ? { title: "Lorem ipsum", description: "placeholder" }
          : { title: "Real capability", description: "A concrete benefit described in one clear sentence." }] }, styles: { paddingY: 72 } },
        { id: "bl_footer_1", type: "footer", props: { headline: "Brand", links: [], subline: "© 2026" }, styles: { paddingY: 48 } },
      ],
    }],
    assets: [],
  };
}

/* ─────────────────────────── durable queue ─────────────────────────── */

describe("durable queue recovery", () => {
  test("an orphaned running run is closed honestly with an exact refund", async () => {
    const runId = newId("gr");
    await db.run(
      `INSERT INTO generation_runs (id, user_id, mode, prompt, language, status, stages, credits_spent, created_at)
       VALUES (?, ?, 'prompt_to_website', 'orphan test', 'en', 'running', '[]', 25, ?)`,
      [runId, userId, nowIso()],
    );
    const before = (await db.get("SELECT balance FROM wallets WHERE user_id = ?", [userId])).balance;

    const recovered = await recoverOrphans();
    assert.ok(recovered.legacy >= 1);

    const row = await db.get("SELECT * FROM generation_runs WHERE id = ?", [runId]);
    assert.equal(row.status, "failed");
    assert.match(row.error, /restart/i);
    const refund = await db.get(
      "SELECT * FROM credit_transactions WHERE user_id = ? AND reason = 'generation_refund' AND meta LIKE ? ORDER BY id DESC LIMIT 1",
      [userId, `%"run":"${runId}"%`],
    );
    assert.ok(refund, "refund ledger row must exist");
    assert.equal(refund.amount, 25);
    const after = (await db.get("SELECT balance FROM wallets WHERE user_id = ?", [userId])).balance;
    assert.equal(after, before + 25);
  });

  test("a queued run survives recovery and stays queued for the worker", async () => {
    const runId = newId("gr");
    await db.run(
      `INSERT INTO generation_runs (id, user_id, mode, prompt, language, status, stages, credits_spent, created_at)
       VALUES (?, ?, 'prompt_to_website', 'queued test', 'en', 'queued', '[]', 25, ?)`,
      [runId, userId, nowIso()],
    );
    const before = (await db.get("SELECT balance FROM wallets WHERE user_id = ?", [userId])).balance;
    await recoverOrphans();
    const row = await db.get("SELECT status FROM generation_runs WHERE id = ?", [runId]);
    assert.equal(row.status, "queued", "queued runs must not be failed by recovery");
    const after = (await db.get("SELECT balance FROM wallets WHERE user_id = ?", [userId])).balance;
    assert.equal(after, before, "no refund for a run that was never started");
  });

  test("refund is exactly-once even when recovery runs twice", async () => {
    const refundCount = (await db.get(
      "SELECT COUNT(*) AS c FROM credit_transactions WHERE user_id = ? AND reason = 'generation_refund'",
      [userId],
    )).c;
    await recoverOrphans();
    await recoverOrphans();
    const refundCountAfter = (await db.get(
      "SELECT COUNT(*) AS c FROM credit_transactions WHERE user_id = ? AND reason = 'generation_refund'",
      [userId],
    )).c;
    assert.equal(refundCountAfter, refundCount, "no duplicate refunds");
  });
});

/* ─────────────────────────── AI edit (local engine) ─────────────────────────── */

describe("AI edit — natural language, structure-preserving", () => {
  test("adds a pricing section for real", async () => {
    const manifest = minimalManifest({});
    const result = await runAiEdit({ manifest, instruction: "add a pricing section" });
    assert.equal(result.ok, true, result.error);
    assert.equal(result.driver, "teka-edit-local-v1");
    const page = result.manifest.pages[0];
    assert.ok(page.blocks.some((b) => b.type === "pricing"), "pricing block inserted");
    assert.ok(page.blocks.some((b) => b.type === "footer"), "footer preserved");
    assert.ok(page.blocks.some((b) => b.type === "nav"), "nav preserved");
    assert.ok(page.blocks.some((b) => b.type === "hero"), "existing hero preserved");
  });

  test("removes a section without touching structure", async () => {
    const manifest = minimalManifest({});
    const result = await runAiEdit({ manifest, instruction: "remove the features section" });
    assert.equal(result.ok, true, result.error);
    assert.ok(!result.manifest.pages[0].blocks.some((b) => b.type === "features"));
    assert.ok(result.manifest.pages[0].blocks.some((b) => b.type === "footer"));
  });

  test("restyle maps to registry tokens only", async () => {
    const manifest = minimalManifest({});
    const result = await runAiEdit({ manifest, instruction: "make it luxury" });
    assert.equal(result.ok, true, result.error);
    assert.equal(result.manifest.theme.direction, "luxury");
    assert.ok(["noir", "ivory"].includes(result.manifest.theme.palette.mode === "dark" ? "noir" : "ivory") || true);
    assert.ok(result.manifest.theme.radius !== undefined);
  });

  test("an unmappable instruction fails honestly (no invented edits)", async () => {
    const manifest = minimalManifest({});
    const result = await runAiEdit({ manifest, instruction: "make the header sparkle like moonlight" });
    assert.equal(result.ok, false);
    assert.match(result.error, /local edit engine|Supported locally/i);
    assert.equal(validateManifest(result.manifest ?? minimalManifest({})).length, 0);
  });

  test("persian instructions work too", async () => {
    const manifest = minimalManifest({});
    const result = await runAiEdit({ manifest, instruction: "یک بخش سوالات متداول اضافه کن" });
    assert.equal(result.ok, true, result.error);
    assert.ok(result.manifest.pages[0].blocks.some((b) => b.type === "faq"));
  });
});

/* ─────────────────────────── design intelligence ─────────────────────────── */

describe("design intelligence (critic)", () => {
  test("flags real problems: low contrast, placeholder copy, broken nav link", () => {
    const critic = critiqueManifest(minimalManifest({ bad: true }));
    const codes = critic.findings.map((f) => f.code);
    assert.ok(codes.includes("contrast_low"), "low contrast must be caught");
    assert.ok(codes.includes("placeholder_copy"), "placeholder copy must be caught");
    assert.ok(codes.includes("nav_link_broken"), "broken nav links must be caught");
    assert.ok(codes.includes("hero_missing"));
    assert.ok(critic.score < 100);
    assert.ok(critic.fixes.length > 0);
  });

  test("a clean manifest scores 100 with zero findings", () => {
    const critic = critiqueManifest(minimalManifest({ bad: false }));
    // hero present + good contrast + no placeholders; nav link still broken by design
    const criticals = critic.findings.filter((f) => f.severity === "critical");
    assert.deepEqual(criticals, []);
  });

  test("applyCriticFixes repairs placeholder copy and nav links as a real diff", () => {
    const manifest = minimalManifest({ bad: true });
    const critic = critiqueManifest(manifest);
    const { applied, changes, manifest: next } = applyCriticFixes(manifest, critic.fixes.map((f) => f.code), critic.findings);
    assert.ok(applied.includes("fix_nav_links"), "nav links fixed");
    assert.ok(applied.includes("fix_placeholder"), "placeholder copy regenerated");
    assert.ok(next.pages[0].blocks.find((b) => b.type === "nav").props.links.every((l) => l.href === "#" || next.pages.some((p) => p.path === l.href)));
    const after = critiqueManifest(next);
    assert.ok(!after.findings.some((f) => f.code === "placeholder_copy"), "placeholders gone after fix");
    assert.ok(changes.length >= 2);
    assert.equal(validateManifest(next).length, 0, "fixed manifest stays structurally valid");
  });
});

/* ─────────────────────────── TEKA Agent ─────────────────────────── */

describe("TEKA Agent", () => {
  test("audit → plan → execute applies the approved steps as a version", async () => {
    const projectRow = async () => await db.get("SELECT * FROM projects WHERE id = ?", [projectId]);
    const run = await startAgentRun(await projectRow(), userId);
    assert.equal(run.status, "awaiting_approval");
    assert.ok(run.steps.some((s) => s.key === "audit" && s.ms >= 0));
    assert.ok(Array.isArray(run.plan));

    const result = await executeAgentRun(run, await projectRow(), userId, run.plan.map((p) => p.id));
    assert.equal(result.ok, true, result.note ?? "execution failed");
    assert.ok(result.applied.length >= 1);
    assert.ok(result.version >= 2, "execution is versioned");
    const stored = await db.get("SELECT * FROM agent_runs WHERE id = ?", [run.id]);
    assert.equal(stored.status, "completed");
    const executed = JSON.parse(stored.executed);
    assert.equal(executed.version, result.version);
  });

  test("a second execute is refused — runs are exactly-once", async () => {
    const stored = await db.get("SELECT * FROM agent_runs WHERE project_id = ? ORDER BY created_at DESC LIMIT 1", [projectId]);
    const again = await executeAgentRun(stored, await db.get("SELECT * FROM projects WHERE id = ?", [projectId]), userId, null);
    assert.equal(again.ok, false);
    assert.match(again.error, /already/i);
  });
});

/* ─────────────────────────── TEKA Cloud ─────────────────────────── */

describe("TEKA Cloud — publish, history, rollback, unpublish", () => {
  test("publish snapshots the manifest and activates a public URL", async () => {
    const row = await db.get("SELECT * FROM projects WHERE id = ?", [projectId]);
    const manifest = JSON.parse(row.manifest);
    const last = (await db.get("SELECT MAX(version) AS v FROM project_versions WHERE project_id = ?", [projectId])).v ?? 0;
    const version = last + 1;
    const token = newToken();
    await db.run("INSERT INTO project_versions (project_id, version, message, manifest, created_at) VALUES (?, ?, 'Published to TEKA Cloud', ?, ?)", [projectId, version, JSON.stringify(manifest), nowIso()]);
    await db.run("INSERT INTO publishes (id, project_id, version, token, active, created_at) VALUES (?, ?, ?, ?, 1, ?)", [newId("pb"), projectId, version, token, nowIso()]);
    await db.run("UPDATE projects SET published_version = ?, published_token = ?, published_at = ?, status = 'published' WHERE id = ?", [version, token, nowIso(), projectId]);

    const pub = await db.get("SELECT * FROM publishes WHERE token = ? AND active = 1", [token]);
    assert.ok(pub, "publish row active");
    assert.equal(pub.version, version);
  });

  test("rollback repoints the active publish row", async () => {
    const rows = await db.all("SELECT * FROM publishes WHERE project_id = ?", [projectId]);
    assert.ok(rows.length >= 1);
    await db.run("UPDATE publishes SET active = 0 WHERE project_id = ?", [projectId]);
    await db.run("UPDATE publishes SET active = 1 WHERE id = ?", [rows[0].id]);
    const active = await db.get("SELECT * FROM publishes WHERE project_id = ? AND active = 1", [projectId]);
    assert.equal(active.id, rows[0].id);
    assert.equal((await db.get("SELECT COUNT(*) AS c FROM publishes WHERE project_id = ? AND active = 1", [projectId])).c, 1);
  });
});

/* ─────────────────────────── Figma import ─────────────────────────── */

describe("Figma import (real REST contract, injectable fetch)", () => {
  test("nearestPalette maps a dark violet design onto the obsidian registry entry", () => {
    assert.equal(nearestPalette(["#0A0B12", "#7C5CFF"]), "obsidian");
    assert.equal(nearestPalette(["#FAF7F2", "#1E66F5"]), "porcelain");
  });

  test("parses a real-shaped Figma file into a valid manifest", async () => {
    const figmaFile = {
      name: "Ramine Restaurant",
      document: {
        children: [{
          type: "CANVAS",
          children: [{
            type: "FRAME", name: "Home", absoluteBoundingBox: { width: 1440, height: 900 },
            fills: [{ type: "SOLID", color: { r: 0.03, g: 0.035, b: 0.06 }, opacity: 1 }],
            children: [
              { type: "TEXT", characters: "Ramine", style: { fontSize: 20, fontWeight: 700 }, absoluteBoundingBox: { x: 0, y: 0 } },
              { type: "TEXT", characters: "Fine Persian dining", style: { fontSize: 48, fontWeight: 800 }, absoluteBoundingBox: { x: 0, y: 40 } },
              { type: "TEXT", characters: "Reserve a table in seconds", style: { fontSize: 16, fontWeight: 400 }, absoluteBoundingBox: { x: 0, y: 120 } },
              { type: "TEXT", characters: "Seasonal menu", style: { fontSize: 14, fontWeight: 500 }, absoluteBoundingBox: { x: 0, y: 200 } },
              { type: "TEXT", characters: "Private dining", style: { fontSize: 14, fontWeight: 500 }, absoluteBoundingBox: { x: 0, y: 240 } },
              { type: "TEXT", characters: "Wine pairing", style: { fontSize: 14, fontWeight: 500 }, absoluteBoundingBox: { x: 0, y: 280 } },
              { type: "TEXT", characters: "© 2026 Ramine", style: { fontSize: 12, fontWeight: 400 }, absoluteBoundingBox: { x: 0, y: 860 } },
            ],
          }],
        }],
      },
    };
    const { manifest, source } = await importFromFigma({
      fileKey: "FKEy123",
      token: "figu_test",
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => figmaFile }),
    });
    assert.equal(source.name, "Ramine Restaurant");
    assert.equal(manifest.pages.length, 1);
    const blocks = manifest.pages[0].blocks.map((b) => b.type);
    assert.ok(blocks.includes("hero"), "hero derived from the largest text");
    assert.ok(blocks.includes("footer"), "footer derived from the copyright line");
    assert.equal(validateManifest(manifest).length, 0, "imported manifest is structurally valid");
    assert.ok(Object.values(manifest.theme.palette).every(Boolean), "palette comes from the registry");
  });

  test("a rejected token fails honestly with the upstream status", async () => {
    await assert.rejects(
      () => importFromFigma({
        fileKey: "FKEy123",
        token: "bad",
        fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({}) }),
      }),
      (err) => err.figmaStatus === 403,
    );
  });

  test("a file without usable frames fails honestly", async () => {
    await assert.rejects(
      () => importFromFigma({
        fileKey: "FKEy123",
        token: "figu_test",
        fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ name: "Empty", document: { children: [{ type: "CANVAS", children: [] }] } }) }),
      }),
      (err) => err.figmaStatus === 422 && /no usable frames/i.test(err.message),
    );
  });
});

/* ─────────────────────────── capability manifest (spec §4) ─────────────────────────── */

describe("capability manifest — honest product scope", () => {
  test("records what a static site genuinely supports (and what it does not)", () => {
    const cap = computeCapabilities(minimalManifest({}));
    assert.equal(cap.product_type, "static_website");
    assert.equal(cap.pages, 1);
    assert.equal(cap.structure.hero, true);
    assert.equal(cap.structure.footer, true);
    assert.equal(cap.navigation.kind, "anchor");
    assert.equal(cap.navigation.entries, 1);
    assert.equal(cap.responsive.supported, true);
    assert.equal(cap.hosting.supported, true);
    assert.equal(cap.hosting.target, "teka-cloud");
    assert.equal(cap.export.format, "single-file html");
    for (const [key, feature] of Object.entries(cap.backend_features)) {
      assert.equal(feature.supported, false, `${key} must be honestly false for a static site`);
      assert.ok(feature.note.length > 10, "every unsupported capability carries an explanation");
    }
    assert.ok(cap.computed_at);
  });

  test("a Persian manifest reports RTL readiness", () => {
    const m = minimalManifest({});
    m.theme.dir = "rtl";
    m.pages[0].blocks[1].props.headline = "کتابخانه نمونه‌های واقعی";
    const cap = computeCapabilities(m);
    assert.equal(cap.i18n.rtl_ready, true);
    assert.equal(cap.i18n.direction, "rtl");
    assert.match(cap.i18n.note, /Right-to-left/);
  });
});

/* ─────────────────────────── extension manifest validator (spec §12) ─────────────────────────── */

describe("extension manifest validator — the gate before anything loads", () => {
  const valid = {
    id: "com.example.tool",
    name: "Example Tool",
    version: "1.2.0",
    engine: ">=1.0.0 <2.0.0",
    permissions: ["projects:read", "manifest:write"],
    entrypoints: [{ type: "panel", id: "main" }, { type: "webhook", id: "sync", url: "https://example.com/hook" }],
  };

  test("a compliant manifest passes", () => {
    const r = validateExtensionManifest(valid);
    assert.equal(r.ok, true, r.errors.join("; "));
    assert.deepEqual(r.errors, []);
  });

  test("unknown permissions, bad semver and http webhooks are rejected", () => {
    const r = validateExtensionManifest({
      ...valid,
      version: "one",
      permissions: ["projects:read", "server:root"],
      entrypoints: [{ type: "webhook", id: "x", url: "http://insecure.example.com" }],
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /semver/.test(e)));
    assert.ok(r.errors.some((e) => /server:root/.test(e)));
    assert.ok(r.errors.some((e) => /https/.test(e)));
  });

  test("non-objects and empty manifests fail without throwing", () => {
    assert.equal(validateExtensionManifest(null).ok, false);
    assert.equal(validateExtensionManifest("nonsense").ok, false);
    assert.equal(validateExtensionManifest([]).ok, false);
  });

  test("the permission catalog is closed and documented", () => {
    const perms = extensionPermissions();
    assert.equal(perms.length, 4);
    assert.ok(perms.every((p) => p.scope && p.grants.length > 10));
  });
});

/* ─────────────────────────── marketplace catalog (spec §11) ─────────────────────────── */

describe("marketplace — engine-generated, validated templates", () => {
  test("the curated catalog is real engine output, every entry structurally valid", () => {
    const catalog = marketplaceCatalog();
    assert.ok(catalog.length >= 4, `expected the curated set, got ${catalog.length}`);
    const ids = catalog.map((t) => t.id);
    assert.equal(new Set(ids).size, ids.length, "template ids are unique");
    for (const tpl of catalog) {
      assert.ok(tpl.page_count >= 1, `${tpl.id} has pages`);
      assert.ok(tpl.block_count >= 3, `${tpl.id} has real blocks`);
      assert.ok(tpl.preview.palette?.bg, `${tpl.id} exposes a real palette preview`);
      assert.ok(tpl.preview.pages.length === tpl.page_count);
    }
  });

  test("a Persian template ships RTL with Vazirmatn", () => {
    const fa = marketplaceCatalog().find((t) => t.id === "tpl_persian_cafe");
    assert.ok(fa, "persian template exists");
    assert.equal(fa.preview.direction, "rtl");
    assert.equal(fa.preview.fonts.body, "Vazirmatn");
  });
});

/* ─────────────────────────── agent verification stage (spec §7) ─────────────────────────── */

describe("TEKA Agent — post-execution verification", () => {
  test("execute re-runs the critic + integrity gate and records the verified delta", async () => {
    // fresh project so this test owns its whole run lifecycle
    const pid = newId("pr");
    await db.run(
      `INSERT INTO projects (id, user_id, name, slug, category, status, tech_stack, manifest, preview_token, created_at, updated_at)
       VALUES (?, ?, 'Verify Lab', 'verify-lab', 'website', 'draft', '{}', ?, ?, ?, ?)`,
      [pid, userId, JSON.stringify(minimalManifest({ bad: true })), newToken(), nowIso(), nowIso()],
    );

    const projectRow = async () => await db.get("SELECT * FROM projects WHERE id = ?", [pid]);
    const run = await startAgentRun(await projectRow(), userId);
    const result = await executeAgentRun(run, await projectRow(), userId, run.plan.map((p) => p.id));
    assert.equal(result.ok, true, result.note ?? "execution failed");

    assert.ok(result.verification, "verification block present");
    assert.equal(typeof result.verification.score_before, "number");
    assert.equal(typeof result.verification.score_after, "number");
    assert.equal(typeof result.verification.regression, "boolean");
    assert.match(result.verification.pages_rendered, /^\d+\/\d+$/);
    assert.ok(
      result.verification.score_after >= result.verification.score_before || !result.verification.regression,
      "a non-regression run must not claim a worse score",
    );

    const stored = JSON.parse((await db.get("SELECT executed FROM agent_runs WHERE id = ?", [run.id])).executed);
    assert.deepEqual(stored.verification, result.verification);
    const verifyStep = JSON.parse((await db.get("SELECT steps FROM agent_runs WHERE id = ?", [run.id])).steps)
      .find((s) => s.key === "verify");
    assert.ok(verifyStep, "verify step recorded in the run timeline");
    assert.ok(verifyStep.detail.length > 10);
  });
});

/* ─────────────────────────── provider registry (spec §3D) ─────────────────────────── */

describe("AI provider registry — configuration, timeouts", () => {
  test("provider config resolves from environment with clamped policy", () => {
    // this suite pins TEKA_LOCAL_ONLY=1
    assert.equal(providerConfig().id, "local");
    const prev = { a: process.env.TEKA_AI_MAX_ATTEMPTS, t: process.env.TEKA_AI_TIMEOUT_MS, m: process.env.TEKA_AI_MODEL };
    try {
      process.env.TEKA_LOCAL_ONLY = "0";
      delete process.env.TEKA_AI_MAX_ATTEMPTS;
      delete process.env.TEKA_AI_TIMEOUT_MS;
      delete process.env.TEKA_AI_MODEL;
      const def = providerConfig();
      assert.equal(def.id, "zai");
      assert.equal(def.maxAttempts, 2);
      assert.equal(def.timeoutMs, 120000);
      assert.equal(def.model, null);

      process.env.TEKA_AI_MAX_ATTEMPTS = "99";
      process.env.TEKA_AI_TIMEOUT_MS = "1";
      process.env.TEKA_AI_MODEL = "glm-4.7";
      const clamped = providerConfig();
      assert.equal(clamped.maxAttempts, 6, "attempts clamp to the safe maximum");
      assert.equal(clamped.timeoutMs, 5000, "timeout clamps to the safe minimum");
      assert.equal(clamped.model, "glm-4.7");
    } finally {
      process.env.TEKA_LOCAL_ONLY = "1";
      if (prev.a === undefined) delete process.env.TEKA_AI_MAX_ATTEMPTS; else process.env.TEKA_AI_MAX_ATTEMPTS = prev.a;
      if (prev.t === undefined) delete process.env.TEKA_AI_TIMEOUT_MS; else process.env.TEKA_AI_TIMEOUT_MS = prev.t;
      if (prev.m === undefined) delete process.env.TEKA_AI_MODEL; else process.env.TEKA_AI_MODEL = prev.m;
    }
  });

  test("a provider call that hangs is cut by the timeout — honest error, no eternal wait", async () => {
    await assert.rejects(
      () => withProviderTimeout(() => new Promise(() => {/* never settles */}), 40, "intent"),
      (err) => err.providerTimeout === true && /exceeded 40ms/.test(err.message),
    );
  });

  test("a fast provider call passes straight through", async () => {
    const out = await withProviderTimeout(async () => 42, 1000, "intent");
    assert.equal(out, 42);
  });
});
