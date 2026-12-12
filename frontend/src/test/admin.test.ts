import { describe, expect, it } from "vitest";
import { barHeights, compact, eventTone, kindTone, metricLabel, truncate } from "@/features/admin/adminUtils";

describe("admin panel helpers", () => {
  it("normalizes a metric series into 0-100 bar heights", () => {
    expect(barHeights([10, 20, 40])).toEqual([25, 50, 100]);
  });
  it("floors non-zero values at 3% so single events stay visible", () => {
    expect(barHeights([1, 1000])).toEqual([3, 100]);
  });
  it("keeps an all-zero series flat (no invented data)", () => {
    expect(barHeights([0, 0, 0])).toEqual([0, 0, 0]);
  });
  it("handles empty and negative input defensively", () => {
    expect(barHeights([])).toEqual([]);
    expect(barHeights([-5, 10])).toEqual([0, 100]);
  });

  it("compacts counters for stat tiles", () => {
    expect(compact(0)).toBe("0");
    expect(compact(999)).toBe("999");
    expect(compact(1234)).toBe("1.2k");
    expect(compact(12500)).toBe("12.5k");
    expect(compact(1_200_000)).toBe("1.2m");
    expect(compact(2_000_000)).toBe("2m");
  });

  it("maps every login event to a badge tone and defaults unknowns to neutral", () => {
    expect(eventTone("register")).toBe("cyber");
    expect(eventTone("login")).toBe("success");
    expect(eventTone("login_failed")).toBe("danger");
    expect(eventTone("logout")).toBe("neutral");
    expect(eventTone("mystery")).toBe("neutral");
  });

  it("maps ledger kinds to badge tones", () => {
    expect(kindTone("grant")).toBe("success");
    expect(kindTone("spend")).toBe("danger");
    expect(kindTone("refund")).toBe("violet");
    expect(kindTone("unknown")).toBe("violet");
  });

  it("truncates long user agents without exceeding the cap", () => {
    const long = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
    expect(truncate(long, 20).length).toBe(20);
    expect(truncate(long, 20).endsWith("…")).toBe(true);
    expect(truncate("short", 20)).toBe("short");
  });

  it("labels every chart metric", () => {
    for (const m of ["signups", "logins", "failed_logins", "generations", "credits_granted"]) {
      expect(metricLabel(m)).not.toBe(m);
    }
    expect(metricLabel("nonexistent")).toBe("nonexistent");
  });
});
