/**
 * TEKA UNIVERSE — AI surface routes: natural-language edit, design critic,
 * TEKA Agent, Figma import. Every route is ownership-scoped and versioned.
 */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { ah, newId, nowIso } from "./util.js";
import { db, CREDIT_COSTS, chargeCredits, grantCredits, pushActivity } from "./db.js";
import { critiqueManifest, applyCriticFixes, saveManifestVersion } from "./intelligence.js";
import { runAiEdit } from "./ai/edit.js";
import { startAgentRun, executeAgentRun, agentRunShape } from "./agent.js";
import { importFromFigma } from "./figma.js";
import { requireUnlocked } from "./stargate.js";
import { validateManifest } from "../dist/shared.mjs";

async function findOwned(req, res) {
  const row = await db.get(
    "SELECT * FROM projects WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
    [req.params.id, req.user.id],
  );
  if (!row) {
    res.status(404).json({ message: "Project not found.", code: "not_found" });
    return null;
  }
  return row;
}

export function aiRoutes() {
  const r = Router();
  r.use(authenticate);

  /* ── AI Builder: natural-language edit (structure-preserving) ── */
  r.post("/projects/:id/edit", rateLimit("generation"), requireUnlocked, ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    const instruction = typeof req.body?.instruction === "string" ? req.body.instruction.trim() : "";
    const pageId = typeof req.body?.page_id === "string" ? req.body.page_id : null;
    if (instruction.length < 3) {
      return res.status(422).json({ message: "Describe the change in a few words.", code: "validation_failed" });
    }
    if (Buffer.byteLength(instruction, "utf8") > 4096) {
      return res.status(422).json({ message: "Instruction is too long — 4 KB maximum.", code: "validation_failed" });
    }
    /* The canvas is the source of truth: the client sends its current (possibly
       unsaved) manifest and the AI edits THAT; the stored copy is only the
       fallback for clients that do not send one. */
    const stored = JSON.parse(row.manifest);
    const clientManifest = req.body?.manifest;
    const manifest = clientManifest && typeof clientManifest === "object" && validateManifest(clientManifest).length === 0
      ? JSON.parse(JSON.stringify(clientManifest))
      : stored;
    if (!manifest.pages?.length) {
      return res.status(422).json({ message: "The project has no pages to edit yet.", code: "empty_project" });
    }
    /* preview=true: run the edit, validate it, and return the proposed manifest
       WITHOUT saving anything — the user accepts (canvas commit → autosave) or
       rejects (POST /edit/reject refunds the charge exactly once) */
    const previewOnly = req.body?.preview === true;

    const cost = CREDIT_COSTS.ai_redesign;
    const chargeKey = `ai-edit:${req.user.id}:${newId("k")}`;
    const balance = await chargeCredits(req.user.id, cost, "ai_edit_charge", { project: row.id, preview: previewOnly }, { idempotencyKey: chargeKey });
    if (balance === null) {
      return res.status(402).json({
        message: `Not enough credits: an AI edit costs ${cost}.`,
        code: "insufficient_credits",
      });
    }

    try {
      const result = await runAiEdit({ manifest: JSON.parse(JSON.stringify(manifest)), instruction, pageId });
      if (!result.ok) {
        await grantCredits(req.user.id, cost, "ai_edit_refund", { project: row.id, reason: "no_change" });
        return res.status(422).json({ message: result.error, code: "edit_not_applicable", driver: result.driver });
      }
      const errs = validateManifest(result.manifest);
      if (errs.length) {
        await grantCredits(req.user.id, cost, "ai_edit_refund", { project: row.id, reason: "invalid_result" });
        return res.status(500).json({ message: "The edit failed validation and was rolled back — credits refunded.", code: "edit_invalid" });
      }
      if (previewOnly) {
        return res.json({
          manifest: result.manifest, driver: result.driver, applied: result.applied, skipped: result.skipped,
          credits_spent: cost, preview: true, charge_key: chargeKey,
        });
      }
      const version = await saveManifestVersion(row, result.manifest, `AI edit: ${instruction.slice(0, 60)}`, req.user.id);
      await pushActivity(req.user.id, "ai.edit", "project", row.id, { version, driver: result.driver, applied: result.applied });
      res.json({
        manifest: result.manifest,
        version,
        driver: result.driver,
        applied: result.applied,
        skipped: result.skipped,
        credits_spent: cost,
      });
    } catch (err) {
      await grantCredits(req.user.id, cost, "ai_edit_refund", { project: row.id, reason: "failed" });
      res.status(500).json({ message: `The edit engine failed: ${String(err?.message ?? err).slice(0, 160)}`, code: "edit_failed" });
    }
  }));

  /* ── Design Intelligence: critic ── */
  /* Rejecting a previewed edit refunds its charge — idempotent per charge key,
     and only for charges that belong to the calling user. */
  r.post("/projects/:id/edit/reject", rateLimit("generation"), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    const key = typeof req.body?.charge_key === "string" ? req.body.charge_key : "";
    if (!key.startsWith(`ai-edit:${req.user.id}:`)) {
      return res.status(422).json({ message: "Unknown preview charge.", code: "validation_failed" });
    }
    const refund = await grantCredits(req.user.id, CREDIT_COSTS.ai_redesign, "ai_edit_refund", { project: row.id, reason: "rejected" }, { idempotencyKey: `refund:${key}` });
    res.json({ refunded: refund.already_applied ? 0 : CREDIT_COSTS.ai_redesign, balance: refund.balance });
  }));

  r.post("/projects/:id/critic", rateLimit(), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    const manifest = JSON.parse(row.manifest);
    if (!manifest.pages?.length) {
      return res.status(422).json({ message: "The project has no pages to audit yet.", code: "empty_project" });
    }
    res.json(critiqueManifest(manifest));
  }));

  r.post("/projects/:id/critic/apply", rateLimit(), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    const codes = Array.isArray(req.body?.fix_codes) ? req.body.fix_codes.filter((c) => typeof c === "string").slice(0, 8) : [];
    if (!codes.length) {
      return res.status(422).json({ message: "Pick at least one fix to apply.", code: "validation_failed" });
    }
    const manifest = JSON.parse(row.manifest);
    const critic = critiqueManifest(manifest);
    const { manifest: next, applied, changes } = applyCriticFixes(manifest, codes, critic.findings);
    if (!applied.length) {
      return res.status(422).json({ message: "None of the chosen fixes were applicable.", code: "no_changes" });
    }
    const version = await saveManifestVersion(row, next, `Design Intelligence: ${changes.slice(0, 2).join(", ")}`, req.user.id);
    await pushActivity(req.user.id, "ai.critic_applied", "project", row.id, { version, applied });
    res.json({ manifest: next, applied, changes, version, critique: critiqueManifest(next) });
  }));

  /* ── TEKA Agent ── */
  r.post("/projects/:id/agent", rateLimit("generation"), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    const manifest = JSON.parse(row.manifest);
    if (!manifest.pages?.length) {
      return res.status(422).json({ message: "The agent needs a project with pages to analyze.", code: "empty_project" });
    }
    const active = await db.get(
      "SELECT id FROM agent_runs WHERE project_id = ? AND status = 'awaiting_approval' ORDER BY created_at DESC LIMIT 1",
      [row.id],
    );
    if (active) {
      const existing = await db.get("SELECT * FROM agent_runs WHERE id = ?", [active.id]);
      return res.status(409).json({ message: "An agent run is already awaiting your approval.", code: "agent_active", run: agentRunShape(existing) });
    }
    res.status(201).json(await startAgentRun(row, req.user.id));
  }));

  r.get("/projects/:id/agent", rateLimit(), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    const latest = await db.get(
      "SELECT * FROM agent_runs WHERE project_id = ? ORDER BY created_at DESC LIMIT 1",
      [row.id],
    );
    res.json(latest ? agentRunShape(latest) : null);
  }));

  r.get("/agent/:runId", rateLimit(), ah(async (req, res) => {
    const run = await db.get(
      "SELECT * FROM agent_runs WHERE id = ? AND user_id = ?",
      [req.params.runId, req.user.id],
    );
    if (!run) return res.status(404).json({ message: "Agent run not found.", code: "not_found" });
    res.json(agentRunShape(run));
  }));

  r.post("/agent/:runId/execute", rateLimit(), ah(async (req, res) => {
    const run = await db.get(
      "SELECT * FROM agent_runs WHERE id = ? AND user_id = ?",
      [req.params.runId, req.user.id],
    );
    if (!run) return res.status(404).json({ message: "Agent run not found.", code: "not_found" });
    const project = await db.get("SELECT * FROM projects WHERE id = ?", [run.project_id]);
    const approved = Array.isArray(req.body?.step_ids) ? req.body.step_ids : null;
    const result = await executeAgentRun(run, project, req.user.id, approved);
    if (!result.ok) return res.status(409).json({ message: result.error, code: "not_executable" });
    const fresh = await db.get("SELECT * FROM agent_runs WHERE id = ?", [run.id]);
    res.json(agentRunShape(fresh));
  }));

  r.post("/agent/:runId/dismiss", rateLimit(), ah(async (req, res) => {
    const run = await db.get(
      "SELECT * FROM agent_runs WHERE id = ? AND user_id = ?",
      [req.params.runId, req.user.id],
    );
    if (!run) return res.status(404).json({ message: "Agent run not found.", code: "not_found" });
    if (run.status !== "awaiting_approval") {
      return res.status(409).json({ message: `Run is already ${run.status}.`, code: "not_dismissible" });
    }
    await db.run("UPDATE agent_runs SET status = 'dismissed', finished_at = ? WHERE id = ?", [nowIso(), run.id]);
    res.json(agentRunShape(await db.get("SELECT * FROM agent_runs WHERE id = ?", [run.id])));
  }));

  /* ── Figma import (real REST integration; token per request or env) ── */
  r.post("/import/figma", rateLimit("generation"), requireUnlocked, ah(async (req, res) => {
    const url = typeof req.body?.url === "string" ? req.body.url : "";
    const fileKey = typeof req.body?.file_key === "string" && req.body.file_key
      ? req.body.file_key
      : (url.match(/figma\.com\/(?:file|design)\/([A-Za-z0-9]+)/) ?? [])[1] ?? null;
    if (!fileKey) {
      return res.status(422).json({ message: "Provide a Figma file URL or file_key.", code: "validation_failed" });
    }
    const token = typeof req.body?.token === "string" && req.body.token ? req.body.token : process.env.FIGMA_TOKEN ?? null;
    if (!token) {
      return res.status(422).json({
        message: "A Figma personal access token is required — pass it per request; it is used once and never stored.",
        code: "figma_token_required",
      });
    }

    try {
      const { manifest, source } = await importFromFigma({ fileKey, token });
      const errs = validateManifest(manifest);
      if (errs.length) {
        return res.status(422).json({ message: `The imported design could not be mapped onto TEKA blocks: ${errs[0]}`, code: "figma_unusable" });
      }

      const { planQuota } = await import("./projects.js");
      const quota = await planQuota(req.user.id);
      const count = Number((await db.get("SELECT COUNT(*) AS c FROM projects WHERE user_id = ? AND deleted_at IS NULL", [req.user.id])).c);
      if (count >= quota.max_projects) {
        return res.status(422).json({ message: `Your ${quota.name} plan allows ${quota.max_projects} projects.`, code: "quota_exceeded" });
      }

      const name = typeof req.body?.name === "string" && req.body.name.trim() ? req.body.name.trim().slice(0, 120) : source.name.slice(0, 120) || "Figma import";
      const id = newId("pr");
      const now = nowIso();
      const { newToken, slugify } = await import("./util.js");
      await db.run(
        `INSERT INTO projects (id, user_id, name, slug, description, category, status, tech_stack, theme_direction, manifest, preview_token, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'website', 'draft', ?, ?, ?, ?, ?, ?)`,
        [id, req.user.id, name, slugify(name), `Imported from Figma file ${fileKey}`,
          JSON.stringify({ framework: "teka-static", css: "custom", source: "figma", file: fileKey }),
          manifest.theme?.direction ?? null, JSON.stringify(manifest), newToken(), now, now],
      );
      await db.run(
        "INSERT INTO project_versions (project_id, version, message, manifest, created_at) VALUES (?, 1, ?, ?, ?)",
        [id, "Imported from Figma", JSON.stringify(manifest), now],
      );
      await pushActivity(req.user.id, "project.imported_figma", "project", id, { file: fileKey, frames: manifest.pages.length });
      const project = await db.get("SELECT * FROM projects WHERE id = ?", [id]);
      res.status(201).json({
        id: project.id, name: project.name, slug: project.slug,
        category: project.category, status: project.status,
        preview_url: `/preview/${project.preview_token}`,
        page_count: manifest.pages.length, manifest, created_at: now,
      });
    } catch (err) {
      const status = err?.figmaStatus ?? 502;
      res.status(status).json({
        message: `Figma import failed: ${String(err?.message ?? err).slice(0, 200)}`,
        code: err?.figmaStatus === 403 ? "figma_forbidden" : "figma_failed",
      });
    }
  }));

  return r;
}
