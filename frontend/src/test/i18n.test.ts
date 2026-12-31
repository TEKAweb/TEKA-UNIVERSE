/**
 * Central i18n — Persian-first guarantees:
 *   · the product default is Persian and the document is RTL from the first frame
 *   · every key exists in both dictionaries (no missing translations at runtime)
 *   · interpolation works with Persian digits
 *   · server error codes become localized messages — never raw English in a
 *     Persian screen, and never a leak of internal error text
 */
import { describe, expect, it, beforeEach } from "vitest";
import { fa } from "@/i18n/fa";
import { en } from "@/i18n/en";
import {
  DEFAULT_LOCALE, translate, localizedError, setLocale, getLocale, categoryLabel, statusLabel,
  formatNumber, useLocaleStore,
} from "@/i18n";

describe("i18n dictionaries", () => {
  it("Persian is the product default", () => {
    expect(DEFAULT_LOCALE).toBe("fa");
  });

  it("every Persian key has an English counterpart and vice versa", () => {
    const faKeys = Object.keys(fa).sort();
    const enKeys = Object.keys(en).sort();
    expect(enKeys).toEqual(faKeys);
    for (const key of faKeys) {
      expect(fa[key as keyof typeof fa].trim().length, key).toBeGreaterThan(0);
      expect(en[key as keyof typeof fa].trim().length, key).toBeGreaterThan(0);
    }
  });

  it("interpolates placeholders", () => {
    expect(translate("fa", "dashboard.projectCountOne", { count: "۳" })).toBe("۳ پروژه");
    expect(translate("en", "dashboard.projectCountMany", { count: "12" })).toBe("12 projects");
  });

  it("formats numbers with Persian digits in Persian and Latin digits in English", () => {
    expect(formatNumber(1234, "fa")).toBe("۱٬۲۳۴");
    expect(formatNumber(1234, "en")).toBe("1,234");
  });

  it("localizes category and status enums; unknown values pass through", () => {
    expect(categoryLabel("shop", "fa")).toBe("فروشگاه");
    expect(statusLabel("draft", "en")).toBe("Draft");
    expect(categoryLabel("custom-thing", "fa")).toBe("custom-thing");
  });
});

describe("locale store", () => {
  beforeEach(() => {
    localStorage.removeItem("teka.lang");
    useLocaleStore.setState({ locale: DEFAULT_LOCALE });
  });

  it("defaults to Persian and switching to English flips the document to LTR", () => {
    expect(getLocale()).toBe("fa");
    expect(document.documentElement.dir).toBe("rtl");
    expect(document.documentElement.lang).toBe("fa");
    setLocale("en");
    expect(document.documentElement.dir).toBe("ltr");
    expect(localStorage.getItem("teka.lang")).toBe("en");
    setLocale("fa");
  });
});

describe("localizedError", () => {
  it("maps server codes to Persian messages", () => {
    const err = { status: 503, code: "database_unavailable", message: "The database is temporarily unreachable — nothing was changed. Please retry in a few seconds." };
    expect(localizedError(err, "fa")).toBe(fa["errors.database_unavailable"]);
    expect(localizedError({ status: 422, code: "invalid_credentials", message: "These credentials do not match our records." }, "fa"))
      .toBe(fa["errors.invalid_credentials"]);
  });

  it("translates known validation phrases and keeps unknown text verbatim", () => {
    expect(localizedError({ status: 422, code: "validation_failed", errors: { email: ["must be a valid email address"] } }, "fa"))
      .toBe(fa["errors.field.email"]);
    expect(localizedError({ status: 422, errors: { slug: ["slug may only contain a-z"] } }, "fa")).toBe("slug may only contain a-z");
  });

  it("falls back to localized messages by status when no code is present", () => {
    expect(localizedError({ status: 0, message: "boom" }, "fa")).toBe(fa["errors.network_unreachable"]);
    expect(localizedError({ status: 500, message: "TypeError: x is not a function" }, "fa")).toBe(fa["errors.server_error"]);
  });
});
