/**
 * TEKA UNIVERSE — Iranian payments (ZarinPal).
 *
 * Money rules (read before touching this file):
 *   1. The server is the only source of truth for amounts. The browser sends a
 *      package id; the Toman amount comes from CREDIT_PACKAGES below. A client
 *      that tampers with the amount gets a 422, never a discount.
 *   2. A payment is credited at most once. `payments.authority` is UNIQUE and
 *      the pending → paid flip is a conditional UPDATE inside the same
 *      transaction as the ledger grant (idempotency_key = `payment:<id>`).
 *      A replayed callback, a double-click or a retry can never double-credit.
 *   3. ZarinPal's own "already verified" answer (code 101) is treated as
 *      success: if our row is still pending we complete it, otherwise we
 *      simply report the existing outcome.
 *   4. Nothing sensitive is logged: no merchant id, no token, no raw body.
 *      Gateway answers are stored on the payment row for support, never
 *      returned to the browser.
 *
 * Amounts are Tomans end to end (ZarinPal v4 expects Tomans).
 */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { ah, newId, nowIso } from "./util.js";
import { db, grantCredits, withTransaction } from "./db.js";
import { CREDIT_PACKAGES, findCreditPackage, planPriceTomans } from "./pricing.js";

/* ── catalog (server-owned; the browser may only reference these ids) ────── */

export { CREDIT_PACKAGES, CREDIT_PACKAGE_IDS, findCreditPackage, planPriceTomans, PLAN_PRICES_TOMANS } from "./pricing.js";

/* ── gateway configuration ─────────────────────────────────────────────── */

const PROD_BASE = "https://payment.zarinpal.com/pg/v4/payment";
const SANDBOX_BASE = "https://sandbox.zarinpal.com/pg/v4/payment";
const GATEWAY_TIMEOUT_MS = 12_000;

export function zarinpalConfig() {
  const sandbox = String(process.env.ZARINPAL_SANDBOX ?? "false").toLowerCase() === "true";
  return {
    merchantId: process.env.ZARINPAL_MERCHANT_ID ?? "",
    callbackUrl: process.env.ZARINPAL_CALLBACK_URL ?? "",
    sandbox,
    base: process.env.ZARINPAL_API_BASE || (sandbox ? SANDBOX_BASE : PROD_BASE),
  };
}

export function paymentsConfigured() {
  const cfg = zarinpalConfig();
  return Boolean(cfg.merchantId && cfg.callbackUrl);
}

/** Public, safe description of the gateway state for the API surface. */
export function paymentGatewayShape() {
  const cfg = zarinpalConfig();
  return {
    gateway: "zarinpal",
    configured: Boolean(cfg.merchantId && cfg.callbackUrl),
    sandbox: cfg.sandbox,
    currency: "IRT",
    currency_label: "تومان",
  };
}

/* ── gateway transport ─────────────────────────────────────────────────── */

export class ZarinpalError extends Error {
  constructor(message, { code = "gateway_error", status = 502, gatewayCode = null } = {}) {
    super(message);
    this.name = "ZarinpalError";
    this.code = code;
    this.status = status;
    this.gatewayCode = gatewayCode;
  }
}

async function gatewayPost(path, body) {
  const cfg = zarinpalConfig();
  if (!cfg.merchantId) {
    throw new ZarinpalError("درگاه پرداخت پیکربندی نشده است.", { code: "gateway_not_configured", status: 503 });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GATEWAY_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`${cfg.base}/${path}.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ merchant_id: cfg.merchantId, ...body }),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    throw new ZarinpalError("درگاه پرداخت پاسخ نداد. لطفاً دوباره تلاش کنید.", { code: "gateway_unreachable" });
  } finally {
    clearTimeout(timer);
  }

  let json = null;
  try {
    json = await res.json();
  } catch {
    throw new ZarinpalError("پاسخ درگاه پرداخت معتبر نبود.", { code: "gateway_bad_response" });
  }
  if (!res.ok || !json?.data) {
    const errs = Array.isArray(json?.errors) ? json.errors : [];
    const gatewayCode = errs[0]?.code ?? null;
    throw new ZarinpalError("درگاه پرداخت این درخواست را نپذیرفت.", { code: "gateway_rejected", gatewayCode });
  }
  return json.data;
}

/** Step 1 — ask the gateway for a payable URL. */
export async function zarinpalRequest({ amountTomans, description, metadata = {} }) {
  const cfg = zarinpalConfig();
  const data = await gatewayPost("request", {
    amount: amountTomans,
    callback_url: cfg.callbackUrl,
    description: String(description).slice(0, 180),
    metadata,
  });
  if (!data.authority) {
    throw new ZarinpalError("درگاه پرداخت مرجع تراکنش را برنگرداند.", { code: "gateway_no_authority" });
  }
  const paymentUrl = data.payment_url
    || (cfg.sandbox ? `https://sandbox.zarinpal.com/pg/StartPay/${data.authority}` : `https://payment.zarinpal.com/pg/StartPay/${data.authority}`);
  return { authority: data.authority, paymentUrl, code: data.code ?? 100 };
}

/** Step 2 — confirm the money actually moved. */
export async function zarinpalVerify({ amountTomans, authority }) {
  const data = await gatewayPost("verify", { amount: amountTomans, authority });
  const code = Number(data.code);
  // 100 = verified, 101 = already verified (a replayed callback is still a success)
  if (code !== 100 && code !== 101) {
    throw new ZarinpalError("تراکنش توسط درگاه تأیید نشد.", { code: "gateway_not_verified", gatewayCode: code });
  }
  return { code, refId: data.ref_id ? String(data.ref_id) : null, cardPan: data.card_pan ?? null, raw: data };
}

/* ── persistence helpers ───────────────────────────────────────────────── */

function paymentShape(row) {
  if (!row) return null;
  let raw = null;
  try { raw = row.raw_response ? JSON.parse(row.raw_response) : null; } catch { raw = null; }
  return {
    id: row.id,
    amount_tomans: Number(row.amount_tomans),
    credits: Number(row.credits ?? 0),
    plan_code: row.plan_code ?? null,
    gateway: row.gateway,
    status: row.status,
    authority: row.authority ?? null,
    ref_id: row.ref_id ?? null,
    description: row.description ?? null,
    created_at: row.created_at,
    verified_at: row.verified_at ?? null,
    /* only non-sensitive gateway fields ever leave the server */
    gateway_code: raw?.code ?? null,
  };
}

function logPaymentEvent(level, event, paymentId, extra = {}) {
  const line = { ts: nowIso(), level, scope: "payments", event, payment_id: paymentId ?? null, ...extra };
  (level === "error" ? console.error : console.log)(JSON.stringify(line));
}

const FAILURE_URL = "/payment/failed";
const SUCCESS_URL = "/payment/success";

function redirect(res, path, params) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  const search = qs.toString();
  res.redirect(302, search ? `${path}?${search}` : path);
}

/* ── routes ────────────────────────────────────────────────────────────── */

export function paymentRoutes() {
  const r = Router();

  /* public catalog — the packages are product data, not secrets */
  r.get("/packages", rateLimit(), (_req, res) => {
    res.json({ data: CREDIT_PACKAGES, gateway: paymentGatewayShape() });
  });

  /* ZarinPal calls this endpoint with the browser — no session cookie is sent,
     so it must stay public and must never leak payment details in the URL. */
  r.get("/verify", rateLimit("paymentVerify"), ah(async (req, res) => {
    const authority = String(req.query.Authority ?? req.query.authority ?? "").slice(0, 200);
    const status = String(req.query.Status ?? req.query.status ?? "").toUpperCase();
    if (!authority) return redirect(res, FAILURE_URL, { reason: "missing_authority" });

    const payment = await db.get("SELECT * FROM payments WHERE authority = ?", [authority]);
    if (!payment) {
      logPaymentEvent("error", "verify_unknown_authority", null, { authority: authority.slice(0, 12) });
      return redirect(res, FAILURE_URL, { reason: "unknown_payment" });
    }

    /* the user closed the gateway or the bank declined — no money moved */
    if (status !== "OK") {
      await db.run(
        "UPDATE payments SET status = ?, verified_at = ? WHERE id = ? AND status = 'pending'",
        ["canceled", nowIso(), payment.id],
      );
      logPaymentEvent("info", "payment_canceled", payment.id, { status });
      return redirect(res, FAILURE_URL, { reason: "canceled", payment: payment.id });
    }

    /* ZarinPal verifies the amount against the original request, so the value
       we send must be the one we stored — never a client-supplied number. */
    let verified;
    try {
      verified = await zarinpalVerify({ amountTomans: Number(payment.amount_tomans), authority });
    } catch (err) {
      await db.run(
        "UPDATE payments SET status = 'failed', verified_at = ?, raw_response = ? WHERE id = ? AND status = 'pending'",
        [nowIso(), JSON.stringify({ error: err.code ?? "gateway_error", gateway_code: err.gatewayCode ?? null }), payment.id],
      );
      logPaymentEvent("error", "payment_verify_failed", payment.id, { code: err.code ?? null, gateway_code: err.gatewayCode ?? null });
      return redirect(res, FAILURE_URL, { reason: "failed", payment: payment.id });
    }

    /* ── the only place credits are granted for a payment ──
       Conditional flip + ledger grant share one transaction. If two callbacks
       race, exactly one sees changes === 1. */
    const outcome = await withTransaction(async () => {
      const flipped = await db.run(
        "UPDATE payments SET status = 'paid', verified_at = ?, ref_id = ?, raw_response = ? WHERE id = ? AND status = 'pending'",
        [nowIso(), verified.refId, JSON.stringify({ code: verified.code, ref_id: verified.refId, card_pan: verified.cardPan }), payment.id],
      );
      if (flipped.changes === 0) {
        const current = await db.get("SELECT status, credits FROM payments WHERE id = ?", [payment.id]);
        return { applied: false, alreadyPaid: current?.status === "paid", credits: Number(current?.credits ?? 0) };
      }
      if (Number(payment.credits) > 0) {
        await grantCredits(payment.user_id, Number(payment.credits), payment.plan_code ? "plan_purchase" : "credit_purchase", {
          payment_id: payment.id,
          gateway: payment.gateway,
          ref_id: verified.refId,
          amount_tomans: Number(payment.amount_tomans),
        }, { idempotencyKey: `payment:${payment.id}` });
      }
      return { applied: true, alreadyPaid: false, credits: Number(payment.credits) };
    });

    if (!outcome.alreadyPaid) {
      logPaymentEvent("info", "payment_paid", payment.id, {
        credits: outcome.credits, amount_tomans: Number(payment.amount_tomans), ref_id: verified.refId,
      });
    }
    return redirect(res, SUCCESS_URL, {
      payment: payment.id,
      credits: outcome.credits || undefined,
      ref: verified.refId ?? undefined,
    });
  }));

  /* everything below requires a session */
  r.use(authenticate);

  /* start a payment: the server decides the amount, the browser gets a URL */
  r.post("/create", rateLimit("payment"), ah(async (req, res) => {
    if (!paymentsConfigured()) {
      return res.status(503).json({
        message: "درگاه پرداخت هنوز پیکربندی نشده است. چند دقیقه دیگر دوباره تلاش کنید.",
        code: "gateway_not_configured",
      });
    }

    const body = req.body ?? {};
    const packageId = typeof body.packageId === "string" ? body.packageId : null;
    const planId = typeof body.planId === "string" ? body.planId : null;

    let credits = 0;
    let amountTomans = 0;
    let planCode = null;
    let description;

    if (packageId) {
      const pkg = findCreditPackage(packageId);
      if (!pkg) {
        return res.status(422).json({ message: "بسته اعتبار انتخاب‌شده معتبر نیست.", code: "invalid_package" });
      }
      credits = pkg.credits;
      amountTomans = pkg.amountTomans;
      description = `خرید ${pkg.credits.toLocaleString("fa-IR")} اعتبار`;
    } else if (planId) {
      const plan = await db.get("SELECT * FROM plans WHERE code = ?", [planId]);
      if (!plan) {
        return res.status(422).json({ message: "پلن انتخاب‌شده معتبر نیست.", code: "invalid_plan" });
      }
      amountTomans = planPriceTomans(plan.code);
      if (!amountTomans) {
        return res.status(422).json({ message: "این پلن رایگان است و نیازی به پرداخت ندارد.", code: "plan_free" });
      }
      planCode = plan.code;
      description = `خرید پلن ${plan.name}`;
    } else {
      return res.status(422).json({ message: "بسته اعتبار یا پلن را انتخاب کنید.", code: "missing_package" });
    }

    /* an explicit amount from the client is a hard error, not a hint */
    if (body.amount !== undefined || body.amountTomans !== undefined) {
      return res.status(422).json({ message: "مبلغ پرداخت را نمی‌توان از سمت مرورگر تعیین کرد.", code: "amount_not_allowed" });
    }

    const id = newId("pay");
    const now = nowIso();
    await db.run(
      `INSERT INTO payments (id, user_id, amount_tomans, credits, plan_code, gateway, status, description, created_at)
       VALUES (?, ?, ?, ?, ?, 'zarinpal', 'pending', ?, ?)`,
      [id, req.user.id, amountTomans, credits, planCode, description, now],
    );

    let authority;
    let paymentUrl;
    try {
      const answer = await zarinpalRequest({
        amountTomans,
        description,
        metadata: { email: req.user.email ?? undefined, mobile: undefined },
      });
      authority = answer.authority;
      paymentUrl = answer.paymentUrl;
    } catch (err) {
      await db.run("UPDATE payments SET status = 'failed', verified_at = ? WHERE id = ?", [nowIso(), id]);
      logPaymentEvent("error", "payment_request_failed", id, { code: err.code ?? null, gateway_code: err.gatewayCode ?? null });
      return res.status(err.status ?? 502).json({
        message: err.message ?? "درگاه پرداخت در دسترس نیست.",
        code: err.code ?? "gateway_error",
      });
    }

    await db.run("UPDATE payments SET authority = ? WHERE id = ?", [authority, id]);
    logPaymentEvent("info", "payment_created", id, { amount_tomans: amountTomans, credits, plan_code: planCode });
    return res.status(201).json({
      paymentId: id,
      amountTomans,
      credits,
      planCode,
      gateway: "zarinpal",
      paymentUrl,
    });
  }));

  /* status polling after the browser returns from the gateway */
  r.get("/:id", rateLimit(), ah(async (req, res) => {
    const row = await db.get("SELECT * FROM payments WHERE id = ? AND user_id = ?", [req.params.id, req.user.id]);
    if (!row) return res.status(404).json({ message: "پرداخت پیدا نشد.", code: "not_found" });
    res.json(paymentShape(row));
  }));

  /* the caller's payment history (newest first) */
  r.get("/", rateLimit(), ah(async (req, res) => {
    const rows = await db.all(
      "SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
      [req.user.id],
    );
    res.json({ data: rows.map(paymentShape) });
  }));

  return r;
}

export { paymentShape, SUCCESS_URL, FAILURE_URL };
