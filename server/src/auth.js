/** Auth routes — real credentials, bcrypt hashing, opaque bearer tokens stored as SHA-256.
 *  v1.4 — every auth event lands in login_events (IP + agent) for the admin panel;
 *  emails listed in TEKA_ADMIN_EMAILS are auto-promoted to admin (env-set bootstrap,
 *  server-side only). */

import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "./ratelimit.js";
import {
  db, createAccount, recordToken, revokeToken, tokenUser, userRow, userShape,
  walletShape, subscriptionShape, refreshAllowance, recordLoginEvent,
} from "./db.js";
import { newToken, nowIso, sha256 } from "./util.js";

/* Comma-separated emails that get the is_admin flag on register/login.
   Empty by default — admin access is opt-in per deployment. */
const ADMIN_EMAILS = new Set(
  (process.env.TEKA_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);

/** Env-based admin bootstrap — idempotent, audited in activity_log. */
function maybePromoteAdmin(row) {
  if (!row?.email || !ADMIN_EMAILS.has(row.email.toLowerCase()) || row.is_admin) return;
  db.prepare("UPDATE users SET is_admin = 1, updated_at = ? WHERE id = ?").run(nowIso(), row.id);
  pushActivitySafe(row.id);
}

function pushActivitySafe(userId) {
  try {
    db.prepare(
      "INSERT INTO activity_log (user_id, action, subject_type, subject_id, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(userId, "admin.promoted", "system", "env_bootstrap", null, nowIso());
  } catch { /* audit must not break auth */ }
}

function audit(req, event, { userId = null, email }) {
  recordLoginEvent({ userId, email, event, ip: req.ip ?? null, userAgent: req.headers?.["user-agent"] ?? null });
}

export function authRoutes() {
  const r = Router();

  r.post("/register", rateLimit("auth"), (req, res) => {
    const body = req.body ?? {};
    const errors = {};
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (name.length < 2 || name.length > 60) errors.name = ["must be 2-60 characters"];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = ["must be a valid email address"];
    if (password.length < 8) errors.password = ["must be at least 8 characters"];
    if (Object.keys(errors).length) {
      return res.status(422).json({ message: "Validation failed.", errors, code: "validation_failed" });
    }
    const exists = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (exists) {
      return res.status(422).json({ message: "This email is already registered.", errors: { email: ["already taken"] }, code: "email_taken" });
    }
    const id = createAccount({ name, email, passwordHash: bcrypt.hashSync(password, 10) });
    maybePromoteAdmin({ id, email, is_admin: 0 });
    audit(req, "register", { userId: id, email });
    const token = newToken();
    recordToken(id, token);
    res.status(201).json({ user: userShape(userRow(id)), token });
  });

  r.post("/login", rateLimit("auth"), (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const row = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!row || !bcrypt.compareSync(password, row.password_hash)) {
      audit(req, "login_failed", { userId: row?.id ?? null, email: email || "(empty)" });
      return res.status(422).json({ message: "These credentials do not match our records.", code: "invalid_credentials" });
    }
    maybePromoteAdmin(row);
    refreshAllowance(row.id);
    audit(req, "login", { userId: row.id, email: row.email });
    const token = newToken();
    recordToken(row.id, token);
    res.json({ user: userShape(row), token });
  });

  r.post("/logout", (req, res) => {
    const raw = bearer(req);
    if (raw) {
      const user = tokenUser(raw);
      if (user) audit(req, "logout", { userId: user.id, email: user.email });
      revokeToken(raw);
    }
    res.json({ message: "Logged out." });
  });

  r.get("/me", authenticate, (req, res) => {
    refreshAllowance(req.user.id);
    const subscription = subscriptionShape(req.user.id);
    res.json({ user: userShape(req.user), wallet: walletShape(req.user.id), subscription, plan: subscription.plan });
  });

  return r;
}

export function bearer(req) {
  const header = req.headers.authorization ?? "";
  const m = header.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

/** Middleware: resolves the bearer token to a user or answers 401. */
export function authenticate(req, res, next) {
  const raw = bearer(req);
  if (!raw) return res.status(401).json({ message: "Unauthenticated.", code: "unauthenticated" });
  const user = tokenUser(raw);
  if (!user) return res.status(401).json({ message: "Session expired or token invalid — sign in again.", code: "token_invalid" });
  db.prepare("UPDATE tokens SET last_used_at = ? WHERE token_hash = ?").run(nowIso(), sha256(raw));
  req.user = user;
  req.rawToken = raw;
  next();
}
