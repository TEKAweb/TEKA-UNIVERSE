/**
 * TEKA UNIVERSE — contact channels for generated sites (Telegram).
 *
 * Why this exists: a Telegram bot token must never be embedded in a manifest.
 * Manifests are client-visible (they are the site), so a token there would be
 * public within seconds. Instead the site stores a channel *id*, the token is
 * AES-256-GCM encrypted at rest (TEKA_TOKEN_KEY), and the browser posts the
 * message to this endpoint. The server signs the Bot API call.
 *
 * WhatsApp needs no server at all: the generated page opens a wa.me deep link
 * with the message prefilled, which is the native Iranian flow.
 */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { ah, newId, nowIso } from "./util.js";
import { db } from "./db.js";
import { encryptToken, decryptToken, tokenEncryptionEnabled } from "./secretbox.js";

const KINDS = new Set(["telegram"]);
const MAX_MESSAGE = 2000;
const MAX_NAME = 120;
const MAX_PHONE = 32;
const BOT_API_TIMEOUT_MS = 8000;

function channelShape(row) {
  if (!row) return null;
  return {
    id: row.id,
    kind: row.kind,
    label: row.label ?? null,
    chat_id: row.chat_id ?? null,
    project_id: row.project_id ?? null,
    created_at: row.created_at,
    /* never serialized: the bot token */
    configured: Boolean(row.secret),
  };
}

function validateChatId(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (!/^-?[0-9]{4,20}$/.test(raw) && !/^@[A-Za-z0-9_]{4,32}$/.test(raw)) {
    throw Object.assign(new Error("شناسه چت تلگرام معتبر نیست."), { status: 422, code: "invalid_chat_id" });
  }
  return raw;
}

function validateToken(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  // Bot API tokens look like "123456789:AAH…" — reject anything else early.
  if (!/^[0-9]{6,12}:[A-Za-z0-9_-]{30,60}$/.test(raw)) {
    throw Object.assign(new Error("توکن ربات تلگرام معتبر نیست."), { status: 422, code: "invalid_bot_token" });
  }
  return raw;
}

async function sendTelegram({ token, chatId, text }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BOT_API_TIMEOUT_MS);
  try {
    const base = process.env.TEKA_TELEGRAM_API_BASE || "https://api.telegram.org";
    const res = await fetch(`${base}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: controller.signal,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      const description = String(json?.description ?? "telegram_rejected").slice(0, 200);
      throw Object.assign(new Error("تلگرام این پیام را نپذیرفت."), { code: "telegram_rejected", detail: description });
    }
    return { ok: true };
  } catch (err) {
    if (err?.code === "telegram_rejected") throw err;
    throw Object.assign(new Error("ارتباط با تلگرام برقرار نشد."), { code: "telegram_unreachable" });
  } finally {
    clearTimeout(timer);
  }
}

export function contactRoutes() {
  const r = Router();

  /* ── public: the generated site posts here ─────────────────────────── */
  r.post("/:id/submit", rateLimit("contact"), ah(async (req, res) => {
    const id = String(req.params.id ?? "").slice(0, 64);
    const channel = await db.get("SELECT * FROM contact_channels WHERE id = ?", [id]);
    if (!channel || channel.kind !== "telegram") {
      return res.status(404).json({ message: "کانال تماس پیدا نشد.", code: "not_found" });
    }
    if (!tokenEncryptionEnabled()) {
      console.error(JSON.stringify({ ts: nowIso(), level: "error", scope: "contact", event: "token_key_missing" }));
      return res.status(503).json({ message: "ارسال پیام موقتاً ممکن نیست.", code: "token_key_missing" });
    }

    const body = req.body ?? {};
    const name = String(body.name ?? "").trim().slice(0, MAX_NAME);
    const phone = String(body.phone ?? "").trim().slice(0, MAX_PHONE);
    const message = String(body.message ?? "").trim().slice(0, MAX_MESSAGE);
    if (!name || !message) {
      return res.status(422).json({ message: "نام و پیام الزامی است.", code: "validation_failed" });
    }

    const decrypted = decryptToken(channel.secret);
    const token = decrypted.plaintext;
    if (!token) {
      console.error(JSON.stringify({
        ts: nowIso(), level: "error", scope: "contact", event: "token_decrypt_failed",
        channel_id: id, reason: decrypted.error ?? "empty",
      }));
      return res.status(503).json({ message: "ارسال پیام موقتاً ممکن نیست.", code: "channel_unavailable" });
    }

    const text = [
      "پیام جدید از سایت",
      "",
      `نام: ${name}`,
      phone ? `شماره تماس: ${phone}` : null,
      "",
      message,
    ].filter((l) => l !== null).join("\n");

    try {
      await sendTelegram({ token, chatId: channel.chat_id, text });
    } catch (err) {
      console.error(JSON.stringify({
        ts: nowIso(), level: "error", scope: "contact", event: "send_failed",
        channel_id: id, code: err?.code ?? null, detail: err?.detail ?? null,
      }));
      return res.status(502).json({ message: "ارسال پیام انجام نشد. لطفاً مستقیم تماس بگیرید.", code: err?.code ?? "send_failed" });
    }

    console.log(JSON.stringify({ ts: nowIso(), level: "info", scope: "contact", event: "message_sent", channel_id: id }));
    return res.json({ ok: true });
  }));

  /* ── authenticated: the site owner manages channels ────────────────── */
  r.use(authenticate);

  r.get("/", rateLimit(), ah(async (req, res) => {
    const rows = await db.all(
      "SELECT * FROM contact_channels WHERE user_id = ? ORDER BY created_at DESC LIMIT 100",
      [req.user.id],
    );
    res.json({ data: rows.map(channelShape) });
  }));

  r.post("/", rateLimit("payment"), ah(async (req, res) => {
    if (!tokenEncryptionEnabled()) {
      return res.status(503).json({
        message: "ذخیره‌سازی امن توکن روی این سرور فعال نیست. با پشتیبانی تماس بگیرید.",
        code: "token_key_missing",
      });
    }
    const body = req.body ?? {};
    const kind = String(body.kind ?? "telegram");
    if (!KINDS.has(kind)) {
      return res.status(422).json({ message: "نوع کانال معتبر نیست.", code: "invalid_kind" });
    }

    let chatId;
    let secret;
    try {
      chatId = validateChatId(body.chatId);
      secret = validateToken(body.botToken);
    } catch (err) {
      return res.status(err.status ?? 422).json({ message: err.message, code: err.code ?? "validation_failed" });
    }
    if (!secret) {
      return res.status(422).json({ message: "توکن ربات تلگرام الزامی است.", code: "missing_bot_token" });
    }
    if (!chatId) {
      return res.status(422).json({ message: "شناسه چت تلگرام الزامی است.", code: "missing_chat_id" });
    }

    const projectId = typeof body.projectId === "string" && body.projectId ? body.projectId.slice(0, 64) : null;
    if (projectId) {
      const owned = await db.get("SELECT id FROM projects WHERE id = ? AND user_id = ?", [projectId, req.user.id]);
      if (!owned) return res.status(404).json({ message: "پروژه پیدا نشد.", code: "not_found" });
    }

    const id = newId("ch");
    const now = nowIso();
    const encrypted = encryptToken(secret);
    await db.run(
      `INSERT INTO contact_channels (id, user_id, project_id, kind, label, chat_id, secret, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, req.user.id, projectId, kind, String(body.label ?? "").slice(0, 80) || null, chatId, encrypted, now, now],
    );
    const row = await db.get("SELECT * FROM contact_channels WHERE id = ?", [id]);
    console.log(JSON.stringify({ ts: now, level: "info", scope: "contact", event: "channel_created", channel_id: id, user_id: req.user.id }));
    res.status(201).json(channelShape(row));
  }));

  r.delete("/:id", rateLimit(), ah(async (req, res) => {
    const row = await db.get("SELECT id FROM contact_channels WHERE id = ? AND user_id = ?", [req.params.id, req.user.id]);
    if (!row) return res.status(404).json({ message: "کانال پیدا نشد.", code: "not_found" });
    await db.run("DELETE FROM contact_channels WHERE id = ?", [row.id]);
    res.json({ ok: true });
  }));

  return r;
}
