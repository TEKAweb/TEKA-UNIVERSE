/** Auth routes — real credentials, bcrypt hashing, opaque bearer tokens stored as SHA-256.
 *  Every auth event lands in login_events (IP + agent) for the admin panel;
 *  emails listed in TEKA_ADMIN_EMAILS are auto-promoted to admin (env-set bootstrap,
 *  server-side only).
 *  Session policy (v3): TEKA_SESSION_TTL_DAYS (default 30) bounds every token;
 *  expired tokens are swept periodically and never authenticate. */

import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "./ratelimit.js";
import {
  db, createAccount, recordToken, revokeToken, tokenUser, userRow, userShape,
  walletShape, subscriptionShape, refreshAllowance, recordLoginEvent,
} from "./db.js";
import { ah, newToken, nowIso, sha256 } from "./util.js";
import { appUrl, consumeActionToken, deliverAccountMail, issueActionToken, mailTransportConfigured } from "./mail.js";

export const SESSION_TTL_DAYS = Math.max(1, Number(process.env.TEKA_SESSION_TTL_DAYS) || 30);
/* Brute-force guard: after this many failed logins for ONE account inside the
   window, further attempts answer 429 until the window slides — regardless of
   how many IPs they come from. */
export const MAX_FAILED_LOGINS = Number(process.env.TEKA_MAX_FAILED_LOGINS) || 10;
const FAILED_WINDOW_MIN = 15;
const PASSWORD_MIN = 8;
/* bcrypt only reads the first 72 bytes; refuse absurd inputs instead of silently truncating */
const PASSWORD_MAX = 128;
/* When "1", a login is refused until the account's email is verified. */
const REQUIRE_VERIFIED = process.env.TEKA_REQUIRE_EMAIL_VERIFICATION === "1";

/* Comma-separated emails that get the is_admin flag on register/login.
   Empty by default — admin access is opt-in per deployment. */
const ADMIN_EMAILS = new Set(
  (process.env.TEKA_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
);

/** Env-based admin bootstrap — idempotent, audited in activity_log. */
async function maybePromoteAdmin(row) {
  if (!row?.email || !ADMIN_EMAILS.has(row.email.toLowerCase()) || row.is_admin) return;
  await db.run("UPDATE users SET is_admin = 1, updated_at = ? WHERE id = ?", [nowIso(), row.id]);
  try {
    await db.run(
      "INSERT INTO activity_log (user_id, action, subject_type, subject_id, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [row.id, "admin.promoted", "system", "env_bootstrap", null, nowIso()],
    );
  } catch { /* audit must not break auth */ }
}

/* hash of a random value — used only to equalize timing for unknown accounts */
const DUMMY_HASH = bcrypt.hashSync(`${Math.random()}${Date.now()}`, 10);

function passwordError(password) {
  if (typeof password !== "string" || password.length < PASSWORD_MIN) return `must be at least ${PASSWORD_MIN} characters`;
  if (password.length > PASSWORD_MAX) return `must be at most ${PASSWORD_MAX} characters`;
  return null;
}

/** Failed logins recorded for one email inside the window. */
async function recentFailures(email) {
  const since = new Date(Date.now() - FAILED_WINDOW_MIN * 60_000).toISOString();
  const row = await db.get(
    "SELECT COUNT(*) AS c FROM login_events WHERE email = ? AND event = 'login_failed' AND created_at > ?",
    [String(email).slice(0, 200), since],
  );
  return Number(row?.c ?? 0);
}

async function sendVerificationMail(user, rawToken) {
  const link = appUrl(`/verify-email?token=${encodeURIComponent(rawToken)}`);
  return deliverAccountMail({
    to: user.email,
    subject: "TEKA UNIVERSE — confirm your email",
    text: `Hello ${user.name},\n\nConfirm your email address to finish securing your TEKA UNIVERSE account:\n${link}\n\nThe link expires in 24 hours. If you did not create an account, you can ignore this email.`,
    html: `<p>Hello ${user.name},</p><p>Confirm your email address to finish securing your TEKA UNIVERSE account:</p><p><a href="${link}">Confirm email</a></p><p>The link expires in 24 hours. If you did not create an account, you can ignore this email.</p>`,
  });
}

function audit(req, event, { userId = null, email }) {
  recordLoginEvent({
    userId, email, event,
    ip: req.ip ?? null,
    userAgent: req.headers?.["user-agent"] ?? null,
    requestId: req.requestId ?? null,
  });
}

export function authRoutes() {
  const r = Router();

  r.post("/register", rateLimit("auth"), ah(async (req, res) => {
    const body = req.body ?? {};
    const errors = {};
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (name.length < 2 || name.length > 60) errors.name = ["must be 2-60 characters"];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = ["must be a valid email address"];
    const pwError = passwordError(password);
    if (pwError) errors.password = [pwError];
    if (Object.keys(errors).length) {
      return res.status(422).json({ message: "Validation failed.", errors, code: "validation_failed" });
    }
    const exists = await db.get("SELECT id FROM users WHERE email = ?", [email]);
    if (exists) {
      return res.status(422).json({ message: "This email is already registered.", errors: { email: ["already taken"] }, code: "email_taken" });
    }
    /* Persian browsers get a Persian workspace from the very first session —
       the language is inferred from Accept-Language and can be changed later. */
    const acceptsFa = String(req.headers["accept-language"] ?? "").toLowerCase().startsWith("fa");
    const id = await createAccount({
      name, email, passwordHash: await bcrypt.hash(password, 10),
      locale: body.locale === "fa" || acceptsFa ? "fa" : "en",
    });
    await maybePromoteAdmin({ id, email, is_admin: 0 });
    audit(req, "register", { userId: id, email });
    /* email verification is sent when a mail transport is configured; it never
       blocks registration unless TEKA_REQUIRE_EMAIL_VERIFICATION=1 */
    if (mailTransportConfigured()) {
      const raw = await issueActionToken(id, "email_verify");
      await sendVerificationMail({ id, name, email }, raw);
    }
    const token = newToken();
    await recordToken(id, token, SESSION_TTL_DAYS);
    res.status(201).json({ user: userShape(await userRow(id)), token });
  }));

  r.post("/login", rateLimit("auth"), ah(async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (await recentFailures(email) >= MAX_FAILED_LOGINS) {
      audit(req, "login_throttled", { email: email || "(empty)" });
      return res.status(429).json({ message: "Too many failed sign-in attempts for this account. Try again in a few minutes.", code: "too_many_attempts" });
    }
    const row = await db.get("SELECT * FROM users WHERE email = ?", [email]);
    // a dummy compare keeps unknown accounts on the same timing path as known ones
    const ok = row ? await bcrypt.compare(password, row.password_hash) : (await bcrypt.compare(password, DUMMY_HASH), false);
    if (!row || !ok) {
      audit(req, "login_failed", { userId: row?.id ?? null, email: email || "(empty)" });
      return res.status(422).json({ message: "These credentials do not match our records.", code: "invalid_credentials" });
    }
    if (REQUIRE_VERIFIED && !row.email_verified_at) {
      return res.status(403).json({ message: "Confirm your email address before signing in.", code: "email_unverified" });
    }
    await maybePromoteAdmin(row);
    await refreshAllowance(row.id);
    audit(req, "login", { userId: row.id, email: row.email });
    const token = newToken();
    await recordToken(row.id, token, SESSION_TTL_DAYS);
    res.json({ user: userShape(row), token });
  }));

  /* ── password recovery ──────────────────────────────────────────────────
     Both steps answer the same way whether or not the account exists, so the
     flow cannot be used to probe registered emails. */

  r.post("/password/forgot", rateLimit("auth"), ah(async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const generic = { message: "If that email is registered, a reset link is on its way.", code: "reset_requested" };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.json(generic);
    const row = await db.get("SELECT id, name, email FROM users WHERE email = ?", [email]);
    if (row) {
      const raw = await issueActionToken(row.id, "password_reset");
      const link = appUrl(`/reset-password?token=${encodeURIComponent(raw)}`);
      await deliverAccountMail({
        to: row.email,
        subject: "TEKA UNIVERSE — reset your password",
        text: `Hello ${row.name},\n\nReset your TEKA UNIVERSE password with this link (valid for 30 minutes, usable once):\n${link}\n\nIf you did not ask for a reset, ignore this email — your password stays unchanged.`,
        html: `<p>Hello ${row.name},</p><p>Reset your TEKA UNIVERSE password with this link (valid for 30 minutes, usable once):</p><p><a href="${link}">Reset password</a></p><p>If you did not ask for a reset, ignore this email — your password stays unchanged.</p>`,
      });
    }
    res.json(generic);
  }));

  r.post("/password/reset", rateLimit("auth"), ah(async (req, res) => {
    const raw = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const pwError = passwordError(password);
    if (pwError) return res.status(422).json({ message: "Validation failed.", errors: { password: [pwError] }, code: "validation_failed" });
    const hit = raw ? await consumeActionToken(raw, "password_reset") : null;
    if (!hit) {
      return res.status(422).json({ message: "This reset link is invalid, expired or already used. Request a new one.", code: "reset_token_invalid" });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    await db.run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", [passwordHash, nowIso(), hit.userId]);
    // every existing session is revoked; the response carries the only valid session
    await db.run("DELETE FROM tokens WHERE user_id = ?", [hit.userId]);
    audit(req, "password_reset", { userId: hit.userId, email: hit.email });
    const token = newToken();
    await recordToken(hit.userId, token, SESSION_TTL_DAYS);
    res.json({ user: userShape(await userRow(hit.userId)), token, message: "Password updated." });
  }));

  /* ── email verification (optional unless TEKA_REQUIRE_EMAIL_VERIFICATION=1) ── */

  r.post("/email/resend", rateLimit("auth"), authenticate, ah(async (req, res) => {
    if (req.user.email_verified_at) return res.json({ message: "Email already confirmed.", email_verified: true });
    const raw = await issueActionToken(req.user.id, "email_verify");
    const delivered = await sendVerificationMail(req.user, raw);
    if (!delivered.ok && !mailTransportConfigured()) {
      // honest: without a transport nothing was sent — say so instead of pretending
      return res.status(503).json({ message: "Email delivery is not configured on this deployment yet.", code: "mail_not_configured" });
    }
    res.json({ message: "Confirmation email sent.", email_verified: false, delivered: delivered.ok });
  }));

  r.post("/email/verify", rateLimit("auth"), ah(async (req, res) => {
    const raw = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    const hit = raw ? await consumeActionToken(raw, "email_verify") : null;
    if (!hit) {
      return res.status(422).json({ message: "This confirmation link is invalid, expired or already used.", code: "verify_token_invalid" });
    }
    await db.run("UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?", [nowIso(), nowIso(), hit.userId]);
    audit(req, "email_verified", { userId: hit.userId, email: hit.email });
    res.json({ message: "Email confirmed.", email_verified: true, user: userShape(await userRow(hit.userId)) });
  }));

  r.post("/logout", ah(async (req, res) => {
    const raw = bearer(req);
    if (raw) {
      const user = await tokenUser(raw);
      if (user) audit(req, "logout", { userId: user.id, email: user.email });
      await revokeToken(raw);
    }
    res.json({ message: "Logged out." });
  }));

  r.get("/me", authenticate, ah(async (req, res) => {
    await refreshAllowance(req.user.id);
    const subscription = await subscriptionShape(req.user.id);
    res.json({ user: userShape(req.user), wallet: await walletShape(req.user.id), subscription, plan: subscription.plan });
  }));

  return r;
}

export function bearer(req) {
  const header = req.headers.authorization ?? "";
  const m = header.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

/** Middleware: resolves the bearer token to a user or answers 401. */
export const authenticate = ah(async (req, res, next) => {
  const raw = bearer(req);
  if (!raw) {
    return res.status(401).json({ message: "Unauthenticated.", code: "unauthenticated" });
  }
  const user = await tokenUser(raw);
  if (!user) {
    return res.status(401).json({ message: "Session expired or token invalid — sign in again.", code: "token_invalid" });
  }
  await db.run("UPDATE tokens SET last_used_at = ? WHERE token_hash = ?", [nowIso(), sha256(raw)]);
  req.user = user;
  req.rawToken = raw;
  next();
});
