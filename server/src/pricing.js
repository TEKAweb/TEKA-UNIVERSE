/**
 * TEKA UNIVERSE — Iranian pricing catalog.
 *
 * Single source of truth for every Toman figure the product shows or charges.
 * Both the plans API (db.js) and the ZarinPal checkout (payments.js) read it,
 * so a price can never disagree between the pricing table and the gateway.
 *
 * Amounts are Tomans. The browser references ids only — never amounts.
 */

/** Credit top-up packages. `popular` drives the highlighted card. */
export const CREDIT_PACKAGES = Object.freeze([
  Object.freeze({ id: "pk_starter", credits: 500, amountTomans: 50_000, popular: false, badge: null }),
  Object.freeze({ id: "pk_plus", credits: 2_000, amountTomans: 150_000, popular: true, badge: "بیشترین تقاضا" }),
  Object.freeze({ id: "pk_pro", credits: 6_000, amountTomans: 400_000, popular: false, badge: null }),
]);

export const CREDIT_PACKAGE_IDS = new Set(CREDIT_PACKAGES.map((p) => p.id));

export function findCreditPackage(id) {
  return CREDIT_PACKAGES.find((p) => p.id === id) ?? null;
}

/**
 * Monthly plan prices in Tomans. Commercial defaults — override per plan with
 * TEKA_PLAN_PRICE_<CODE>_TOMANS. Free is always 0.
 */
export const PLAN_PRICES_TOMANS = Object.freeze({
  free: 0,
  pro: Number(process.env.TEKA_PLAN_PRICE_PRO_TOMANS) || 490_000,
  business: Number(process.env.TEKA_PLAN_PRICE_BUSINESS_TOMANS) || 1_900_000,
});

export function planPriceTomans(code) {
  return PLAN_PRICES_TOMANS[code] ?? 0;
}

/** Persian thousands separator (٬) — "۴۰۰٬۰۰۰". */
export function tomansLabel(amount, { withUnit = true } = {}) {
  const n = Number(amount) || 0;
  const digits = n.toLocaleString("fa-IR");
  return withUnit ? `${digits} تومان` : digits;
}
