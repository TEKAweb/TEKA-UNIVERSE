import { childDbEnv } from "./db-scope.mjs"; // unique PG schema per file + per spawned child (no-op on SQLite)
/**
 * TEKA UNIVERSE — local engine pipeline tests.
 * Proves the deterministic fallback (teka-local-v1) produces a real, validated
 * artifact through the same ten stages — this is the exact path a serverless
 * deploy without model credentials takes.
 */

import { test, before, describe } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.TEKA_DATA_DIR = mkdtempSync(join(tmpdir(), "teka-local-test-"));

const { db, createAccount, initDb } = await import("../src/db.js");
const { runLocalPipeline } = await import("../src/ai/local.js");
const { validateManifest } = await import("../dist/shared.mjs");
const { newId, nowIso } = await import("../src/util.js");

let userId;

before(async () => {
  await initDb();
  userId = await createAccount({ name: "Local Tester", email: "local@test.teka", passwordHash: "x" });
});

async function seedRun(mode = "prompt_to_website", prompt = "A luxury restaurant website for Ramine, dark and elegant, online reservations") {
  const id = newId("gr");
  await db.run(
    `INSERT INTO generation_runs (id, user_id, mode, prompt, language, status, stages, credits_spent, created_at)
     VALUES (?, ?, ?, ?, 'en', 'running', '[]', 25, ?)`,
    [id, userId, mode, prompt, nowIso()],
  );
  return id;
}

describe("local engine pipeline (teka-local-v1)", () => {
  test("a full run records a succeeded, validated artifact with honest stage timings", async () => {
    const runId = await seedRun();
    const stages = {};
    const events = [];
    const result = await runLocalPipeline({
      db, runId,
      prompt: "A luxury restaurant website for Ramine, dark and elegant, online reservations",
      styleDirection: "luxury",
      language: "en",
      mode: "prompt_to_website",
      isCanceled: () => false,
      markStage: (key, status, ms) => { stages[key] = { status, ms }; },
      event: (stage, message, level) => events.push({ stage, message, level }),
    });

    assert.equal(result.ok, true, `pipeline failed: ${result.error}`);

    // all ten stages ran and completed for real
    for (const key of ["intent", "requirements", "page_plan", "design_system", "components",
      "codegen", "dependency_validation", "compile", "error_detection", "refinement"]) {
      assert.equal(stages[key]?.status, "done", `stage ${key} must be done`);
      assert.ok(stages[key].ms >= 0);
    }

    // the artifact is real and structurally valid
    const row = await db.get("SELECT * FROM generation_runs WHERE id = ?", [runId]);
    assert.equal(row.status, "succeeded");
    assert.equal(row.driver, "teka-local-v1");
    const manifest = JSON.parse(row.result_manifest);
    assert.equal(validateManifest(manifest).length, 0);
    assert.ok(manifest.pages.length >= 1);
    assert.ok(manifest.pages[0].blocks.some((b) => b.type === "hero"));
    assert.ok(manifest.pages[0].blocks.some((b) => b.type === "footer"));

    // honesty: the takeover event is recorded, no token counts are faked
    assert.ok(events.some((e) => e.message.includes("no model gateway configured")));
    assert.equal(row.tokens_in, 0);
    assert.equal(row.tokens_out, 0);
  });

  test("a Persian brief produces RTL output through the same stages", async () => {
    const runId = await seedRun("prompt_to_website", "یک وب‌سایت رستوران لوکس به نام رامین، تاریک و شیک با رزرو آنلاین");
    const result = await runLocalPipeline({
      db, runId,
      prompt: "یک وب‌سایت رستوران لوکس به نام رامین، تاریک و شیک با رزرو آنلاین",
      styleDirection: null, language: null, mode: "prompt_to_website",
      isCanceled: () => false,
      markStage: () => {}, event: () => {},
    });
    assert.equal(result.ok, true, `pipeline failed: ${result.error}`);
    const row = await db.get("SELECT * FROM generation_runs WHERE id = ?", [runId]);
    const manifest = JSON.parse(row.result_manifest);
    assert.equal(manifest.theme.dir, "rtl");
    // v4: Persian sites default to Estedad (display) + Vazirmatn (body)
    assert.equal(manifest.theme.fonts.display, "Estedad");
    assert.equal(manifest.theme.fonts.body, "Vazirmatn");
  });

  test("a canceled run reports honestly and writes no artifact", async () => {
    const runId = await seedRun();
    const result = await runLocalPipeline({
      db, runId, prompt: "portfolio for a photographer", styleDirection: null,
      language: null, mode: "prompt_to_website",
      isCanceled: () => true, markStage: () => {}, event: () => {},
    });
    assert.equal(result.ok, false);
    assert.equal(result.canceled, true);
    const row = await db.get("SELECT status FROM generation_runs WHERE id = ?", [runId]);
    assert.equal(row.status, "running"); // untouched — the caller handles the cancel refund
  });
});
