/** Project CRUD + versions — every query is ownership-scoped, soft delete honored.
 *  Mutations that touch more than one table run in transactions. */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import {
  db, getPlan, pushActivity, chargeCredits, withTransaction, IS_PG,
} from "./db.js";
import { ah, newId, newToken, nowIso, slugify } from "./util.js";
import { projectShape, versionShape, paginate } from "./resources.js";
import { normalizeManifest, validateManifest } from "../dist/shared.mjs";

const CATEGORIES = ["website", "landing", "portfolio", "shop", "dashboard", "blog", "other"];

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

function touchUpdated(id) {
  return db.run("UPDATE projects SET updated_at = ? WHERE id = ?", [nowIso(), id]);
}

export function projectRoutes() {
  const r = Router();
  r.use(authenticate);

  r.get("/", rateLimit(), ah(async (req, res) => {
    let rows = await db.all(
      "SELECT * FROM projects WHERE user_id = ? AND deleted_at IS NULL ORDER BY pinned DESC, updated_at DESC",
      [req.user.id],
    );
    const { search, category, status } = req.query;
    if (search) rows = rows.filter((p) => p.name.toLowerCase().includes(String(search).toLowerCase()));
    if (category && category !== "all") rows = rows.filter((p) => p.category === category);
    if (status && status !== "all") rows = rows.filter((p) => p.status === status);
    const page = paginate(rows, req);
    /* the list answers the SAME documented contract as GET /:id — shaped rows
       (pinned as boolean, tech_stack parsed, preview_url, page_count), not
       raw database rows. Pinned-first ordering is preserved by the SQL above. */
    res.json({ ...page, data: page.data.map(projectShape) });
  }));

  r.post("/", rateLimit(), ah(async (req, res) => {
    const body = req.body ?? {};
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 1 || name.length > 120) {
      return res.status(422).json({ message: "Project name must be 1-120 characters.", code: "validation_failed" });
    }
    const quota = await planQuota(req.user.id);
    const count = Number((await db.get("SELECT COUNT(*) AS c FROM projects WHERE user_id = ? AND deleted_at IS NULL", [req.user.id])).c);
    if (count >= quota.max_projects) {
      return res.status(422).json({
        message: `Your ${quota.name} plan allows ${quota.max_projects} projects. Upgrade in Settings to raise the limit.`,
        code: "quota_exceeded",
      });
    }
    // v5 document engine: stored manifests are normalized (lossless, idempotent) so every
    // document — including flat pre-v5 ones — has the tree invariants the editor relies on
    const manifest = body.manifest ? normalizeManifest(body.manifest) : null;
    if (manifest) {
      const errs = validateManifest(manifest);
      if (errs.length) return res.status(422).json({ message: `Invalid manifest: ${errs[0]}`, code: "invalid_manifest" });
    }
    const id = newId("pr");
    const now = nowIso();
    const themeDirection = manifest?.theme?.direction ?? null;
    const manifestJson = JSON.stringify(manifest ?? createSkeletonManifest());
    await withTransaction(async () => {
      await db.run(
        `INSERT INTO projects (id, user_id, name, slug, description, category, status, tech_stack, theme_direction, manifest, preview_token, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?)`,
        [id, req.user.id, name, slugify(name),
          typeof body.description === "string" ? body.description.slice(0, 500) : null,
          CATEGORIES.includes(body.category) ? body.category : "website",
          JSON.stringify({ framework: "teka-static", css: "custom" }),
          themeDirection, manifestJson, newToken(), now, now],
      );
      await db.run(
        "INSERT INTO project_versions (project_id, version, message, manifest, created_at) VALUES (?, 1, ?, ?, ?)",
        [id, "Initial version", manifestJson, now],
      );
    });
    await pushActivity(req.user.id, "project.created", "project", id, { name });
    await touchUpdated(id);
    res.status(201).json(projectShape(await db.get("SELECT * FROM projects WHERE id = ?", [id])));
  }));

  r.get("/:id", rateLimit(), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    await db.run("UPDATE projects SET last_opened_at = ? WHERE id = ?", [nowIso(), row.id]);
    res.json(projectShape(row));
  }));

  r.patch("/:id", rateLimit(), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    const body = req.body ?? {};
    if (body.manifest !== undefined) {
      if (body.manifest) body.manifest = normalizeManifest(body.manifest);
      const errs = validateManifest(body.manifest);
      if (errs.length) return res.status(422).json({ message: `Invalid manifest: ${errs[0]}`, code: "invalid_manifest" });
    }
    const next = {
      name: typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 120) : row.name,
      description: body.description !== undefined ? (typeof body.description === "string" ? body.description.slice(0, 500) : null) : row.description,
      category: CATEGORIES.includes(body.category) ? body.category : row.category,
      status: ["draft", "published", "archived"].includes(body.status) ? body.status : row.status,
      manifest: body.manifest !== undefined ? JSON.stringify(body.manifest) : row.manifest,
      theme_direction: body.manifest?.theme?.direction ?? row.theme_direction,
      /* pinned projects surface first on the dashboard */
      pinned: body.pinned !== undefined ? (body.pinned ? 1 : 0) : row.pinned ?? 0,
    };
    await db.run(
      "UPDATE projects SET name = ?, description = ?, category = ?, status = ?, manifest = ?, theme_direction = ?, pinned = ?, updated_at = ? WHERE id = ?",
      [next.name, next.description, next.category, next.status, next.manifest, next.theme_direction, next.pinned, nowIso(), row.id],
    );
    /* autosave writes come from the Studio canvas every few seconds while the
       user edits — they persist the work but must not flood the activity log */
    if (body.autosave !== true) await pushActivity(req.user.id, "project.updated", "project", row.id, { name: next.name });
    res.json(projectShape(await db.get("SELECT * FROM projects WHERE id = ?", [row.id])));
  }));

  r.delete("/:id", rateLimit(), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    await db.run("UPDATE projects SET deleted_at = ?, updated_at = ? WHERE id = ?", [nowIso(), nowIso(), row.id]);
    await pushActivity(req.user.id, "project.deleted", "project", row.id, { name: row.name });
    res.json({ message: "Project moved to trash." });
  }));

  r.post("/:id/duplicate", rateLimit(), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    const quota = await planQuota(req.user.id);
    const count = Number((await db.get("SELECT COUNT(*) AS c FROM projects WHERE user_id = ? AND deleted_at IS NULL", [req.user.id])).c);
    if (count >= quota.max_projects) {
      return res.status(422).json({ message: `Your ${quota.name} plan allows ${quota.max_projects} projects.`, code: "quota_exceeded" });
    }
    const id = newId("pr");
    const now = nowIso();
    await withTransaction(async () => {
      await db.run(
        `INSERT INTO projects (id, user_id, name, slug, description, category, status, tech_stack, theme_direction, manifest, preview_token, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, req.user.id, `${row.name} (copy)`, slugify(`${row.name}-copy`), row.description, row.category, "draft",
          row.tech_stack, row.theme_direction, row.manifest, newToken(), now, now],
      );
      await db.run(
        "INSERT INTO project_versions (project_id, version, message, manifest, created_at) VALUES (?, 1, ?, ?, ?)",
        [id, "Duplicated from original", row.manifest, now],
      );
    });
    await pushActivity(req.user.id, "project.duplicated", "project", id, { source: row.id });
    res.status(201).json(projectShape(await db.get("SELECT * FROM projects WHERE id = ?", [id])));
  }));

  r.post("/:id/archive", rateLimit(), (req, res) => transition(req, res, "archived"));
  r.post("/:id/unarchive", rateLimit(), (req, res) => transition(req, res, "draft"));

  r.get("/:id/versions", rateLimit(), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    const versions = await db.all(
      "SELECT * FROM project_versions WHERE project_id = ? ORDER BY version DESC",
      [row.id],
    );
    const page = paginate(versions, req);
    res.json({ data: page.data.map(versionShape), meta: page.meta });
  }));

  r.post("/:id/versions", rateLimit(), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    const manifest = req.body?.manifest ? normalizeManifest(req.body.manifest) : null;
    if (!manifest) return res.status(422).json({ message: "manifest is required.", code: "validation_failed" });
    const errs = validateManifest(manifest);
    if (errs.length) return res.status(422).json({ message: `Invalid manifest: ${errs[0]}`, code: "invalid_manifest" });
    const created = await withTransaction(async () => {
      await lockProjectForVersions(row.id);
      const last = await db.get("SELECT MAX(version) AS v FROM project_versions WHERE project_id = ?", [row.id]);
      const version = Number(last?.v ?? 0) + 1;
      await db.run(
        "INSERT INTO project_versions (project_id, version, message, manifest, created_at) VALUES (?, ?, ?, ?, ?)",
        [row.id, version, typeof req.body?.message === "string" ? req.body.message.slice(0, 200) : "Manual save", JSON.stringify(manifest), nowIso()],
      );
      await db.run(
        "UPDATE projects SET manifest = ?, theme_direction = ?, updated_at = ? WHERE id = ?",
        [JSON.stringify(manifest), manifest.theme?.direction ?? row.theme_direction, nowIso(), row.id],
      );
      return version;
    });
    await pushActivity(req.user.id, "version.saved", "project", row.id, { version: created });
    res.status(201).json(versionShape(await db.get(
      "SELECT * FROM project_versions WHERE project_id = ? AND version = ?", [row.id, created],
    )));
  }));

  r.get("/:id/versions/:version", rateLimit(), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    const v = await db.get(
      "SELECT * FROM project_versions WHERE project_id = ? AND version = ?",
      [row.id, Number(req.params.version)],
    );
    if (!v) return res.status(404).json({ message: "Version not found.", code: "not_found" });
    res.json({ ...versionShape(v), manifest: JSON.parse(v.manifest) });
  }));

  r.post("/:id/versions/:version/restore", rateLimit(), ah(async (req, res) => {
    const row = await findOwned(req, res);
    if (!row) return;
    const v = await db.get(
      "SELECT * FROM project_versions WHERE project_id = ? AND version = ?",
      [row.id, Number(req.params.version)],
    );
    if (!v) return res.status(404).json({ message: "Version not found.", code: "not_found" });
    const manifest = JSON.parse(v.manifest);
    await withTransaction(async () => {
      await lockProjectForVersions(row.id);
      await db.run(
        "UPDATE projects SET manifest = ?, theme_direction = ?, updated_at = ? WHERE id = ?",
        [v.manifest, manifest.theme?.direction ?? row.theme_direction, nowIso(), row.id],
      );
      const last = await db.get("SELECT MAX(version) AS v FROM project_versions WHERE project_id = ?", [row.id]);
      await db.run(
        "INSERT INTO project_versions (project_id, version, message, manifest, created_at) VALUES (?, ?, ?, ?, ?)",
        [row.id, Number(last?.v ?? 0) + 1, `Restored version ${v.version}`, v.manifest, nowIso()],
      );
    });
    await pushActivity(req.user.id, "version.restored", "project", row.id, { version: v.version });
    res.json(projectShape(await db.get("SELECT * FROM projects WHERE id = ?", [row.id])));
  }));

  return r;
}

const transition = ah(async (req, res, status) => {
  const row = await findOwned(req, res);
  if (!row) return;
  await db.run("UPDATE projects SET status = ?, updated_at = ? WHERE id = ?", [status, nowIso(), row.id]);
  res.json(projectShape(await db.get("SELECT * FROM projects WHERE id = ?", [row.id])));
});

/** Serializes version-number allocation per project: two saves racing on the
 *  same project (autosave + manual save, two tabs, a retry) would otherwise
 *  compute the same MAX(version)+1 and one of them would fail on the
 *  UNIQUE(project_id, version) constraint. PostgreSQL takes a row lock for the
 *  rest of the transaction; SQLite is already serialized by the store queue. */
async function lockProjectForVersions(projectId) {
  await db.get(`SELECT id FROM projects WHERE id = ?${IS_PG ? " FOR UPDATE" : ""}`, [projectId]);
}

export async function planQuota(userId) {
  const sub = await db.get("SELECT * FROM subscriptions WHERE user_id = ?", [userId]);
  const plan = await getPlan(sub?.plan_code ?? "free");
  return { ...plan, name: plan.name };
}

export function createSkeletonManifest() {
  return {
    version: 1,
    theme: { direction: "futuristic", palette: { bg: "#08090F", surface: "#101321", text: "#F5F5FA", muted: "#A7A2BC", accent: "#8657FF", accent2: "#4B9DFF", mode: "dark" }, fonts: { display: "Space Grotesk", body: "Inter" }, radius: 16, mode: "dark", dir: "ltr" },
    pages: [],
    assets: [],
  };
}

/* referenced by other modules for quota + notifications reuse */
export { chargeCredits };
