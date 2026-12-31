/**
 * Code view reseed rules. The editor must never replace text the user has
 * typed but not yet applied; it must always adopt a fresh canvas render when
 * the editor is clean.
 */

import { describe, test, expect } from "vitest";
import { nextCodeState } from "@/features/studio/CodeView";

describe("nextCodeState", () => {
  test("a clean editor adopts the new render", () => {
    expect(nextCodeState({ code: "<p>a</p>", seeded: "<p>a</p>" }, "<p>b</p>")).toEqual({ code: "<p>b</p>", seeded: "<p>b</p>", stale: false });
  });

  test("unsynced edits survive a canvas change and are flagged stale", () => {
    const next = nextCodeState({ code: "<p>mine</p>", seeded: "<p>a</p>" }, "<p>b</p>");
    expect(next).toEqual({ code: "<p>mine</p>", seeded: "<p>a</p>", stale: true });
  });

  test("a canvas change that produces the same render leaves the editor alone", () => {
    const next = nextCodeState({ code: "<p>mine</p>", seeded: "<p>a</p>" }, "<p>a</p>");
    expect(next).toEqual({ code: "<p>mine</p>", seeded: "<p>a</p>", stale: false });
  });

  test("the dirty flag is `code !== seeded` — reverting the text counts as clean", () => {
    const next = nextCodeState({ code: "<p>a</p>", seeded: "<p>a</p>" }, "<p>a</p>");
    expect(next.code).toBe(next.seeded);
    expect(next.stale).toBe(false);
  });
});
