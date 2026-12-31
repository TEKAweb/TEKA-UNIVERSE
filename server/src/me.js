/** Profile, workspace stats and subscription routes. */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { ah, nowIso, sha256 } from "./util.js";
import bcrypt from "bcryptjs";
import { db, userRow, userShape, walletShape, subscriptionShape, refreshAllowance, pushActivity, allPlans } from "./db.js";
import { mePayload } from "./resources.js";

const LOCALES = ["en", "fa"];
const THEMES = ["dark", "light", "system"];
const HEX = /^#[0-9a-fA-F]{6}$/;
/* Personalization studio — validated value domains for ui_prefs. */
const DENSITIES = ["compact", "comfortable", "spacious"];
const MOTION_LEVELS = ["vivid", "standard", "calm", "minimal"];
const FONT_SCALE_MIN = 0.85;
const FONT_SCALE_MAX = 1.35;
/* TEKA Studio workspace (ui_prefs.studio) — mirrors frontend/src/features/studio/studioPrefs.ts;
   a test cross-checks the domains (test/studio-prefs.test.mjs). */
const STUDIO_DEVICES = ["desktop", "laptop", "tablet", "mobile", "custom"];
const STUDIO_PANELS = ["left", "inspector", "bottom"];
const STUDIO_ZOOM_MIN = 0.25;
const STUDIO_ZOOM_MAX = 2;
const STUDIO_CUSTOM_WIDTH_MIN = 320;
const STUDIO_CUSTOM_WIDTH_MAX = 1920;

/** Validates the Studio workspace object; returns `{ clean }` or `{ errors }`. */
export function sanitizeStudioPrefs(src) {
  const errors = [];
  const clean = {};
  if (!src || typeof src !== "object" || Array.isArray(src)) return { errors: ["studio must be an object"] };
  const unknown = Object.keys(src).filter((k) => !["device", "zoom", "customWidth", "showGrid", "snap", "hiddenPanels"].includes(k));
  if (unknown.length) errors.push(`studio unknown keys: ${unknown.join(", ")}`);
  if (src.device !== undefined) {
    if (STUDIO_DEVICES.includes(src.device)) clean.device = src.device;
    else errors.push("studio.device must be desktop, laptop, tablet, mobile or custom");
  }
  if (src.zoom !== undefined) {
    const z = Number(src.zoom);
    if (Number.isFinite(z) && z >= STUDIO_ZOOM_MIN && z <= STUDIO_ZOOM_MAX) clean.zoom = Math.round(z * 100) / 100;
    else errors.push(`studio.zoom must be a number between ${STUDIO_ZOOM_MIN} and ${STUDIO_ZOOM_MAX}`);
  }
  if (src.customWidth !== undefined) {
    const w = Number(src.customWidth);
    if (Number.isFinite(w) && w >= STUDIO_CUSTOM_WIDTH_MIN && w <= STUDIO_CUSTOM_WIDTH_MAX) clean.customWidth = Math.round(w);
    else errors.push(`studio.customWidth must be a number between ${STUDIO_CUSTOM_WIDTH_MIN} and ${STUDIO_CUSTOM_WIDTH_MAX}`);
  }
  for (const key of ["showGrid", "snap"]) {
    if (src[key] !== undefined) {
      if (typeof src[key] === "boolean") clean[key] = src[key];
      else errors.push(`studio.${key} must be a boolean`);
    }
  }
  if (src.hiddenPanels !== undefined) {
    if (Array.isArray(src.hiddenPanels) && src.hiddenPanels.every((id) => STUDIO_PANELS.includes(id))) {
      clean.hiddenPanels = STUDIO_PANELS.filter((id) => src.hiddenPanels.includes(id));
    } else errors.push(`studio.hiddenPanels must be an array of ${STUDIO_PANELS.join(", ")}`);
  }
  return errors.length ? { errors } : { clean };
}

/** The Personalization Studio preset registry — mirrored 1:1 from the
 *  frontend registry (frontend/src/design-system/themes.ts, 32 presets).
 *  A test cross-checks both lists (test/personalization.test.mjs), so a
 *  preset added on one side without the other fails CI. Unknown preset ids
 *  are rejected at the API boundary instead of silently accepted. */
export const THEME_PRESET_IDS = Object.freeze(new Set([
  /* dark (20) */
  "nebula", "obsidian-gold", "cyber-pulse", "ultraviolet", "inferno",
  "aurora", "verdant-night", "deep-ocean", "midnight-sakura", "rose-noir",
  "crimson-noir", "carbon-mono", "deep-space", "indigo-drift", "graphene-teal",
  "arctic-frost", "solar-flare", "citrus-dusk", "royal-amethyst", "velvet-wine",
  /* light (12) */
  "porcelain", "ivory-gold", "sky-studio", "mint-studio", "rose-quartz",
  "paper-mono", "sunrise", "lagoon", "lavender-mist", "peach-blossom",
  "sandstone", "frost-light",
]));

export function meRoutes() {
  const r = Router();
  r.use(authenticate);

  r.get("/", rateLimit(), ah(async (req, res) => {
    await refreshAllowance(req.user.id);
    res.json({ user: userShape(await userRow(req.user.id)) });
  }));

  /* Change the password of the signed-in account: requires the current password,
     revokes every OTHER session, keeps the current one. */
  r.post("/password", rateLimit("auth"), ah(async (req, res) => {
    const body = req.body ?? {};
    const current = typeof body.current_password === "string" ? body.current_password : "";
    const next = typeof body.new_password === "string" ? body.new_password : "";
    const errors = {};
    if (!current) errors.current_password = ["is required"];
    if (typeof next !== "string" || next.length < 8) errors.new_password = ["must be at least 8 characters"];
    else if (next.length > 128) errors.new_password = ["must be at most 128 characters"];
    else if (next === current) errors.new_password = ["must differ from the current password"];
    if (Object.keys(errors).length) {
      return res.status(422).json({ message: "Validation failed.", errors, code: "validation_failed" });
    }
    const row = await userRow(req.user.id);
    if (!row || !(await bcrypt.compare(current, row.password_hash))) {
      return res.status(422).json({ message: "Validation failed.", errors: { current_password: ["is incorrect"] }, code: "validation_failed" });
    }
    const passwordHash = await bcrypt.hash(next, 10);
    await db.run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", [passwordHash, nowIso(), req.user.id]);
    await db.run("DELETE FROM tokens WHERE user_id = ? AND token_hash <> ?", [req.user.id, sha256(req.rawToken)]);
    res.json({ message: "Password changed. Other sessions were signed out." });
  }));

  r.patch("/", rateLimit(), ah(async (req, res) => {
    const body = req.body ?? {};
    const errors = {};
    const patch = {};
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (name.length < 2 || name.length > 60) errors.name = ["must be 2-60 characters"];
      else patch.name = name;
    }
    if (body.locale !== undefined) {
      if (!LOCALES.includes(body.locale)) errors.locale = ["must be en or fa"];
      else patch.locale = body.locale;
    }
    if (body.theme !== undefined) {
      if (!THEMES.includes(body.theme)) errors.theme = ["must be dark, light or system"];
      else patch.theme = body.theme;
    }
    if (body.avatar_color !== undefined) {
      if (!HEX.test(String(body.avatar_color))) errors.avatar_color = ["must be a #RRGGBB hex color"];
      else patch.avatar_color = body.avatar_color;
    }
    if (body.theme_preset !== undefined) {
      if (body.theme_preset === null) {
        patch.theme_preset = null;
      } else if (typeof body.theme_preset === "string" && THEME_PRESET_IDS.has(body.theme_preset)) {
        patch.theme_preset = body.theme_preset;
      } else {
        errors.theme_preset = ["unknown preset — must be one of the Personalization Studio presets (or null to reset)"];
      }
    }
    if (body.ui_prefs !== undefined) {
      if (body.ui_prefs === null) {
        patch.ui_prefs = null;
      } else if (typeof body.ui_prefs === "object" && !Array.isArray(body.ui_prefs)) {
        const src = body.ui_prefs;
        const clean = {};
        const prefErrors = [];
        const unknown = Object.keys(src).filter((k) => !["density", "font_scale", "motion", "studio"].includes(k));
        if (unknown.length) prefErrors.push(`unknown keys: ${unknown.join(", ")}`);
        /* every present field is validated independently — one bad value
           never masks the errors of the others, and nothing is written when
           any field fails (a partial patch never half-applies) */
        if (src.density !== undefined) {
          if (DENSITIES.includes(src.density)) clean.density = src.density;
          else prefErrors.push("density must be compact, comfortable or spacious");
        }
        if (src.font_scale !== undefined) {
          const fs = Number(src.font_scale);
          if (Number.isFinite(fs) && fs >= FONT_SCALE_MIN && fs <= FONT_SCALE_MAX) {
            clean.font_scale = Math.round(fs * 100) / 100;
          } else {
            prefErrors.push(`font_scale must be a number between ${FONT_SCALE_MIN} and ${FONT_SCALE_MAX}`);
          }
        }
        if (src.motion !== undefined) {
          if (MOTION_LEVELS.includes(src.motion)) clean.motion = src.motion;
          else prefErrors.push("motion must be vivid, standard, calm or minimal");
        }
        if (src.studio !== undefined) {
          const studio = sanitizeStudioPrefs(src.studio);
          if (studio.errors) prefErrors.push(...studio.errors);
          else clean.studio = studio.clean;
        }
        if (prefErrors.length) {
          errors.ui_prefs = prefErrors;
        } else {
          // merge over the stored prefs so a partial patch keeps other values
          let current = {};
          const row = await userRow(req.user.id);
          try { current = row?.ui_prefs ? JSON.parse(row.ui_prefs) : {}; } catch { current = {}; }
          patch.ui_prefs = JSON.stringify({ ...current, ...clean });
        }
      } else {
        errors.ui_prefs = ["must be an object with density, font_scale, motion and/or studio"];
      }
    }
    if (Object.keys(errors).length) {
      return res.status(422).json({ message: "Validation failed.", errors, code: "validation_failed" });
    }
    const keys = Object.keys(patch);
    if (keys.length) {
      const set = keys.map((k) => `${k} = ?`).join(", ");
      await db.run(`UPDATE users SET ${set}, updated_at = ? WHERE id = ?`, [...keys.map((k) => patch[k]), nowIso(), req.user.id]);
    }
    res.json(userShape(await userRow(req.user.id)));
  }));

  r.get("/stats", rateLimit(), ah(async (req, res) => {
    await refreshAllowance(req.user.id);
    const userId = req.user.id;
    const projects = await db.all("SELECT * FROM projects WHERE user_id = ? AND deleted_at IS NULL ORDER BY pinned DESC, updated_at DESC", [userId]);
    const monthStart = nowIso().slice(0, 7);
    /* METRIC DEFINITION (dashboard contract — docs/API.md §/me/stats):
     * generations_this_month and generations_last_14_days count EVERY
     * generation run the user created in the window — an attempt, whatever
     * its outcome. queued, running, succeeded, failed and canceled runs all
     * count; nothing is filtered out and nothing is invented. Days without
     * runs are honest zeros. status_breakdown dissects the month window by
     * run status so the "attempts" definition stays auditable from the UI. */
    const generationsThisMonth = Number((await db.get(
      "SELECT COUNT(*) AS c FROM generation_runs WHERE user_id = ? AND substr(created_at, 1, 7) = ?",
      [userId, monthStart],
    )).c);
    const statusRows = await db.all(
      "SELECT status, COUNT(*) AS c FROM generation_runs WHERE user_id = ? AND substr(created_at, 1, 7) = ? GROUP BY status",
      [userId, monthStart],
    );
    const byStatus = Object.fromEntries(statusRows.map((r) => [r.status, Number(r.c)]));
    const status_breakdown = {
      queued: byStatus.queued ?? 0,
      running: byStatus.running ?? 0,
      succeeded: byStatus.succeeded ?? 0,
      failed: byStatus.failed ?? 0,
      canceled: byStatus.canceled ?? 0,
    };
    const storageBytes = projects.reduce((acc, p) => acc + p.manifest.length, 0);
    const activity = (await db.all(
      "SELECT * FROM activity_log WHERE user_id = ? ORDER BY id DESC LIMIT 8",
      [userId],
    )).map((a) => ({
      id: a.id, action: a.action, subject_type: a.subject_type, subject_id: a.subject_id,
      meta: a.meta ? JSON.parse(a.meta) : null, created_at: a.created_at,
    }));
    /* real per-day generation counts for the last 14 days (dashboard
       sparkline) — UTC day boundaries, matching the created_at format.
       Days without runs are honest zeros, never interpolated data. */
    const day = 86_400_000;
    const today = new Date();
    const days = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(today.getTime() - (13 - i) * day);
      return d.toISOString().slice(0, 10);
    });
    const dayCounts = await db.all(
      "SELECT substr(created_at, 1, 10) AS d, COUNT(*) AS c FROM generation_runs WHERE user_id = ? AND created_at >= ? GROUP BY d",
      [userId, `${days[0]}T00:00:00.000Z`],
    );
    const byDay = Object.fromEntries(dayCounts.map((r) => [r.d, Number(r.c)]));
    const generations_last_14_days = days.map((d) => ({ date: d, count: byDay[d] ?? 0 }));
    res.json({
      stats: {
        projects_count: projects.length,
        generations_this_month: generationsThisMonth,
        status_breakdown,
        credits_balance: (await walletShape(userId)).balance,
        storage_used_kb: Math.round(storageBytes / 1024),
        recent_activity: activity,
        generations_last_14_days,
      },
    });
  }));

  r.get("/subscription", rateLimit(), ah(async (req, res) => {
    res.json({ subscription: await subscriptionShape(req.user.id) });
  }));

  r.post("/subscription", rateLimit(), ah(async (req, res) => {
    // explicit, honest 501 — payment provider integration is pending; never faked
    const requested = typeof req.body?.plan_code === "string" ? req.body.plan_code : null;
    const plan = requested ? (await allPlans()).find((p) => p.code === requested) : null;
    res.status(501).json({
      message: plan
        ? `Switching to the ${plan.name} plan requires the payment provider integration — pricing is pending and nothing was charged.`
        : "Plan changes require the payment provider integration — pricing is pending and nothing was charged.",
      code: "payments_pending_integration",
    });
  }));

  return r;
}
