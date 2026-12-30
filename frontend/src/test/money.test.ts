/**
 * Persian money formatting tests — the one place every Toman figure is born.
 * The separator must be «٬» (U+066C) and the digits Eastern Arabic-Indic.
 */

import { describe, test, expect } from "vitest";
import { creditsLabel, paymentStatusFa, persianNumber, savingsPercent, tomanPerCredit, tomans } from "@/lib/money";

describe("persianNumber", () => {
  test("formats with the Persian thousands separator", () => {
    expect(persianNumber(50000)).toBe("۵۰٬۰۰۰");
    expect(persianNumber(150000)).toBe("۱۵۰٬۰۰۰");
    expect(persianNumber(400000)).toBe("۴۰۰٬۰۰۰");
  });

  test("small numbers stay ungrouped", () => {
    expect(persianNumber(0)).toBe("۰");
    expect(persianNumber(7)).toBe("۷");
    expect(persianNumber(999)).toBe("۹۹۹");
  });

  test("negative and invalid input", () => {
    expect(persianNumber(-2000)).toBe("−۲٬۰۰۰");
    expect(persianNumber(Number.NaN)).toBe("۰");
    expect(persianNumber(null)).toBe("۰");
    expect(persianNumber("150000")).toBe("۱۵۰٬۰۰۰");
  });
});

describe("tomans", () => {
  test("appends the Toman unit", () => {
    expect(tomans(400000)).toBe("۴۰۰٬۰۰۰ تومان");
    expect(creditsLabel(2000)).toBe("۲٬۰۰۰ اعتبار");
  });

  test("computes a per-credit hint", () => {
    expect(tomanPerCredit(50000, 500)).toBe("۱۰۰");
    expect(tomanPerCredit(0, 0)).toBe("—");
  });

  test("savings vs the smallest package", () => {
    expect(savingsPercent(100, 75)).toBe("٪۲۵");
    expect(savingsPercent(100, 100)).toBeNull();
    expect(savingsPercent(0, 50)).toBeNull();
  });
});

describe("paymentStatusFa", () => {
  test("maps every gateway status to warm Persian copy", () => {
    expect(paymentStatusFa("paid")).toBe("پرداخت‌شده");
    expect(paymentStatusFa("pending")).toBe("در انتظار پرداخت");
    expect(paymentStatusFa("canceled")).toBe("لغوشده");
    expect(paymentStatusFa("failed")).toBe("ناموفق");
    expect(paymentStatusFa("weird")).toBe("weird");
  });
});
