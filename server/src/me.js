/** Profile, workspace stats and subscription routes. */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { ah, nowIso } from "./util.js";
import { db, userRow, userShape, walletShape, subscriptionShape, refreshAllowance, pushActivity, allPlans } from "./db.js";
import { mePayload } from "./resources.js";

const LOCALES = ["en", "fa"];
const THEMES = ["dark", "light", "system"];
const HEX = /^#[0-9a-fA-F]{6}$/;
/* Personalization studio — validated value domains for ui_prefs. */
const DENSITIES = ["compact", "comfortable", "spacious"];
const MOTION_LEVELS = ["vivid", "standard", "calm", "minimal"];
const PRESET_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;
const FONT_SCALE_MIN = 0.85;
const FONT_SCALE_MAX = 1.35;

export function meRoutes() {
  const r = Router();
  r.use(authenticate);

  r.get("/", rateLimit(), ah(async (req, res) => {
    await refreshAllowance(req.user.id);
    res.json({ user: userShape(await userRow(req.user.id)) });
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
      } else if (PRESET_RE.test(String(body.theme_preset))) {
        patch.theme_preset = String(body.theme_preset);
      } else {
        errors.theme_preset = ["must be a valid preset id (lowercase letters, digits, hyphens)"];
      }
    }
    if (body.ui_prefs !== undefined) {
      if (body.ui_prefs === null) {
        patch.ui_prefs = null;
      } else if (typeof body.ui_prefs === "object" && !Array.isArray(body.ui_prefs)) {
        const src = body.ui_prefs;
        const clean = {};
        const unknown = Object.keys(src).filter((k) => !["density", "font_scale", "motion"].includes(k));
        if (unknown.length) {
          errors.ui_prefs = [`unknown keys: ${unknown.join(", ")}`];
        } else {
          if (src.density !== undefined) {
            if (DENSITIES.includes(src.density)) clean.density = src.density;
            else errors.ui_prefs = ["density must be compact, comfortable or spacious"];
          }
          if (src.font_scale !== undefined && !errors.ui_prefs) {
            const fs = Number(src.font_scale);
            if (Number.isFinite(fs) && fs >= FONT_SCALE_MIN && fs <= FONT_SCALE_MAX) {
              clean.font_scale = Math.round(fs * 100) / 100;
            } else {
              errors.ui_prefs = [`font_scale must be a number between ${FONT_SCALE_MIN} and ${FONT_SCALE_MAX}`];
            }
          }
          if (src.motion !== undefined && !errors.ui_prefs) {
            if (MOTION_LEVELS.includes(src.motion)) clean.motion = src.motion;
            else errors.ui_prefs = ["motion must be vivid, standard, calm or minimal"];
          }
          if (!errors.ui_prefs) {
            // merge over the stored prefs so a partial patch keeps other values
            let current = {};
            const row = await userRow(req.user.id);
            try { current = row?.ui_prefs ? JSON.parse(row.ui_prefs) : {}; } catch { current = {}; }
            patch.ui_prefs = JSON.stringify({ ...current, ...clean });
          }
        }
      } else {
        errors.ui_prefs = ["must be an object with density, font_scale and/or motion"];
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
    const projects = await db.all("SELECT * FROM projects WHERE user_id = ? AND deleted_at IS NULL", [userId]);
    const monthStart = nowIso().slice(0, 7);
    const generationsThisMonth = Number((await db.get(
      "SELECT COUNT(*) AS c FROM generation_runs WHERE user_id = ? AND substr(created_at, 1, 7) = ?",
      [userId, monthStart],
    )).c);
    const storageBytes = projects.reduce((acc, p) => acc + p.manifest.length, 0);
    const activity = (await db.all(
      "SELECT * FROM activity_log WHERE user_id = ? ORDER BY id DESC LIMIT 8",
      [userId],
    )).map((a) => ({
      id: a.id, action: a.action, subject_type: a.subject_type, subject_id: a.subject_id,
      meta: a.meta ? JSON.parse(a.meta) : null, created_at: a.created_at,
    }));
    /* real per-day generation counts for the last 14 days (dashboard
       sparkline). Days without runs are honest zeros, never invented data. */
    const day = 86_400_000;
    const today = new Date();
    const days = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(today.getTime() - (13 - i) * day);
      return d.toISOString().slice(0, 10);
    });
    const dayCounts = await db.all(
      "SELECT substr(created_at, 1, 10) AS d, COUNT(*) AS c FROM generation_runs WHERE user_id = ? AND created_at >= ? GROUP BY d",
      [userId, `${days[0]}T00:00:00`],
    );
    const byDay = Object.fromEntries(dayCounts.map((r) => [r.d, r.c]));
    const generations_last_14_days = days.map((d) => ({ date: d, count: byDay[d] ?? 0 }));
    res.json({
      stats: {
        projects_count: projects.length,
        generations_this_month: generationsThisMonth,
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
