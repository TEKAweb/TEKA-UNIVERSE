/**
 * Account mail delivery (password reset, email verification).
 *
 * The server never pretends an email was sent. Delivery goes through ONE of:
 *   · `TEKA_MAIL_WEBHOOK_URL` (+ optional `TEKA_MAIL_WEBHOOK_TOKEN`): an HTTPS
 *     endpoint that receives `{ to, subject, text, html }` as JSON (bearer
 *     auth when a token is set) and performs the actual delivery (Resend,
 *     SendGrid, Mailgun, an internal relay…). A 2xx answer counts as delivered.
 *   · nothing configured → the mail is written to the server log with the
 *     `[auth-mail]` prefix (development only) and `ok: false` is reported.
 * Delivery failures never break the request that triggered them; the caller
 * decides what the user sees (the API answers the same way whether or not an
 * account exists, so the flow cannot be used to probe registered emails).
 */

const WEBHOOK_URL = process.env.TEKA_MAIL_WEBHOOK_URL || "";
const WEBHOOK_TOKEN = process.env.TEKA_MAIL_WEBHOOK_TOKEN || "";
const TIMEOUT_MS = 8000;

export function mailTransportConfigured() {
  return Boolean(WEBHOOK_URL);
}

/**
 * Sends an account mail. Returns `{ ok, transport }`; never throws.
 */
export async function deliverAccountMail({ to, subject, text, html }) {
  const payload = { to, subject, text, html: html ?? text };
  if (WEBHOOK_URL) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      const res = await fetch(WEBHOOK_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(WEBHOOK_TOKEN ? { Authorization: `Bearer ${WEBHOOK_TOKEN}` } : {}),
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) return { ok: true, transport: "webhook" };
      console.error(`[auth-mail] webhook answered ${res.status} — mail to ${redact(to)} not delivered`);
      return { ok: false, transport: "webhook" };
    } catch (err) {
      console.error(`[auth-mail] webhook unreachable: ${err?.message ?? err} — mail to ${redact(to)} not delivered`);
      return { ok: false, transport: "webhook" };
    }
  }
  console.info(`[auth-mail] (no transport configured) to=${redact(to)} subject="${subject}" link=${extractLink(text) ?? "-"}`);
  return { ok: false, transport: "log" };
}

function redact(email) {
  const [local, domain] = String(email).split("@");
  if (!domain) return "***";
  return `${local.slice(0, 1)}***@${domain}`;
}

function extractLink(text) {
  return String(text).match(/https?:\/\/\S+/)?.[0] ?? null;
}

/* ─────────────────────────── action tokens ─────────────────────────── */

const RESET_TTL_MIN = 30;
const VERIFY_TTL_HOURS = 24;

/**
 * Issues a single-use action token for a user and returns the raw token.
 * Older tokens of the same kind stay valid until they expire (a user may request
 * several resets); every token can be used at most once.
 */
export async function issueActionToken(userId, kind) {
  const { newToken, nowIso, sha256 } = await import("./util.js");
  const { db } = await import("./db.js");
  const raw = newToken("atk");
  const ttlMs = kind === "password_reset" ? RESET_TTL_MIN * 60_000 : VERIFY_TTL_HOURS * 3_600_000;
  await db.run(
    "INSERT INTO auth_action_tokens (id, user_id, kind, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [newToken("aat"), userId, kind, sha256(raw), new Date(Date.now() + ttlMs).toISOString(), nowIso()],
  );
  return raw;
}

/** Resolves a raw action token: `{ user, kind }` when valid (right kind, unused, unexpired), else null. */
export async function consumeActionToken(raw, kind) {
  const { sha256, nowIso } = await import("./util.js");
  const { db } = await import("./db.js");
  const row = await db.get(
    `SELECT t.*, u.email FROM auth_action_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = ? AND t.kind = ?`,
    [sha256(raw), kind],
  );
  if (!row || row.used_at || row.expires_at <= nowIso()) return null;
  // mark used first: a second concurrent request with the same token finds it consumed
  await db.run("UPDATE auth_action_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL", [nowIso(), row.id]);
  const again = await db.get("SELECT used_at FROM auth_action_tokens WHERE id = ?", [row.id]);
  if (!again?.used_at) return null;
  return { userId: row.user_id, email: row.email };
}

/** Links are built from the configured public app URL (never from request Host headers). */
export function appUrl(path) {
  const base = (process.env.TEKA_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  return `${base}${path}`;
}
