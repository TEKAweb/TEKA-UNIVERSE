/** Profile, workspace stats and subscription routes. */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { db, userRow, userShape, walletShape, subscriptionShape, refreshAllowance, pushActivity, allPlans } from "./db.js";
import { nowIso } from "./util.js";
import { mePayload } from "./resources.js";

const LOCALES = ["en", "fa"];
const THEMES = ["dark", "light", "system"];
const HEX = /^#[0-9a-fA-F]{6}$/;

export function meRoutes() {
  const r = Router();
  r.use(authenticate);

  r.get("/", rateLimit(), (req, res) => {
    refreshAllowance(req.user.id);
    res.json({ user: userShape(userRow(req.user.id)) });
  });

  r.patch("/", rateLimit(), (req, res) => {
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
    if (Object.keys(errors).length) {
      return res.status(422).json({ message: "Validation failed.", errors, code: "validation_failed" });
    }
    const keys = Object.keys(patch);
    if (keys.length) {
      const set = keys.map((k) => `${k} = ?`).join(", ");
      db.prepare(`UPDATE users SET ${set}, updated_at = ? WHERE id = ?`).run(...keys.map((k) => patch[k]), nowIso(), req.user.id);
    }
    res.json(userShape(userRow(req.user.id)));
  });

  r.get("/stats", rateLimit(), (req, res) => {
    refreshAllowance(req.user.id);
    const userId = req.user.id;
    const projects = db.prepare("SELECT * FROM projects WHERE user_id = ? AND deleted_at IS NULL").all(userId);
    const monthStart = nowIso().slice(0, 7);
    const generationsThisMonth = db.prepare(
      "SELECT COUNT(*) AS c FROM generation_runs WHERE user_id = ? AND substr(created_at, 1, 7) = ?",
    ).get(userId, monthStart).c;
    const storageBytes = projects.reduce((acc, p) => acc + p.manifest.length, 0);
    const activity = db.prepare(
      "SELECT * FROM activity_log WHERE user_id = ? ORDER BY id DESC LIMIT 8",
    ).all(userId).map((a) => ({
      id: a.id, action: a.action, subject_type: a.subject_type, subject_id: a.subject_id,
      meta: a.meta ? JSON.parse(a.meta) : null, created_at: a.created_at,
    }));
    res.json({
      stats: {
        projects_count: projects.length,
        generations_this_month: generationsThisMonth,
        credits_balance: walletShape(userId).balance,
        storage_used_kb: Math.round(storageBytes / 1024),
        recent_activity: activity,
      },
    });
  });

  r.get("/subscription", rateLimit(), (req, res) => {
    res.json({ subscription: subscriptionShape(req.user.id) });
  });

  r.post("/subscription", rateLimit(), (req, res) => {
    // explicit, honest 501 — payment provider integration is pending; never faked
    const requested = typeof req.body?.plan_code === "string" ? req.body.plan_code : null;
    const plan = requested ? allPlans().find((p) => p.code === requested) : null;
    res.status(501).json({
      message: plan
        ? `Switching to the ${plan.name} plan requires the payment provider integration — pricing is pending and nothing was charged.`
        : "Plan changes require the payment provider integration — pricing is pending and nothing was charged.",
      code: "payments_pending_integration",
    });
  });

  return r;
}
