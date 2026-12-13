/**
 * Public preview runtime — multi-page, refresh-safe, script-free.
 *
 *   GET /preview/:token              → the home page (path "/")
 *   GET /preview/:token/page/:pageId → an exact page by its manifest id
 *   GET /preview/:token/<path>       → the page whose manifest path matches
 *                                      (e.g. /preview/abc/about)
 *
 * Isolation guarantees:
 *   - strict CSP: scripts are outright banned (static renders carry zero
 *     <script>, so script-src 'none' is enforced — no 'unsafe-inline' escape)
 *   - sandboxed framing flags + referrer policy
 *   - token lookup only; no user context, no mutation endpoints
 *   - navigation links between generated pages are rewritten onto the
 *     preview base (linkBase) so a multi-page site is actually navigable
 */

import { Router } from "express";
import { db } from "./db.js";
import { ah } from "./util.js";
import { manifestToHtml } from "../dist/shared.mjs";

const CSP = [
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

function setSecurityHeaders(res) {
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
}

/** Honest, script-free 404 — never a bare JSON error for a browsing human. */
function notFoundPage(res, { previewBase = null } = {}) {
  setSecurityHeaders(res);
  res.status(404).type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found</title><style>body{font-family:system-ui,sans-serif;background:#08090F;color:#F5F5FA;display:grid;place-items:center;min-height:100vh;margin:0}main{text-align:center;padding:24px}a{color:#8657FF}p{color:#A7A2BC;max-width:32rem;line-height:1.6}</style>
</head><body><main><h1 style="font-size:28px;margin:0 0 12px">This page does not exist (404)</h1>
<p>The site was published from TEKA UNIVERSE, but no page lives at this address. Navigation links always point at real pages — this URL was typed or is outdated.</p>
${previewBase ? `<p><a href="${previewBase}">Go to the home page →</a></p>` : ""}
</main></body></html>`);
}

/** Renders one page of a manifest with preview-safe headers. */
function renderManifestPage(res, manifest, page, linkBase, status = 200) {
  const html = manifestToHtml(manifest, page.id, { mode: "static", linkBase });
  setSecurityHeaders(res);
  res.status(status).type("html").send(html);
}

/** Resolves a page by manifest id, then by path; "/" falls back to the first page. */
function resolvePage(manifest, { pageId = null, pagePath = null } = {}) {
  const pages = Array.isArray(manifest.pages) ? manifest.pages : [];
  if (pageId) return pages.find((p) => p.id === pageId) ?? null;
  if (pagePath === "/" || pagePath === null) {
    return pages.find((p) => p.path === "/") ?? pages[0] ?? null;
  }
  return pages.find((p) => p.path === pagePath) ?? null;
}

export function previewRoutes() {
  const r = Router();

  r.get("/:token", ah(async (req, res) => {
    const row = await db.get("SELECT * FROM projects WHERE preview_token = ? AND deleted_at IS NULL", [req.params.token]);
    if (!row) return notFoundPage(res);
    let manifest;
    try {
      manifest = JSON.parse(row.manifest);
    } catch {
      return res.status(500).json({ message: "Preview render failed.", code: "render_failed" });
    }
    const page = resolvePage(manifest);
    if (!page) return res.status(404).json({ message: "This project has no pages yet.", code: "not_found" });
    renderManifestPage(res, manifest, page, `/preview/${req.params.token}`);
  }));

  r.get("/:token/page/:pageId", ah(async (req, res) => {
    const row = await db.get("SELECT * FROM projects WHERE preview_token = ? AND deleted_at IS NULL", [req.params.token]);
    if (!row) return notFoundPage(res);
    let manifest;
    try {
      manifest = JSON.parse(row.manifest);
    } catch {
      return res.status(500).json({ message: "Preview render failed.", code: "render_failed" });
    }
    const page = resolvePage(manifest, { pageId: req.params.pageId });
    if (!page) return notFoundPage(res, { previewBase: `/preview/${req.params.token}` });
    renderManifestPage(res, manifest, page, `/preview/${req.params.token}`);
  }));

  /* any other sub-path — a real manifest page path, or an honest 404 */
  r.get("/:token/*", ah(async (req, res) => {
    const sub = String(req.params[0] ?? "").replace(/^\/+|\/+$/g, "");
    if (!sub || sub === "page") return res.redirect(`/preview/${req.params.token}`);
    const row = await db.get("SELECT * FROM projects WHERE preview_token = ? AND deleted_at IS NULL", [req.params.token]);
    if (!row) return notFoundPage(res);
    let manifest;
    try {
      manifest = JSON.parse(row.manifest);
    } catch {
      return res.status(500).json({ message: "Preview render failed.", code: "render_failed" });
    }
    if (sub.startsWith("page/")) {
      const page = resolvePage(manifest, { pageId: sub.slice(5) });
      if (!page) return notFoundPage(res, { previewBase: `/preview/${req.params.token}` });
      return renderManifestPage(res, manifest, page, `/preview/${req.params.token}`);
    }
    const page = resolvePage(manifest, { pagePath: `/${sub}` });
    if (!page) return notFoundPage(res, { previewBase: `/preview/${req.params.token}` });
    renderManifestPage(res, manifest, page, `/preview/${req.params.token}`);
  }));

  return r;
}
