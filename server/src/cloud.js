/**
 * TEKA UNIVERSE — TEKA Cloud: one-click publish, published-version history,
 * rollback, unpublish — and REAL multi-page serving:
 *
 *   GET /p/:token          → the home page of the active published version
 *   GET /p/:token/<path>   → the page whose manifest path matches (e.g. /about)
 *   GET /p/:token/page/:id → an exact page by manifest id
 *
 * Published sites are served from the versioned snapshot (project_versions
 * row captured at publish time), so later edits never leak into a live site.
 * The same hardened CSP as previews applies everywhere (script-src 'none').
 * Custom domains remain an explicit 501 until DNS verification ships — never
 * faked.
 */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { db, pushActivity, pushNotification, withTransaction } from "./db.js";
import { ah, newId, newToken, nowIso } from "./util.js";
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

function setPublishHeaders(res) {
  res.setHeader("Content-Security-Policy", PUBLISH_CSP);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "public, max-age=60");
}

function publishedNotFound(res, { base = null, live = false } = {}) {
  setPublishHeaders(res);
  res.status(404).type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found</title><style>body{font-family:system-ui,sans-serif;background:#08090F;color:#F5F5FA;display:grid;place-items:center;min-height:100vh;margin:0}main{text-align:center;padding:24px}a{color:#8657FF}p{color:#A7A2BC;max-width:32rem;line-height:1.6}</style>
</head><body><main><h1 style="font-size:28px;margin:0 0 12px">${live ? "This page does not exist (404)" : "This site is not live"}</h1>
<p>${live
    ? "The site is live, but no page exists at this address. Navigation links always point at real pages — this URL was typed or is outdated."
    : "The publish was removed or rolled back — nothing is served at this URL right now."}</p>
${base ? `<p><a href="${base}">Go to the home page →</a></p>` : ""}
</main></body></html>`);
}

function resolvePage(manifest, { pageId = null, pagePath = null } = {}) {
  const pages = Array.isArray(manifest.pages) ? manifest.pages : [];
  if (pageId) return pages.find((p) => p.id === pageId) ?? null;
  if (pagePath === "/" || pagePath === null) {
    return pages.find((p) => p.path === "/") ?? pages[0] ?? null;
  }
  return pages.find((p) => p.path === pagePath) ?? null;
}

async function loadPublished(req, res) {
  const pub = await db.get("SELECT * FROM publishes WHERE token = ? AND active = 1", [req.params.token]);
  if (!pub) return { fail: () => publishedNotFound(res) };
  const project = await db.get("SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL", [pub.project_id]);
  if (!project) return { fail: () => publishedNotFound(res) };
  const versionRow = await db.get(
    "SELECT * FROM project_versions WHERE project_id = ? AND version = ?",
    [project.id, pub.version],
  );
  const manifestSource = versionRow?.manifest ?? project.manifest;
  let manifest;
  try {
    manifest = JSON.parse(manifestSource);
  } catch {
    return { fail: () => res.status(500).json({ message: "Published site render failed.", code: "render_failed" }) };
  }
  return { pub, project, manifest };
}

export function cloudRoutes() {
  const r = Router();
  r.use(authenticate);

  /* one-click publish — snapshots the current manifest as a version, atomically */
  r.post("/:id/publish", rateLimit(), ah(async (req, res) => {
    const row = await findOwned(req, res);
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

    const publishUrl = await withTransaction(async () => {
      const last = await db.get("SELECT MAX(version) AS v FROM project_versions WHERE project_id = ?", [row.id]);
      const version = Number(last?.v ?? 0) + 1;
      const token = newToken();
      const now = nowIso();
      await db.run(
        "INSERT INTO project_versions (project_id, version, message, manifest, created_at) VALUES (?, ?, ?, ?, ?)",
        [row.id, version, "Published to TEKA Cloud", JSON.stringify(manifest), now],
      );
      await db.run("UPDATE publishes SET active = 0 WHERE project_id = ?", [row.id]);
      await db.run(
        "INSERT INTO publishes (id, project_id, version, token, active, created_at, diagnostics) VALUES (?, ?, ?, ?, 1, ?, ?)",
        [newId("pb"), row.id, version, token, now, JSON.stringify(diagnostics)],
      );
      await db.run(
        "UPDATE projects SET published_version = ?, published_token = ?, published_at = ?, status = 'published', updated_at = ? WHERE id = ?",
        [version, token, now, now, row.id],
      );
      return { publish_url: `/p/${token}`, version, published_at: now };
    });

    await pushActivity(req.user.id, "cloud.published", "project", row.id, { version: publishUrl.version });
    await pushNotification(req.user.id, "cloud_published", "Site published",
      `"${row.name}" v${publishUrl.version} is live on TEKA Cloud with ${manifest.pages.length} page(s). The public URL is ready to share.`);
    res.status(201).json({ ...publishUrl, state: "live", diagnostics });
  }));

  /* published-version history */
  r.get("/:id/publishes", rateLimit(), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    const rows = await db.all(
      "SELECT * FROM publishes WHERE project_id = ? ORDER BY created_at DESC",
      [row.id],
    );
    res.json({
      data: rows.map((p) => ({
        id: p.id, version: p.version, token: p.token, active: Boolean(p.active),
        publish_url: `/p/${p.token}`, published_at: p.created_at,
        diagnostics: p.diagnostics ? JSON.parse(p.diagnostics) : null,
      })),
      current: row.published_version ?? null,
    });
  }));

  /* rollback — repoint the live URL at an older published version */
  r.post("/:id/publishes/:version/rollback", rateLimit(), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    const target = await db.get(
      "SELECT * FROM publishes WHERE project_id = ? AND version = ?",
      [row.id, Number(req.params.version)],
    );
    if (!target) return res.status(404).json({ message: "Published version not found.", code: "not_found" });
    const now = nowIso();
    await withTransaction(async () => {
      await db.run("UPDATE publishes SET active = 0 WHERE project_id = ?", [row.id]);
      await db.run("UPDATE publishes SET active = 1 WHERE id = ?", [target.id]);
      await db.run(
        "UPDATE projects SET published_version = ?, published_token = ?, published_at = ?, updated_at = ? WHERE id = ?",
        [target.version, target.token, now, now, row.id],
      );
    });
    await pushActivity(req.user.id, "cloud.rolled_back", "project", row.id, { version: target.version });
    res.json({ publish_url: `/p/${target.token}`, version: target.version, state: "live" });
  }));

  /* unpublish — the public URL stops resolving (the version snapshot remains) */
  r.delete("/:id/publishes", rateLimit(), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    await withTransaction(async () => {
      await db.run("UPDATE publishes SET active = 0 WHERE project_id = ?", [row.id]);
      await db.run(
        "UPDATE projects SET published_version = NULL, published_token = NULL, published_at = NULL, status = CASE WHEN status = 'published' THEN 'draft' ELSE status END, updated_at = ? WHERE id = ?",
        [nowIso(), row.id],
      );
    });
    await pushActivity(req.user.id, "cloud.unpublished", "project", row.id, {});
    res.json({ state: "unpublished" });
  }));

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

  r.get("/:token", ah(async (req, res) => {
    const loaded = await loadPublished(req, res);
    if (loaded.fail) return loaded.fail();
    const { manifest } = loaded;
    const page = resolvePage(manifest);
    if (!page) return res.status(404).json({ message: "This published site has no pages.", code: "not_found" });
    setPublishHeaders(res);
    res.type("html").send(manifestToHtml(manifest, page.id, { mode: "static", linkBase: `/p/${req.params.token}` }));
  }));

  r.get("/:token/page/:pageId", ah(async (req, res) => {
    const loaded = await loadPublished(req, res);
    if (loaded.fail) return loaded.fail();
    const { manifest } = loaded;
    const page = resolvePage(manifest, { pageId: req.params.pageId });
    if (!page) return publishedNotFound(res, { base: `/p/${req.params.token}`, live: true });
    setPublishHeaders(res);
    res.type("html").send(manifestToHtml(manifest, page.id, { mode: "static", linkBase: `/p/${req.params.token}` }));
  }));

  r.get("/:token/*", ah(async (req, res) => {
    const sub = String(req.params[0] ?? "").replace(/^\/+|\/+$/g, "");
    if (!sub || sub === "page") return res.redirect(`/p/${req.params.token}`);
    const loaded = await loadPublished(req, res);
    if (loaded.fail) return loaded.fail();
    const { manifest } = loaded;
    const page = sub.startsWith("page/")
      ? resolvePage(manifest, { pageId: sub.slice(5) })
      : resolvePage(manifest, { pagePath: `/${sub}` });
    if (!page) return publishedNotFound(res, { base: `/p/${req.params.token}`, live: true });
    setPublishHeaders(res);
    res.type("html").send(manifestToHtml(manifest, page.id, { mode: "static", linkBase: `/p/${req.params.token}` }));
  }));

  return r;
}
