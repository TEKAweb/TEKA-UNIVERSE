/**
 * TEKA UNIVERSE — Admin Panel API (v1.4).
 *
 * One gate: every route requires a valid bearer token AND the is_admin flag.
 * There is no admin login separate from the user login — same credentials,
 * same token store, one more authorization check (defense in depth: rate
 * limiting still applies, and non-admins get a plain 403, never a hint of
 * what exists behind the gate).
 *
 * Every number below is a real SQL aggregate over the live database — the
 * panel never invents or simulates data. Real payments do not exist yet
 * (pricing pending integration, see me.js 501), so "purchases" surfaces the
 * credit ledger — grants, spends and refunds — labeled honestly.
 *
 * Data that must never leave the server stays on the server: password hashes
 * are excluded from every user payload, and the external database mirror
 * (externaldb.js) never receives tokens or password hashes.
 */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { ah } from "./util.js";
import {
  db, userRow, userShape, walletShape, subscriptionShape,
  grantCredits, pushActivity, pushNotification, reconcileWallet,
} from "./db.js";
import { nowIso, clampInt } from "./util.js";
import { externalDbStatus, syncExternalDb, testExternalDbConnection } from "./externaldb.js";

const PAGE_SIZE = 25;

/** Authorization gate — 401 is handled by authenticate, 403 here. */
function requireAdmin(req, res, next) {
  if (req.user?.is_admin) return next();
  res.status(403).json({ message: "Admin access is required for this area.", code: "admin_required" });
}

const LEDGER_KINDS = {
  grant: (reason) => !reason.startsWith("generation_") && !reason.includes("refund") && !reason.includes("_charge"),
  spend: (reason) => reason.includes("_charge") || reason.startsWith("generation_charge"),
  refund: (reason) => reason.includes("refund"),
};

function ledgerKind(reason) {
  if (LEDGER_KINDS.refund(reason)) return "refund";
  if (LEDGER_KINDS.spend(reason)) return "spend";
  return "grant";
}

/** Continuous day list between `days` ago and today (UTC), zero-filled. */
function daySeries(days) {
  const out = [];
  const base = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(base.getTime() - i * 86400_000);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function countByDay(table, column, days, where = "") {
  return db.all(
    `SELECT substr(${column}, 1, 10) AS day, COUNT(*) AS c FROM ${table}
     WHERE ${column} >= ? ${where} GROUP BY day`,
    [daySeries(days)[0] + "T00:00:00.000Z"],
  ).then((rows) => Object.fromEntries(rows.map((r) => [r.day, r.c])));
}

function sumByDay(table, column, valueColumn, days, sign) {
  return db.all(
    `SELECT substr(${column}, 1, 10) AS day, SUM(${valueColumn}) AS s FROM ${table}
     WHERE ${column} >= ? GROUP BY day`,
    [daySeries(days)[0] + "T00:00:00.000Z"],
  ).then((rows) => Object.fromEntries(rows.map((r) => [r.day, (r.s ?? 0) * sign])));
}

export function adminRoutes() {
  const r = Router();
  r.use(authenticate, requireAdmin, rateLimit("admin"));

  /* ── overview — the headline numbers ───────────────────────────────────── */
  r.get("/overview", ah(async (_req, res) => {
    const today = nowIso().slice(0, 10);
    const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
    const one = (sql, ...args) => db.get(sql, args).then((r) => Number(r?.c ?? 0));
    const externalDb = await externalDbStatus();

    res.json({
      overview: {
        users_total: await one("SELECT COUNT(*) AS c FROM users"),
        users_today: await one("SELECT COUNT(*) AS c FROM users WHERE substr(created_at,1,10) = ?", today),
        users_7d: await one("SELECT COUNT(*) AS c FROM users WHERE created_at >= ?", weekAgo),
        admins_total: await one("SELECT COUNT(*) AS c FROM users WHERE is_admin = 1"),
        star_pending: await one("SELECT COUNT(*) AS c FROM subscriptions WHERE status = 'pending_star'"),
        projects_total: await one("SELECT COUNT(*) AS c FROM projects WHERE deleted_at IS NULL"),
        generations_total: await one("SELECT COUNT(*) AS c FROM generation_runs"),
        generations_24h: await one("SELECT COUNT(*) AS c FROM generation_runs WHERE created_at >= ?", new Date(Date.now() - 86400_000).toISOString()),
        generations_active: await one("SELECT COUNT(*) AS c FROM generation_runs WHERE status IN ('queued','running')"),
        credits_outstanding: await one("SELECT COALESCE(SUM(balance),0) AS c FROM wallets"),
        credits_spent_total: Math.abs(await one("SELECT COALESCE(SUM(amount),0) AS c FROM credit_transactions WHERE amount < 0")),
        logins_today: await one("SELECT COUNT(*) AS c FROM login_events WHERE event = 'login' AND substr(created_at,1,10) = ?", today),
        logins_7d: await one("SELECT COUNT(*) AS c FROM login_events WHERE event = 'login' AND created_at >= ?", weekAgo),
        failed_logins_24h: await one("SELECT COUNT(*) AS c FROM login_events WHERE event = 'login_failed' AND created_at >= ?", new Date(Date.now() - 86400_000).toISOString()),
        publishes_total: await one("SELECT COUNT(*) AS c FROM publishes"),
        installs_total: await one("SELECT COUNT(*) AS c FROM activity_log WHERE action = 'marketplace.installed'"),
        external_db: externalDb.configured ? "connected" : "not_configured",
        generated_at: nowIso(),
      },
    });
  }));

  /* ── daily time series ─────────────────────────────────────────────────── */
  r.get("/stats", ah(async (req, res) => {
    const days = clampInt(req.query.days, 7, 30, 14);
    const keys = daySeries(days);
    const signups = await countByDay("users", "created_at", days);
    const logins = await countByDay("login_events", "created_at", days, "AND event = 'login'");
    const failedLogins = await countByDay("login_events", "created_at", days, "AND event = 'login_failed'");
    const generations = await countByDay("generation_runs", "created_at", days);
    const creditsGranted = await sumByDay("credit_transactions", "created_at", "amount", days, 1);
    res.json({
      days,
      series: keys.map((date) => ({
        date,
        signups: signups[date] ?? 0,
        logins: logins[date] ?? 0,
        failed_logins: failedLogins[date] ?? 0,
        generations: generations[date] ?? 0,
        credits_granted: creditsGranted[date] ?? 0,
      })),
    });
  }));

  /* ── users directory (password hashes never leave this module) ─────────── */
  r.get("/users", ah(async (req, res) => {
    const page = clampInt(req.query.page, 1, 10_000, 1);
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 80) : "";
    const like = `%${search.toLowerCase()}%`;
    /* lower() on both sides — case-insensitive on SQLite AND PostgreSQL */
    const where = search ? "WHERE lower(u.email) LIKE ? OR lower(u.name) LIKE ?" : "";
    const args = search ? [like, like] : [];
    const total = Number((await db.get(`SELECT COUNT(*) AS c FROM users u ${where}`, args)).c);
    const rows = await db.all(
      `SELECT u.id, u.name, u.email, u.locale, u.theme, u.is_admin, u.created_at, u.github_username,
              u.github_star_verified_at,
              w.balance, s.plan_code, s.status AS sub_status,
              (SELECT COUNT(*) FROM projects p WHERE p.user_id = u.id AND p.deleted_at IS NULL) AS projects_count,
              (SELECT MAX(created_at) FROM login_events le WHERE le.user_id = u.id AND le.event = 'login') AS last_login_at
       FROM users u
       LEFT JOIN wallets w ON w.user_id = u.id
       LEFT JOIN subscriptions s ON s.user_id = u.id
       ${where}
       ORDER BY u.created_at DESC LIMIT ? OFFSET ?`,
      [...args, PAGE_SIZE, (page - 1) * PAGE_SIZE],
    );
    res.json({
      data: rows.map((u) => ({
        id: u.id, name: u.name, email: u.email, locale: u.locale, theme: u.theme,
        is_admin: Boolean(u.is_admin), plan_code: u.plan_code ?? "free", sub_status: u.sub_status ?? "active",
        balance: u.balance ?? 0, projects_count: u.projects_count,
        github_username: u.github_username ?? null,
        star_verified: Boolean(u.github_star_verified_at),
        created_at: u.created_at, last_login_at: u.last_login_at ?? null,
      })),
      total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    });
  }));

  /* ── user detail — everything about one account, one call ──────────────── */
  r.get("/users/:id", ah(async (req, res) => {
    const row = await userRow(req.params.id);
    if (!row) return res.status(404).json({ message: "User not found.", code: "not_found" });
    const projects = await db.all(
      "SELECT id, name, status, category, created_at, updated_at FROM projects WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 20",
      [row.id],
    );
    const runs = await db.all(
      "SELECT id, mode, status, credits_spent, error, created_at, finished_at FROM generation_runs WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
      [row.id],
    );
    const logins = await db.all(
      "SELECT event, ip, user_agent, created_at FROM login_events WHERE user_id = ? ORDER BY id DESC LIMIT 15",
      [row.id],
    );
    const activity = (await db.all(
      "SELECT action, subject_type, subject_id, meta, created_at FROM activity_log WHERE user_id = ? ORDER BY id DESC LIMIT 15",
      [row.id],
    )).map((a) => ({ ...a, meta: a.meta ? JSON.parse(a.meta) : null }));
    res.json({
      user: userShape(row),
      wallet: await walletShape(row.id),
      subscription: await subscriptionShape(row.id),
      reconciliation: await reconcileWallet(row.id),
      projects, generations: runs, logins, activity,
    });
  }));

  /* ── admin credit grant — real ledger row, audited, user notified ──────── */
  r.post("/users/:id/credits", ah(async (req, res) => {
    const target = await userRow(req.params.id);
    if (!target) return res.status(404).json({ message: "User not found.", code: "not_found" });
    const amount = Number(req.body?.amount);
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (!Number.isInteger(amount) || amount < 1 || amount > 100_000) {
      return res.status(422).json({ message: "amount must be an integer between 1 and 100000.", code: "validation_failed", errors: { amount: ["must be an integer between 1 and 100000"] } });
    }
    if (reason.length < 3 || reason.length > 120) {
      return res.status(422).json({ message: "reason must be 3-120 characters — it is written to the user's ledger.", code: "validation_failed", errors: { reason: ["must be 3-120 characters"] } });
    }
    const result = await grantCredits(target.id, amount, "admin_grant", {
      reason, admin: req.user.email,
    }, { idempotencyKey: req.body?.idempotency_key ? `admin:${String(req.body.idempotency_key).slice(0, 100)}` : null });
    await pushActivity(req.user.id, "admin.credits_granted", "user", target.id, { amount, reason, target_email: target.email, already_applied: result.already_applied });
    await pushNotification(target.id, "credits_granted", "Credits added to your wallet",
      `An administrator granted you ${amount} credits ("${reason}"). New balance: ${result.balance}.`);
    res.json({ granted: amount, balance: result.balance, user_id: target.id, already_applied: result.already_applied });
  }));

  /* ── login audit trail ─────────────────────────────────────────────────── */
  r.get("/logins", ah(async (req, res) => {
    const limit = clampInt(req.query.limit, 10, 200, 60);
    const event = typeof req.query.event === "string" && ["register", "login", "login_failed", "logout"].includes(req.query.event)
      ? req.query.event : null;
    const rows = await db.all(
      `SELECT le.id, le.user_id, le.email, le.event, le.ip, le.user_agent, le.created_at, u.name
       FROM login_events le LEFT JOIN users u ON u.id = le.user_id
       ${event ? "WHERE le.event = ?" : ""} ORDER BY le.id DESC LIMIT ?`,
      [...(event ? [event] : []), limit],
    );
    res.json({ data: rows.map((r2) => ({ ...r2, user_id: r2.user_id ?? null })) });
  }));

  /* ── credit ledger ("purchases") — real payments are still pending ─────── */
  r.get("/purchases", ah(async (req, res) => {
    const page = clampInt(req.query.page, 1, 10_000, 1);
    const kind = typeof req.query.kind === "string" && ["grant", "spend", "refund"].includes(req.query.kind)
      ? req.query.kind : null;
    const rows = await db.all(
      `SELECT ct.id, ct.user_id, ct.amount, ct.balance_after, ct.reason, ct.meta, ct.created_at, u.email, u.name
       FROM credit_transactions ct LEFT JOIN users u ON u.id = ct.user_id
       ORDER BY ct.id DESC`,
    );
    const classified = rows
      .map((t) => ({ ...t, kind: ledgerKind(t.reason), meta: t.meta ? JSON.parse(t.meta) : null }))
      .filter((t) => (kind ? t.kind === kind : true));
    const totals = {
      granted: rows.filter((t) => t.amount > 0).reduce((s, t) => s + Number(t.amount), 0),
      spent: Math.abs(rows.filter((t) => t.amount < 0).reduce((s, t) => s + Number(t.amount), 0)),
      refunds: rows.filter((t) => t.reason.includes("refund")).reduce((s, t) => s + Math.abs(Number(t.amount)), 0),
      transactions: rows.length,
    };
    res.json({
      data: classified.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
      total: classified.length, page, pages: Math.max(1, Math.ceil(classified.length / PAGE_SIZE)),
      totals,
      payments_status: "pending_integration",
    });
  }));

  /* ── external database mirror ──────────────────────────────────────────── */
  r.get("/external-db", ah(async (_req, res) => {
    res.json(await externalDbStatus());
  }));

  r.post("/external-db/sync", ah(async (_req, res) => {
    const result = await syncExternalDb({ manual: true });
    res.json(result);
  }));

  r.post("/external-db/test", ah(async (_req, res) => {
    const result = await testExternalDbConnection();
    res.json(result);
  }));

  return r;
}
