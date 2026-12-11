/** Generation runs — credits reserved server-side, real AI pipeline, honest refunds. */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import {
  db, CREDIT_COSTS, MAX_PROMPT_BYTES, chargeCredits, grantCredits, walletShape,
  pushNotification, pushActivity,
} from "./db.js";
import { newId, newToken, nowIso, slugify } from "./util.js";
import { runShape, paginate } from "./resources.js";
import { planQuota } from "./projects.js";
import { Gateway, STAGE_KEYS } from "./ai/gateway.js";

const MODES = Object.keys(CREDIT_COSTS);
const STAGE_SET = new Set(STAGE_KEYS);

export function generationRoutes() {
  const r = Router();
  r.use(authenticate);

  r.get("/", rateLimit(), (req, res) => {
    const rows = db.prepare(
      "SELECT * FROM generation_runs WHERE user_id = ? ORDER BY created_at DESC",
    ).all(req.user.id);
    res.json(paginate(rows, req));
  });

  r.post("/", rateLimit("generation"), (req, res) => {
    const body = req.body ?? {};
    const mode = MODES.includes(body.mode) ? body.mode : null;
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    const styleDirection = typeof body.style_direction === "string" && body.style_direction !== "auto" ? body.style_direction : null;
    const language = body.language === "fa" || body.language === "en" ? body.language : null;

    if (!mode) return res.status(422).json({ message: "Unknown generation mode.", code: "validation_failed" });
    if (prompt.length < 3) return res.status(422).json({ message: "Describe the website in at least a few words.", code: "validation_failed" });
    if (Buffer.byteLength(prompt, "utf8") > MAX_PROMPT_BYTES) {
      return res.status(422).json({ message: "Prompt is too long — 8 KB maximum.", code: "prompt_too_large" });
    }

    const cost = CREDIT_COSTS[mode];
    const balance = chargeCredits(req.user.id, cost, "generation_charge", { mode });
    if (balance === null) {
      const w = walletShape(req.user.id);
      return res.status(402).json({
        message: `Not enough credits: this run costs ${cost}, the wallet holds ${w.balance}.`,
        code: "insufficient_credits",
      });
    }

    const id = newId("gr");
    const stages = STAGE_KEYS.map((key) => ({ key, status: "pending", ms: 0 }));
    db.prepare(
      `INSERT INTO generation_runs (id, user_id, mode, prompt, style_direction, language, status, driver, stages, credits_spent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'queued', NULL, ?, ?, ?)`,
    ).run(id, req.user.id, mode, prompt, styleDirection, language ?? "en", JSON.stringify(stages), cost, nowIso());

    // run the real pipeline in-process; the client polls GET /generations/:id
    const gateway = new Gateway(db, id, { styleDirection, language, mode, prompt });
    void gateway.run().then((result) => {
      if (!result.ok) {
        grantCredits(req.user.id, cost, "generation_refund", { mode, run: id, reason: result.canceled ? "canceled" : "failed" });
        const row = db.prepare("SELECT * FROM generation_runs WHERE id = ?").get(id);
        pushNotification(req.user.id, result.canceled ? "generation_canceled" : "generation_failed",
          result.canceled ? "Generation canceled" : "Generation failed",
          result.canceled ? "The run was canceled and the credits were refunded." : `Error: ${result.error} Credits were refunded automatically.`);
      } else {
        const row = db.prepare("SELECT * FROM generation_runs WHERE id = ?").get(id);
        pushNotification(req.user.id, "generation_succeeded", "Generation finished",
          `Run for "${row.mode.replace(/_/g, " ")}" succeeded — ${JSON.parse(row.result_pages ?? "[]").length} page(s) ready to accept.`);
        pushActivity(req.user.id, "generation.succeeded", "generation_run", id, { mode, driver: row.driver, tokens_in: row.tokens_in, tokens_out: row.tokens_out });
      }
    }).catch((err) => {
      // belt & braces: the gateway itself catches, but never lose a refund
      grantCredits(req.user.id, cost, "generation_refund", { mode, run: id, reason: "crashed" });
      db.prepare("UPDATE generation_runs SET status = 'failed', error = ?, finished_at = ? WHERE id = ? AND status NOT IN ('succeeded','failed','canceled')")
        .run(String(err?.message ?? err).slice(0, 500), nowIso(), id);
    });

    const row = db.prepare("SELECT * FROM generation_runs WHERE id = ?").get(id);
    res.status(201).json(runShape(row, { withEvents: true }));
  });

  r.get("/:id", rateLimit(), (req, res) => {
    const row = db.prepare(
      "SELECT * FROM generation_runs WHERE id = ? AND user_id = ?",
    ).get(req.params.id, req.user.id);
    if (!row) return res.status(404).json({ message: "Run not found.", code: "not_found" });
    res.json(runShape(row, { withEvents: true }));
  });

  r.post("/:id/cancel", rateLimit(), (req, res) => {
    const row = db.prepare(
      "SELECT * FROM generation_runs WHERE id = ? AND user_id = ?",
    ).get(req.params.id, req.user.id);
    if (!row) return res.status(404).json({ message: "Run not found.", code: "not_found" });
    if (!["queued", "running"].includes(row.status)) {
      return res.status(409).json({ message: `Run is already ${row.status} — cannot cancel.`, code: "not_cancelable" });
    }
    db.prepare("UPDATE generation_runs SET status = 'canceled', finished_at = ? WHERE id = ?").run(nowIso(), row.id);
    // refund handled by the pipeline's completion callback when it notices the flag
    res.json(runShape(db.prepare("SELECT * FROM generation_runs WHERE id = ?").get(row.id), { withEvents: true }));
  });

  r.post("/:id/accept", rateLimit(), (req, res) => {
    const row = db.prepare(
      "SELECT * FROM generation_runs WHERE id = ? AND user_id = ?",
    ).get(req.params.id, req.user.id);
    if (!row) return res.status(404).json({ message: "Run not found.", code: "not_found" });
    if (row.status !== "succeeded" || !row.result_manifest) {
      return res.status(422).json({ message: "The run has no succeeded result to accept.", code: "no_result" });
    }
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    if (!name) return res.status(422).json({ message: "Give the project a name.", code: "validation_failed" });

    const quota = planQuota(req.user.id);
    const count = db.prepare("SELECT COUNT(*) AS c FROM projects WHERE user_id = ? AND deleted_at IS NULL").get(req.user.id).c;
    if (count >= quota.max_projects) {
      return res.status(422).json({ message: `Your ${quota.name} plan allows ${quota.max_projects} projects.`, code: "quota_exceeded" });
    }

    const projectId = newId("pr");
    const now = nowIso();
    const previewToken = newToken();
    const manifest = typeof row.result_manifest === "string" ? JSON.parse(row.result_manifest) : row.result_manifest;
    db.prepare(
      `INSERT INTO projects (id, user_id, name, slug, description, category, status, tech_stack, theme_direction, manifest, preview_token, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?)`,
    ).run(
      projectId, req.user.id, name, slugify(name), null,
      ["website", "landing", "portfolio", "shop", "dashboard", "blog", "other"].includes(req.body?.category) ? req.body.category : "website",
      JSON.stringify({ framework: "teka-static", css: "custom" }),
      manifest.theme?.direction ?? null, JSON.stringify(manifest), previewToken, now, now,
    );
    db.prepare("INSERT INTO project_versions (project_id, version, message, manifest, created_at) VALUES (?, 1, ?, ?, ?)")
      .run(projectId, "Generated by AI run " + row.id, JSON.stringify(manifest), now);
    db.prepare("UPDATE generation_runs SET preview_token = ? WHERE id = ?").run(previewToken, row.id);
    pushActivity(req.user.id, "generation.accepted", "project", projectId, { run: row.id, name });
    const project = db.prepare("SELECT * FROM projects WHERE id = ?").get(projectId);
    res.status(201).json({
      id: project.id, name: project.name, slug: project.slug, description: null,
      category: project.category, status: project.status,
      tech_stack: JSON.parse(project.tech_stack), updated_at: project.updated_at,
      last_opened_at: null, preview_url: `/preview/${previewToken}`,
      theme_direction: project.theme_direction, page_count: manifest.pages.length,
      manifest, created_at: project.created_at,
    });
  });

  return r;
}
