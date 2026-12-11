/**
 * Public preview runtime — GET /preview/:token serves the generated site as a
 * standalone document. Isolation guarantees:
 *   - strict CSP: scripts are outright banned (static renders carry zero <script>,
 *     so script-src 'none' is enforced — no 'unsafe-inline' escape hatch)
 *   - sandboxed framing flags + referrer policy
 *   - token lookup only; no user context, no mutation endpoints
 */

import { Router } from "express";
import { db } from "./db.js";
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

export function previewRoutes() {
  const r = Router();

  r.get("/:token", (req, res) => {
    const row = db.prepare("SELECT * FROM projects WHERE preview_token = ? AND deleted_at IS NULL").get(req.params.token);
    if (!row) return res.status(404).json({ message: "Preview not found or expired.", code: "not_found" });
    let html;
    try {
      const manifest = JSON.parse(row.manifest);
      const pageId = manifest.pages?.[0]?.id;
      if (!pageId) return res.status(404).json({ message: "This project has no pages yet.", code: "not_found" });
      html = manifestToHtml(manifest, pageId, { mode: "static" });
    } catch (err) {
      return res.status(500).json({ message: "Preview render failed.", code: "render_failed" });
    }
    res.setHeader("Content-Security-Policy", CSP);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "no-store");
    res.type("html").send(html);
  });

  return r;
}
