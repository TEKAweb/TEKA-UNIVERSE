/** extractJson robustness — real model-reply shapes (fences, prose, think blocks). */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

const { extractJson } = await import("../src/util.js");

describe("extractJson", () => {
  test("plain JSON", () => {
    assert.deepEqual(extractJson('{"a":1}'), { a: 1 });
  });

  test("fenced JSON", () => {
    assert.deepEqual(extractJson('```json\n{"a":[1,2]}\n```'), { a: [1, 2] });
  });

  test("prose wrapper", () => {
    assert.deepEqual(extractJson('Here is the plan: {"pages":[{"name":"Home"}]} — hope it helps!'), { pages: [{ name: "Home" }] });
  });

  test("<think> blocks are ignored even when they contain braces", () => {
    const reply = '<think>plan: {step "one" {nested</think>{"ok":true}';
    assert.deepEqual(extractJson(reply), { ok: true });
  });

  test("braces inside strings do not break the scan", () => {
    assert.deepEqual(extractJson('{"copy":"use {curly} braces"}'), { copy: "use {curly} braces" });
  });

  test("no JSON at all → honest error", () => {
    assert.throws(() => extractJson("sorry, I cannot help with that"), /no JSON/);
  });

  test("unparsable balanced fragment → honest error", () => {
    assert.throws(() => extractJson('{"a": } trailing'), /unparsable|no JSON/);
  });
});
