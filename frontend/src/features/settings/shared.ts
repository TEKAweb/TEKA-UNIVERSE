import type { CreditTransaction } from "@/lib/types";

/** Humanized labels for known credit transaction reasons (backend vocabulary). */
export const REASON_LABELS: Record<string, string> = {
  monthly_allowance: "Monthly allowance",
  signup_bonus: "Signup bonus",
  generation_charge: "Generation charge",
  generation_refund: "Generation refund",
  refund: "Refund",
  admin_grant: "Admin grant",
  plan_purchase: "Plan purchase",
  credit_purchase: "Credit purchase",
  plan_change: "Plan change",
};

export function prettyReason(key: string): string {
  return REASON_LABELS[key] ?? key.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

export function transactionRows(transactions: CreditTransaction[]): CreditTransaction[] {
  return transactions.slice(0, 20);
}

export function formatResetDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
