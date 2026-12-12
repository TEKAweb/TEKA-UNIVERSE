/** Generation runs — credits reserved server-side, real AI pipeline, honest refunds.
 *  Execution is delegated to the durable queue (queue.js): a restart can no
 *  longer orphan a run, and every interruption refunds automatically. */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import {
  db, CREDIT_COSTS, MAX_PROMPT_BYTES, MAX_IMAGE_BYTES, IMAGE_DATA_URL_RE, chargeCredits, grantCredits, walletShape,
  pushActivity,
} from "./db.js";
import { newId, newToken, nowIso, slugify } from "./util.js";
import { runShape, paginate } from "./resources.js";
import { planQuota } from "./projects.js";
import { enqueueGeneration, stageVisionReference } from "./queue.js";
import { requireUnlocked } from "./stargate.js";

const MODES = Object.keys(CREDIT_COSTS);
const STAGES = [
  "intent", "requirements", "page_plan", "design_system", "components",
  "codegen", "dependency_validation", "compile", "error_detection", "refinement",
];

export function generationRoutes() {
  const r = Router();
  r.use(authenticate);

  r.get("/", rateLimit(), (req, res) => {
    const rows = db.prepare(
      "SELECT * FROM generation_runs WHERE user_id = ? ORDER BY created_at DESC",
    ).all(req.user.id);
    res.json(paginate(rows, req));
  });

  r.post("/", rateLimit("generation"), requireUnlocked, (req, res) => {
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

    /* screenshot-to-website: a real reference image, validated server-side */
    let referenceImage = null;
    if (mode === "screenshot_to_website") {
      referenceImage = typeof body.reference_image === "string" ? body.reference_image : "";
      if (!IMAGE_DATA_URL_RE.test(referenceImage)) {
        return res.status(422).json({ message: "reference_image must be a base64 data URL (png, jpeg or webp).", code: "invalid_reference_image" });
      }
      if (Buffer.byteLength(referenceImage, "utf8") > MAX_IMAGE_BYTES) {
        return res.status(422).json({ message: "reference_image is too large — 2 MB maximum.", code: "reference_image_too_large" });
      }
    } else if (body.reference_image) {
      return res.status(422).json({ message: "reference_image is only accepted for the screenshot_to_website mode.", code: "validation_failed" });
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
    const stages = STAGES.map((key) => ({ key, status: "pending", ms: 0 }));
    db.prepare(
      `INSERT INTO generation_runs (id, user_id, mode, prompt, style_direction, language, status, driver, stages, credits_spent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'queued', NULL, ?, ?, ?)`,
    ).run(id, req.user.id, mode, prompt, styleDirection, language ?? "en", JSON.stringify(stages), cost, nowIso());

    // durable queue: the worker claims + executes the run; the client polls GET /generations/:id
    if (referenceImage) stageVisionReference(id, referenceImage);
    enqueueGeneration();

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
    const wasQueued = row.status === "queued";
    db.prepare("UPDATE generation_runs SET status = 'canceled', finished_at = ? WHERE id = ?").run(nowIso(), row.id);
    if (wasQueued) {
      // the worker will never claim a canceled row — refund now, exactly once
      if (row.credits_spent > 0) grantCredits(req.user.id, row.credits_spent, "generation_refund", { mode: row.mode, run: row.id, reason: "canceled" });
    }
    // runs already in flight are refunded by the queue worker when the gateway sees the canceled flag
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
