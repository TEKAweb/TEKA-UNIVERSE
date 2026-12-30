/**
 * TEKA UNIVERSE — Persian money & number formatting.
 *
 * Iranian commerce is written in Tomans with the Persian thousands separator
 * «٬» and Eastern Arabic-Indic digits. Every Toman figure in the product goes
 * through here so pricing can never drift between the pricing table, the
 * checkout and the ledger.
 */

const FA_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

/** "40000" → "۴۰٬۰۰۰" (Persian digits + the Persian thousands separator). */
export function persianNumber(value: number | string | null | undefined): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return "۰";
  const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.abs(n));
  return (n < 0 ? "−" : "") + grouped.replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]!).replace(/,/g, "٬");
}

/** "۴۰۰٬۰۰۰ تومان" — the one way the product writes a price. */
export function tomans(amount: number | string | null | undefined): string {
  return `${persianNumber(amount)} تومان`;
}

/** Price per credit in Tomans, used for the "best value" hint on packages. */
export function tomanPerCredit(amountTomans: number, credits: number): string {
  if (!credits) return "—";
  return persianNumber(Math.round(amountTomans / credits));
}

/** Relative savings vs. the smallest package, as a Persian percentage. */
export function savingsPercent(base: number, current: number): string | null {
  if (!base || base <= 0 || current >= base) return null;
  return `٪${persianNumber(Math.round((1 - current / base) * 100))}`;
}

/** Credits with a Persian thousands separator: "۲٬۰۰۰ اعتبار". */
export function creditsLabel(credits: number): string {
  return `${persianNumber(credits)} اعتبار`;
}

/** Payment status → warm Persian copy for the UI. */
export function paymentStatusFa(status: string): string {
  switch (status) {
    case "paid": return "پرداخت‌شده";
    case "pending": return "در انتظار پرداخت";
    case "canceled": return "لغوشده";
    case "failed": return "ناموفق";
    default: return status;
  }
}
