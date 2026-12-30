/**
 * TEKA UNIVERSE — "Sign in with GitHub" (v1.5, security-hotfixed).
 *
 * The durable upgrade path the star-gate docs promised: instead of scanning a
 * public starred list by username, the identity comes from GitHub itself and
 * the star check runs against the user's own authenticated session
 * (GET /user/starred/{owner}/{repo} → 204). No handle spoofing is possible.
 *
 * Security model:
 *  - Client ID is public by design (default: the deployment's OAuth app).
 *    The client secret is GITHUB_CLIENT_SECRET — server-side env only, never
 *    committed, never sent to the browser. Without it every endpoint answers
 *    honestly: GitHub sign-in is not configured; nothing is faked.
 *  - OAuth `state` is an unguessable random value stored hashed server-side,
 *    single-use, 10-minute TTL — CSRF protection for the redirect dance.
 *    Consumption is a single atomic DELETE…RETURNING: a replayed or
 *    concurrent state reads nothing and deletes nothing.
 *  - The SPA never receives the GitHub access token. The callback issues a
 *    one-time exchange code (hashed, 90-second TTL, consumed by one atomic
 *    UPDATE…RETURNING — concurrent swaps of the same code cannot both win)
 *    that the SPA swaps for a real TEKA bearer token. The GitHub token is
 *    AES-256-GCM encrypted at rest (secretbox.js, TEKA_TOKEN_KEY), never
 *    serialized through userShape, never mirrored externally.
 *  - Account-link ownership: a `link` dance is bound server-side to the
 *    account that started it (github_oauth_states.user_id) and can ONLY
 *    attach the GitHub identity to that account. It can never sign the
 *    browser into a different account, never move data across accounts and
 *    never create an account.
 *  - Identity verification: only GitHub's VERIFIED email records
 *    (GET /user/emails) may drive account resolution. The public profile
 *    email is untrusted. Minimal scopes: read:user user:email.
 *  - Every auth event lands in login_events (IP + agent) for the admin panel.
 *  - Sign-in resolution order: by GitHub id → by verified email (links the
 *    existing account) → create the account. A GitHub-created account has an
 *    unguessable password (no email flow exists yet — sign in via GitHub).
 *  - When the verified star is found at signup/login, the Free plan unlocks
 *    through the same exactly-once ledger path as the manual star gate.
 *  - Unlink revokes the GitHub grant upstream when supported
 *    (DELETE /applications/{client_id}/token) — best-effort and reported
 *    honestly; the local link is cleared regardless.
 *
 * Configuration: GITHUB_CLIENT_ID (default baked in), GITHUB_CLIENT_SECRET
 * (required), TEKA_TOKEN_KEY (required to persist access tokens — see
 * secretbox.js), GITHUB_OAUTH_APP_URL (optional absolute SPA origin for the
 * post-callback redirect; derived from the request when unset).
 */

import { Router } from "express";
import fs from "node:fs";
import bcrypt from "bcryptjs";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { ah, newToken, nowIso, sha256 } from "./util.js";
import { tokenEncryptionEnabled } from "./secretbox.js";
import {
  db, createAccount, recordToken, userRow, userShape, refreshAllowance,
  recordLoginEvent, unlockFreePlan, isStarLocked, findUserByGithubId,
  linkGithubIdentity, findUserByEmail, walletShape, subscriptionShape, tokenUser,
  githubAccessTokenFor, isUniqueViolation,
} from "./db.js";

const CLIENT_ID = process.env.GITHUB_CLIENT_ID ?? "Ov23liwoW9Z5ZS6cOjr3";
const STAR_REPO = process.env.TEKA_STAR_REPO ?? "TEKAweb/TEKA-UNIVERSE";
const STATE_TTL_MS = 10 * 60_000;
const EXCHANGE_TTL_MS = 90_000;
const UPSTREAM_TIMEOUT_MS = 10_000;
const AUTHORIZED_SCOPES = "read:user user:email";

function configured() {
  return Boolean(process.env.GITHUB_CLIENT_SECRET);
}

function appOrigin(req) {
  if (process.env.GITHUB_OAUTH_APP_URL) return process.env.GITHUB_OAUTH_APP_URL.replace(/\/$/, "");
  const proto = String(req.headers["x-forwarded-proto"] ?? req.protocol ?? "https").split(",")[0].trim();
  const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "");
  return host ? `${proto}://${host}` : "";
}

function callbackUri(req) {
  return `${appOrigin(req)}/api/v1/auth/github/callback`;
}

function audit(req, event, { userId = null, email }) {
  recordLoginEvent({
    userId, email, event,
    ip: req.ip ?? null,
    userAgent: req.headers?.["user-agent"] ?? null,
    requestId: req.requestId ?? null,
  });
}

/* ── short-lived handshake storage (hashed at rest, consumed atomically) ── */

async function saveOAuthState(state, userId, intent) {
  const now = nowIso();
  await db.run(
    "INSERT INTO github_oauth_states (state_hash, user_id, intent, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
    [sha256(state), userId, intent, now, new Date(Date.now() + STATE_TTL_MS).toISOString()],
  );
}

/** One-time state consumption — ATOMIC. The single DELETE…RETURNING both
 *  claims and reads the row, so two callbacks racing the same state can
 *  never both observe it (PostgreSQL row locking / SQLite single-writer
 *  queue). Expired rows are consumed once all the same and then rejected. */
async function consumeOAuthState(state) {
  const hash = sha256(state);
  const rows = await db.all(
    "DELETE FROM github_oauth_states WHERE state_hash = ? RETURNING user_id, intent, expires_at",
    [hash],
  );
  const row = rows[0] ?? null;
  if (!row) return null;
  if (row.expires_at < nowIso()) return null; // expired — single-use either way
  return row;
}

async function saveExchangeCode(userId) {
  const code = newToken();
  await db.run(
    "INSERT INTO github_exchange_codes (code_hash, user_id, expires_at) VALUES (?, ?, ?)",
    [sha256(code), userId, new Date(Date.now() + EXCHANGE_TTL_MS).toISOString()],
  );
  return code;
}

/** One-time exchange-code consumption — ATOMIC. `used_at` is stamped by the
 *  same UPDATE…RETURNING that reads the row, guarded by `used_at IS NULL`:
 *  concurrent swaps of one code race on the row lock and exactly one of them
 *  gets a row back. Expired codes are consumed once all the same and then
 *  rejected — replay of an expired code can never succeed. */
async function consumeExchangeCode(code) {
  const hash = sha256(String(code ?? ""));
  const rows = await db.all(
    "UPDATE github_exchange_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL RETURNING user_id, expires_at",
    [nowIso(), hash],
  );
  const row = rows[0] ?? null;
  if (!row) return null;
  if (row.expires_at < nowIso()) return null;
  return row;
}

/* ── upstream GitHub calls (injected in tests; production always hits GitHub) ── */

let upstream = {
  exchangeCode: async ({ code, redirectUri }) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    try {
      const res = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { "Accept": "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: CLIENT_ID,
          client_secret: process.env.GITHUB_CLIENT_SECRET,
          code,
          redirect_uri: redirectUri,
        }),
        signal: controller.signal,
      });
      const body = await res.json().catch(() => null);
      return body?.access_token ? { accessToken: body.access_token } : { error: body?.error ?? "exchange_failed" };
    } catch {
      return { error: "github_unreachable" };
    } finally {
      clearTimeout(timer);
    }
  },
  fetchIdentity: async (accessToken) => {
    const headers = {
      "Accept": "application/vnd.github+json",
      "User-Agent": "TEKA-UNIVERSE/oauth",
      "Authorization": `Bearer ${accessToken}`,
    };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    try {
      const userRes = await fetch("https://api.github.com/user", { headers, signal: controller.signal });
      if (!userRes.ok) return { error: "identity_failed", status: userRes.status };
      const user = await userRes.json().catch(() => null);
      if (!user || !Number.isFinite(Number(user.id))) return { error: "identity_failed" };
      /* Account resolution trusts ONLY GitHub's verified email records.
       * user.email is the public profile email — a user-chosen field that is
       * not proof of verification, so it is never used for ownership unless
       * the verified list confirms it. The user:email scope covers private
       * addresses (visibility "private" rows are still verified-flagged). */
      const emailRes = await fetch("https://api.github.com/user/emails", { headers, signal: controller.signal });
      if (!emailRes.ok) {
        return { error: "email_unavailable", status: emailRes.status };
      }
      const emails = await emailRes.json().catch(() => null);
      if (!Array.isArray(emails)) return { error: "email_unavailable" };
      const email = selectVerifiedEmail(user, emails);
      if (!email) return { error: "email_unavailable" };
      return { identity: { id: user.id, login: user.login, name: user.name ?? user.login, email } };
    } catch {
      return { error: "github_unreachable" };
    } finally {
      clearTimeout(timer);
    }
  },
  /** The durable star check: 204 when the authenticated user stars the repo. */
  checkStarByToken: async (accessToken) => {
    const headers = {
      "Accept": "application/vnd.github+json",
      "User-Agent": "TEKA-UNIVERSE/star-gate",
      "Authorization": `Bearer ${accessToken}`,
    };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    try {
      const res = await fetch(`https://api.github.com/user/starred/${STAR_REPO}`, { headers, signal: controller.signal });
      if (res.status === 204) return { verdict: "starred" };
      if (res.status === 404) return { verdict: "not_starred" };
      return { verdict: "unreachable", status: res.status };
    } catch {
      return { verdict: "unreachable" };
    } finally {
      clearTimeout(timer);
    }
  },
  /** Revoke the GitHub grant on unlink (OAuth Apps API). Basic auth with the
   *  app credentials; 204 = revoked, 404 = the token is not associated with
   *  this app (nothing to revoke). Best-effort: callers report the outcome
   *  honestly and never block unlinking on it. */
  revokeToken: async (accessToken) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    try {
      const res = await fetch(`https://api.github.com/applications/${CLIENT_ID}/token`, {
        method: "DELETE",
        headers: {
          "Accept": "application/vnd.github+json",
          "User-Agent": "TEKA-UNIVERSE/oauth",
          "Authorization": `Basic ${Buffer.from(`${CLIENT_ID}:${process.env.GITHUB_CLIENT_SECRET ?? ""}`).toString("base64")}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ access_token: accessToken }),
        signal: controller.signal,
      });
      if (res.ok || res.status === 404) return { revoked: true, status: res.status };
      return { revoked: false, status: res.status };
    } catch {
      return { revoked: false, error: "github_unreachable" };
    } finally {
      clearTimeout(timer);
    }
  },
};

export function __setUpstream(fn) {
  upstream = fn(upstream);
}

/* Test-only fixture seam — mirrors the TEKA_STAR_FIXTURE conventions used by
   the star gate: a spawned test server points TEKA_OAUTH_IDENTITY at a JSON
   identity and TEKA_OAUTH_VERDICT_FILE at a file whose content ("starred" |
   "not_starred" | "unreachable") is read on every star check, so tests can
   flip verdicts between calls. Production never sets these; the default
   upstream above always talks to the real GitHub. */
if (process.env.TEKA_OAUTH_IDENTITY) {
  const fixtureIdentity = JSON.parse(process.env.TEKA_OAUTH_IDENTITY);
  const readVerdict = () => {
    try {
      return fs.readFileSync(process.env.TEKA_OAUTH_VERDICT_FILE, "utf8").trim() || "unreachable";
    } catch {
      return "unreachable";
    }
  };
  upstream = {
    exchangeCode: async () => ({ accessToken: "gho_fixture_token" }),
    fetchIdentity: async () => ({ identity: fixtureIdentity }),
    checkStarByToken: async () => ({ verdict: readVerdict() }),
    revokeToken: async () => ({ revoked: true, status: 204 }),
  };
}

/* ── identity + account resolution ── */

/**
 * Picks the account-owning email from GitHub's verified email records.
 * Pure function (unit-tested). Rules:
 *  - primary + verified wins; any verified email is the fallback;
 *  - the public profile email (user.email) counts ONLY when the verified
 *    records confirm it — unverified data never decides ownership;
 *  - no verified email at all → null (the caller reports email_unavailable).
 */
export function selectVerifiedEmail(user, emails) {
  const verified = (Array.isArray(emails) ? emails : [])
    .filter((e) => e && e.verified === true && typeof e.email === "string" && e.email.length > 0);
  const primary = verified.find((e) => e.primary === true);
  const chosen = primary?.email ?? verified[0]?.email ?? null;
  if (chosen) return chosen;
  const publicEmail = typeof user?.email === "string" ? user.email.trim() : "";
  if (publicEmail && verified.some((e) => e.email.toLowerCase() === publicEmail.toLowerCase())) {
    return publicEmail;
  }
  return null;
}

/** Sign-in intent — resolve by GitHub id → verified email → create account. */
async function resolveSignIn({ ghId, username, email, accessToken, at, req, identityName }) {
  // 1. already linked → plain sign-in
  const linked = await findUserByGithubId(ghId);
  if (linked) {
    const outcome = await safeLink(linked.id, { ghId, username, accessToken, at }, {
      onConflict: () => ({ error: "identity_conflict", message: "This GitHub account is already linked to another TEKA account." }),
    });
    if (outcome.error) return outcome;
    audit(req, "github_login", { userId: linked.id, email: linked.email });
    return { userId: linked.id };
  }

  // 2. same verified email → link the existing account (or claim by this sign-in)
  const byEmail = await findUserByEmail(email);
  if (byEmail) {
    const conflict = await db.get("SELECT id FROM users WHERE github_id = ?", [ghId]);
    if (conflict && conflict.id !== byEmail.id) {
      return { error: "identity_conflict", message: "This GitHub account is already linked to another TEKA account." };
    }
    const outcome = await safeLink(byEmail.id, { ghId, username, accessToken, at }, {
      onConflict: () => ({ error: "identity_conflict", message: "This GitHub account is already linked to another TEKA account." }),
    });
    if (outcome.error) return outcome;
    audit(req, "github_link", { userId: byEmail.id, email: byEmail.email });
    return { userId: byEmail.id };
  }

  // 3. new account — unguessable password (no email flow exists yet)
  const name = String(identityName ?? username ?? "GitHub user").trim().slice(0, 60) || "GitHub user";
  const id = await createAccount({ name, email, passwordHash: bcrypt.hashSync(newToken(), 10) });
  await safeLink(id, { ghId, username, accessToken, at }, {
    // a concurrent sign-in claimed the identity first — this account was
    // created seconds ago and never owned data; report the conflict honestly
    onConflict: () => ({ error: "identity_conflict", message: "This GitHub account was just linked to another TEKA account. Sign in with GitHub instead." }),
  });
  audit(req, "github_signup", { userId: id, email });
  return { userId: id };
}

/** Link intent — bind the identity EXCLUSIVELY to the initiating account.
 *  Never creates an account, never issues a session for anyone else, never
 *  moves projects/credits/subscription/preferences across accounts. */
async function resolveLink({ initiatingUserId, ghId, username, email, accessToken, at, req }) {
  // 1. the dance must carry a valid initiating account and that account
  //    must still exist (it was validated at /start — re-validated now)
  const owner = initiatingUserId ? await userRow(initiatingUserId) : null;
  if (!owner) {
    return {
      error: "link_state_invalid",
      message: "This link attempt is not bound to a valid TEKA account. Sign in and start the link again from Settings — nothing was changed.",
    };
  }
  // 2. the identity must not already belong to a DIFFERENT TEKA account
  const linked = await findUserByGithubId(ghId);
  if (linked && linked.id !== owner.id) {
    return {
      error: "identity_conflict",
      message: "This GitHub account is already linked to another TEKA account. Unlink it there first — nothing was changed on your account.",
    };
  }
  // 3. a conflicting email must not silently switch accounts
  const byEmail = await findUserByEmail(email);
  if (byEmail && byEmail.id !== owner.id) {
    return {
      error: "email_conflict",
      message: `A different TEKA account (${byEmail.email}) already uses this GitHub email. Linking would merge two identities, so it was rejected — nothing was changed.`,
    };
  }
  // 4. bind exclusively to the initiating account. Projects, credits,
  //    subscription and preferences stay untouched; the DB-level unique
  //    index on github_id backstops the check above under concurrency.
  const outcome = await safeLink(owner.id, { ghId, username, accessToken, at }, {
    onConflict: () => ({
      error: "identity_conflict",
      message: "This GitHub account was just linked to another TEKA account. Unlink it there first — nothing was changed on your account.",
    }),
  });
  if (outcome.error) return outcome;
  audit(req, "github_link", { userId: owner.id, email: owner.email });
  return { userId: owner.id, linked: true };
}

/** Writes the identity link; a lost race against the github_id unique index
 *  becomes the caller's honest conflict answer instead of a 500. */
async function safeLink(userId, { ghId, username, accessToken, at }, { onConflict }) {
  try {
    await linkGithubIdentity(userId, { githubId: ghId, username, accessToken, at });
    return { ok: true };
  } catch (err) {
    if (isUniqueViolation(err)) {
      const holder = await findUserByGithubId(ghId);
      if (holder && holder.id !== userId) return onConflict();
    }
    throw err;
  }
}

async function resolveAccount({ identity, accessToken, req, intent, initiatingUserId }) {
  const now = nowIso();
  const ghId = String(identity.id);
  const username = String(identity.login ?? "").slice(0, 60);
  const email = identity.email ? String(identity.email).toLowerCase() : null;
  if (!email) {
    return { error: "email_unavailable", message: "GitHub did not share a verified email address — TEKA needs one to identify the account. Add a verified email on GitHub and try again." };
  }

  if (intent === "link") {
    return resolveLink({ initiatingUserId, ghId, username, email, accessToken, at: now, req });
  }
  return resolveSignIn({ ghId, username, email, accessToken, at: now, req, identityName: identity.name });
}

/** Free-plan unlock through the authenticated star check — the real gate. */
async function maybeUnlockByStar(userId, accessToken, username) {
  if (!(await isStarLocked(userId))) return { unlocked: false, already_unlocked: true };
  const out = await upstream.checkStarByToken(accessToken);
  if (out.verdict === "starred") {
    const result = await unlockFreePlan(userId, { username });
    await refreshAllowance(userId);
    return { unlocked: result.unlocked, granted: result.granted };
  }
  return { unlocked: false, star_verdict: out.verdict }; // honest: not starred / unreachable
}

export function githubOAuthRoutes() {
  const r = Router();

  /** Frontend completion page — absolute when the SPA lives on another origin. */
  const completeRedirect = (req, res, qs) => {
    const target = `${appOrigin(req)}/auth/github/complete?${qs.toString()}`;
    res.redirect(target);
  };

  /** Status for the UI — no secrets, just capability truth. Bearer is
   *  optional: anonymous visitors learn whether GitHub sign-in is on; signed-in
   *  users also learn their own link state. */
  r.get("/status", rateLimit("general"), ah(async (req, res) => {
    const raw = (req.headers.authorization ?? "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
    const viewer = raw ? await tokenUser(raw) : null;
    const row = viewer ? await userRow(viewer.id) : null;
    const user = row
      ? {
          linked: Boolean(row.github_id),
          username: row.github_username ?? null,
          linked_at: row.github_login_at ?? null,
        }
      : null;
    res.json({
      configured: configured(),
      client_id: CLIENT_ID,
      redirect_uri: callbackUri(req),
      /* capability truth: tokens persist only when the encryption key is set
         (secretbox.js) — never a secret, just an honest deployment fact */
      token_encryption: tokenEncryptionEnabled() ? "encrypted" : "disabled",
      user,
    });
  }));

  /**
   * Start the dance. Browser navigation → 302 to GitHub. A POST with a
   * bearer token (linking from Settings) returns the authorize URL as JSON.
   * A link dance is bound server-side to THIS account via the state row.
   */
  const start = ah(async (req, res) => {
    if (!configured()) {
      const message = "GitHub sign-in is not configured on this deployment yet (missing GITHUB_CLIENT_SECRET). Nothing was started.";
      if (req.method === "POST") {
        return res.status(503).json({ message, code: "github_not_configured" });
      }
      return completeRedirect(req, res, new URLSearchParams({ error: "github_not_configured", message }));
    }
    const bearerHeader = req.headers.authorization ?? "";
    const tokenMatch = bearerHeader.match(/^Bearer\s+(.+)$/i);
    const intent = tokenMatch ? "link" : "signin";
    let userId = null;
    if (intent === "link") {
      const user = await tokenUser(tokenMatch[1]);
      if (!user) return res.status(401).json({ message: "Unauthenticated.", code: "unauthenticated" });
      userId = user.id;
    }
    const state = newToken();
    await saveOAuthState(state, userId, intent);
    const params = new URLSearchParams({
      client_id: CLIENT_ID,
      redirect_uri: callbackUri(req),
      state,
      scope: AUTHORIZED_SCOPES,
      allow_signup: "true",
    });
    const url = `https://github.com/login/oauth/authorize?${params.toString()}`;
    if (req.method === "POST") return res.json({ authorize_url: url });
    res.redirect(url);
  });
  r.get("/start", rateLimit("auth"), start);
  r.post("/start", rateLimit("auth"), authenticate, start);

  /** GitHub redirects here — validate, resolve, unlock, hand over a code. */
  r.get("/callback", rateLimit("auth"), ah(async (req, res) => {
    const code = String(req.query.code ?? "");
    const state = String(req.query.state ?? "");
    const oauthError = String(req.query.error ?? "");
    if (oauthError) {
      audit(req, "github_oauth_denied", { email: "(github)" });
      return completeRedirect(req, res, new URLSearchParams({
        error: "access_denied",
        message: "GitHub sign-in was canceled — nothing was created or linked.",
      }));
    }
    const stateRow = state ? await consumeOAuthState(state) : null;
    if (!stateRow) {
      return completeRedirect(req, res, new URLSearchParams({
        error: "invalid_state",
        message: "The sign-in attempt expired or was replayed. Start again — nothing was changed.",
      }));
    }
    if (!code) {
      return completeRedirect(req, res, new URLSearchParams({
        error: "missing_code",
        message: "GitHub did not return an authorization code. Start again.",
      }));
    }

    const exchange = await upstream.exchangeCode({ code, redirectUri: callbackUri(req) });
    if (!exchange.accessToken) {
      return completeRedirect(req, res, new URLSearchParams({
        error: "exchange_failed",
        message: "The GitHub authorization could not be completed (upstream error). Nothing was changed — try again.",
      }));
    }
    const identity = await upstream.fetchIdentity(exchange.accessToken);
    if (!identity.identity) {
      const messages = {
        email_unavailable: "GitHub did not share a verified email address — TEKA needs one to identify the account. Add a verified email on GitHub and try again. Nothing was changed.",
        github_unreachable: "GitHub did not answer the identity request (timeout or outage). Nothing was changed — try again.",
      };
      return completeRedirect(req, res, new URLSearchParams({
        error: identity.error ?? "identity_failed",
        message: messages[identity.error] ?? "GitHub did not answer the identity request. Nothing was changed — try again.",
      }));
    }

    const resolved = await resolveAccount({
      identity: identity.identity,
      accessToken: exchange.accessToken,
      req,
      intent: stateRow.intent,
      initiatingUserId: stateRow.user_id ?? null,
    });
    if (resolved.error) {
      return completeRedirect(req, res, new URLSearchParams({ error: resolved.error, message: resolved.message }));
    }

    const user = await userRow(resolved.userId);
    await refreshAllowance(resolved.userId);
    const star = await maybeUnlockByStar(resolved.userId, exchange.accessToken, user.github_username);

    const oneTime = await saveExchangeCode(resolved.userId);
    const qs = new URLSearchParams({ exchange: oneTime, intent: stateRow.intent });
    if (star.unlocked) qs.set("unlocked", "1");
    completeRedirect(req, res, qs);
  }));

  /** The SPA swaps the one-time code for its TEKA bearer token. */
  r.post("/exchange", rateLimit("auth"), ah(async (req, res) => {
    const row = await consumeExchangeCode(req.body?.code);
    if (!row) {
      audit(req, "github_exchange_failed", { email: "(github)" });
      return res.status(403).json({
        message: "This sign-in link expired or was already used. Start again — nothing was changed.",
        code: "exchange_code_invalid",
      });
    }
    await refreshAllowance(row.user_id);
    audit(req, "github_exchange", { userId: row.user_id, email: (await userRow(row.user_id))?.email ?? "(github)" });
    const token = newToken();
    await recordToken(row.user_id, token);
    const user = await userRow(row.user_id);
    res.json({
      user: userShape(user),
      token,
      wallet: await walletShape(row.user_id),
      subscription: await subscriptionShape(row.user_id),
      plan: (await subscriptionShape(row.user_id)).plan,
    });
  }));

  /** Unlink GitHub — revokes the upstream grant (best-effort, reported
   *  honestly) and clears the local identity + encrypted token. The handle
   *  stays as history; the TEKA session itself keeps working. */
  r.post("/unlink", rateLimit("auth"), authenticate, ah(async (req, res) => {
    const stored = await githubAccessTokenFor(req.user.id);
    let revoked = null; // null = there was no stored token to revoke
    if (stored) {
      const out = await upstream.revokeToken(stored);
      revoked = Boolean(out?.revoked);
    }
    await db.run(
      "UPDATE users SET github_id = NULL, github_access_token = NULL, github_login_at = NULL, updated_at = ? WHERE id = ?",
      [nowIso(), req.user.id],
    );
    audit(req, "github_unlink", { userId: req.user.id, email: req.user.email });
    res.json({ user: userShape(await userRow(req.user.id)), token_revoked: revoked, message: "GitHub account unlinked. Star verification falls back to the username scan." });
  }));

  return r;
}
