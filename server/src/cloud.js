/**
 * TEKA UNIVERSE — TEKA Cloud: one-click publish, published-version history,
 * rollback, unpublish. Published sites are served from /p/:token with the same
 * hardened CSP as previews (script-src 'none'). Custom domains are an explicit
 * 501 until DNS verification ships — never faked.
 */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { db, pushActivity, pushNotification } from "./db.js";
import { newId, newToken, nowIso } from "./util.js";
import { validateManifest, manifestToHtml } from "../dist/shared.mjs";
import { critiqueManifest } from "./intelligence.js";

const PUBLISH_CSP = [
  "default-src 'none'",
  "style-src 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com data:",
  "img-src data:",
  "script-src 'none'",
  "object-src 'none'",
  "form-action 'none'",
  "connect-src 'none'",
  "frame-ancestors 'self'",
  "base-uri 'none'",
].join("; ");

function findOwned(req, res) {
  const row = db.prepare(
    "SELECT * FROM projects WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
  ).get(req.params.id, req.user.id);
  if (!row) {
    res.status(404).json({ message: "Project not found.", code: "not_found" });
    return null;
  }
  return row;
}

export function cloudRoutes() {
  const r = Router();
  r.use(authenticate);

  /* one-click publish — snapshots the current manifest as a version */
  r.post("/:id/publish", rateLimit(), (req, res) => {
    const row = findOwned(req, res);
    if (!row) return;
    const manifest = JSON.parse(row.manifest);
    if (!manifest.pages?.length) {
      return res.status(422).json({ message: "Nothing to publish — the project has no pages yet.", code: "empty_project" });
    }
    const errs = validateManifest(manifest);
    if (errs.length) {
      return res.status(422).json({ message: `Cannot publish an invalid manifest: ${errs[0]}`, code: "invalid_manifest" });
    }

    /* build diagnostics (spec §8): every page must really compile, plus a
       design-critic snapshot — stored with the publish, returned in history */
    const t0 = Date.now();
    const pageChecks = [];
    for (const page of manifest.pages) {
      try {
        const html = manifestToHtml(manifest, page.id, { mode: "static" });
        pageChecks.push({
          page: page.name,
          ok: /<\/html>\s*$/i.test(html.trim()),
          bytes: html.length,
        });
      } catch (err) {
        return res.status(422).json({
          message: `Publish blocked — page "${page.name}" failed to compile: ${String(err?.message ?? err).slice(0, 200)}`,
          code: "build_failed",
        });
      }
    }
    const critic = critiqueManifest(manifest);
    const diagnostics = {
      checked_at: nowIso(),
      manifest_valid: true,
      structural_errors: 0,
      pages: pageChecks,
      design_score: critic.score,
      critical_findings: critic.findings.filter((f) => f.severity === "critical").length,
      duration_ms: Date.now() - t0,
    };

    const last = db.prepare("SELECT MAX(version) AS v FROM project_versions WHERE project_id = ?").get(row.id).v ?? 0;
    const version = last + 1;
    const token = newToken();
    const now = nowIso();
    db.prepare("INSERT INTO project_versions (project_id, version, message, manifest, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(row.id, version, "Published to TEKA Cloud", JSON.stringify(manifest), now);
    db.prepare("UPDATE publishes SET active = 0 WHERE project_id = ?").run(row.id);
    db.prepare(
      "INSERT INTO publishes (id, project_id, version, token, active, created_at, diagnostics) VALUES (?, ?, ?, ?, 1, ?, ?)",
    ).run(newId("pb"), row.id, version, token, now, JSON.stringify(diagnostics));
    db.prepare(
      "UPDATE projects SET published_version = ?, published_token = ?, published_at = ?, status = 'published', updated_at = ? WHERE id = ?",
    ).run(version, token, now, now, row.id);
    pushActivity(req.user.id, "cloud.published", "project", row.id, { version });
    pushNotification(req.user.id, "cloud_published", "Site published",
      `"${row.name}" v${version} is live on TEKA Cloud. The public URL is ready to share.`);
    res.status(201).json({
      publish_url: `/p/${token}`,
      version,
      published_at: now,
      state: "live",
      diagnostics,
    });
  });

  /* published-version history */
  r.get("/:id/publishes", rateLimit(), (req, res) => {
    const row = findOwned(req, res);
    if (!row) return;
    const rows = db.prepare(
      "SELECT * FROM publishes WHERE project_id = ? ORDER BY created_at DESC",
    ).all(row.id);
    res.json({
      data: rows.map((p) => ({
        id: p.id, version: p.version, token: p.token, active: Boolean(p.active),
        publish_url: `/p/${p.token}`, published_at: p.created_at,
        diagnostics: p.diagnostics ? JSON.parse(p.diagnostics) : null,
      })),
      current: row.published_version ?? null,
    });
  });

  /* rollback — repoint the live URL at an older published version */
  r.post("/:id/publishes/:version/rollback", rateLimit(), (req, res) => {
    const row = findOwned(req, res);
    if (!row) return;
    const target = db.prepare(
      "SELECT * FROM publishes WHERE project_id = ? AND version = ?",
    ).get(row.id, Number(req.params.version));
    if (!target) return res.status(404).json({ message: "Published version not found.", code: "not_found" });
    const now = nowIso();
    db.prepare("UPDATE publishes SET active = 0 WHERE project_id = ?").run(row.id);
    db.prepare("UPDATE publishes SET active = 1 WHERE id = ?").run(target.id);
    db.prepare(
      "UPDATE projects SET published_version = ?, published_token = ?, published_at = ?, updated_at = ? WHERE id = ?",
    ).run(target.version, target.token, now, now, row.id);
    pushActivity(req.user.id, "cloud.rolled_back", "project", row.id, { version: target.version });
    res.json({ publish_url: `/p/${target.token}`, version: target.version, state: "live" });
  });

  /* unpublish — the public URL stops resolving */
  r.delete("/:id/publishes", rateLimit(), (req, res) => {
    const row = findOwned(req, res);
    if (!row) return;
    db.prepare("UPDATE publishes SET active = 0 WHERE project_id = ?").run(row.id);
    db.prepare("UPDATE projects SET published_version = NULL, published_token = NULL, published_at = NULL, status = CASE WHEN status = 'published' THEN 'draft' ELSE status END, updated_at = ? WHERE id = ?")
      .run(nowIso(), row.id);
    pushActivity(req.user.id, "cloud.unpublished", "project", row.id, {});
    res.json({ state: "unpublished" });
  });

  /* custom domains — honest gate until DNS verification ships */
  r.post("/:id/domains", rateLimit(), (_req, res) => {
    res.status(501).json({
      message: "Custom domains are not wired to a DNS provider yet. Publishing on the built-in /p URL works today.",
      code: "domains_pending_integration",
    });
  });

  return r;
}

/** Public serving of published sites — token lookup only, no user context. */
export function publicCloudRoutes() {
  const r = Router();

  r.get("/:token", (req, res) => {
    const pub = db.prepare(
      "SELECT * FROM publishes WHERE token = ? AND active = 1",
    ).get(req.params.token);
    if (!pub) return res.status(404).json({ message: "This published site does not exist or is no longer live.", code: "not_found" });
    const project = db.prepare(
      "SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL",
    ).get(pub.project_id);
    if (!project) return res.status(404).json({ message: "This published site does not exist or is no longer live.", code: "not_found" });
    const versionRow = db.prepare(
      "SELECT * FROM project_versions WHERE project_id = ? AND version = ?",
    ).get(project.id, pub.version);
    const manifestSource = versionRow?.manifest ?? project.manifest;
    let html;
    try {
      const manifest = JSON.parse(manifestSource);
      const pageId = manifest.pages?.[0]?.id;
      if (!pageId) return res.status(404).json({ message: "This published site has no pages.", code: "not_found" });
      html = manifestToHtml(manifest, pageId, { mode: "static" });
    } catch {
      return res.status(500).json({ message: "Published site render failed.", code: "render_failed" });
    }
    res.setHeader("Content-Security-Policy", PUBLISH_CSP);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "public, max-age=60");
    res.type("html").send(html);
  });

  return r;
}
