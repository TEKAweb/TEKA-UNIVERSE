/**
 * Document engine — tree model, normalization (legacy migration), renderer
 * nesting, components and design tokens.
 */

import { describe, test, expect } from "vitest";
import {
  BLOCK_LIBRARY, BREAKPOINTS, createBlock, createEmptyManifest, createPage, findBlock, flattenPage,
  normalizeManifest, validateManifest, resolveToken, tokensFor, type Block, type Manifest,
} from "@/lib/manifest";
import { manifestToHtml } from "@/lib/manifestToHtml";

function pageWith(...blocks: Block[]): Manifest {
  const m = createEmptyManifest();
  m.pages = [{ ...createPage("Home", "/"), blocks }];
  return normalizeManifest(m);
}

describe("document tree", () => {
  test("every library type renders and validates", () => {
    const m = pageWith(...BLOCK_LIBRARY.map((b) => createBlock(b.type)));
    expect(validateManifest(m)).toEqual([]);
    const html = manifestToHtml(m, m.pages[0]!.id, { mode: "static" });
    for (const b of m.pages[0]!.blocks) expect(html).toContain(`data-teka-id="${b.id}"`);
  });

  test("findBlock locates nested nodes with parent, siblings and ancestors", () => {
    const leaf = createBlock("text");
    const mid = { ...createBlock("container"), children: [leaf] };
    const root = { ...createBlock("container"), children: [mid] };
    const m = pageWith(root);
    const hit = findBlock(m, leaf.id)!;
    expect(hit.parent?.id).toBe(mid.id);
    expect(hit.ancestors.map((a) => a.id)).toEqual([root.id, mid.id]);
    expect(hit.siblings).toBe(mid.children);
    expect(hit.index).toBe(0);
    expect(flattenPage(m.pages[0]!).map((b) => b.id)).toEqual([root.id, mid.id, leaf.id]);
  });

  test("the renderer nests children inside their parent wrapper", () => {
    const child = createBlock("heading");
    const parent = { ...createBlock("container"), children: [child] };
    const m = pageWith(parent);
    const html = manifestToHtml(m, m.pages[0]!.id, { mode: "static" });
    const p = html.indexOf(`data-teka-id="${parent.id}"`);
    const c = html.indexOf(`data-teka-id="${child.id}"`);
    const closeParent = html.indexOf("data-teka-id", c + 10);
    expect(p).toBeGreaterThan(-1);
    expect(c).toBeGreaterThan(p);
    expect(html.slice(c)).toContain("</div></div>"); // child closes before its parent
    expect(closeParent).toBe(-1);
  });

  test("a hidden parent hides its whole subtree in static mode", () => {
    const child = createBlock("text");
    const parent = { ...createBlock("container"), hidden: true, children: [child] };
    const m = pageWith(parent);
    const html = manifestToHtml(m, m.pages[0]!.id, { mode: "static" });
    expect(html).not.toContain(`data-teka-id="${child.id}"`);
    const canvas = manifestToHtml(m, m.pages[0]!.id, { mode: "interactive" });
    expect(canvas).toContain("tk-block-hidden");
  });
});

describe("legacy migration (normalizeManifest)", () => {
  test("a flat v1 document is already a valid tree and is kept verbatim", () => {
    const flat = { version: 1, theme: { direction: "futuristic", palette: { bg: "#000", surface: "#111", text: "#fff", muted: "#888", accent: "#8657FF", accent2: "#4B9DFF", mode: "dark" }, fonts: { display: "A", body: "B" }, radius: 16, mode: "dark" }, pages: [{ id: "pg", name: "Home", path: "/", blocks: [{ id: "bl_keep", type: "hero", props: { headline: "Keep me" }, styles: { paddingY: 80, background: "#123456" }, responsive: { mobile: { paddingY: 24 } }, hiddenOn: ["mobile"] }] }], assets: [] };
    const before = JSON.parse(JSON.stringify(flat));
    const out = normalizeManifest(flat as unknown as Manifest);
    expect(out.pages[0]!.blocks[0]!.id).toBe("bl_keep");
    expect(out.pages[0]!.blocks[0]!.props).toEqual(before.pages[0].blocks[0].props);
    expect(out.pages[0]!.blocks[0]!.styles).toEqual(before.pages[0].blocks[0].styles);
    expect(out.pages[0]!.blocks[0]!.responsive).toEqual({ mobile: { paddingY: 24 } });
    expect(out.pages[0]!.blocks[0]!.hiddenOn).toEqual(["mobile"]);
    expect(out.pages[0]!.path).toBe("/");
    expect(out.components).toEqual([]);
    expect(out.theme.tokens?.color?.primary).toBe("#8657FF");
    expect(validateManifest(out)).toEqual([]);
    // idempotent
    expect(JSON.stringify(normalizeManifest(out))).toBe(JSON.stringify(out));
  });

  test("duplicate ids get re-issued (nodes are kept) and missing shapes are repaired", () => {
    const dup = { id: "same", type: "text", props: {}, styles: {} };
    const m = normalizeManifest<Manifest>({ version: 1, pages: [{ id: "pg", name: "Home", path: "/", blocks: [dup, { ...dup }, { id: "c", type: "container", props: {}, styles: {}, children: "nope" }, { type: "text" }] }] } as unknown as Manifest);
    const ids = m.pages[0]!.blocks.map((b) => b.id);
    expect(new Set(ids).size).toBe(4);
    expect(m.pages[0]!.blocks[2]!.children).toBeUndefined();
    expect(m.theme).toBeDefined();
    expect(validateManifest(m)).toEqual([]);
  });

  test("validation reports duplicate nested ids, unknown types, depth and dangling references", () => {
    const deep = (n: number): Block => ({ ...createBlock("container"), ...(n > 0 ? { children: [deep(n - 1)] } : {}) });
    const m = pageWith(deep(40));
    m.pages[0]!.blocks.push({ id: "x", type: "nope", props: {}, styles: {} } as unknown as Block);
    m.pages[0]!.blocks.push({ id: "x", type: "text", props: {}, styles: {}, ref: "missing" } as Block);
    m.pages[0]!.blocks.push({ id: "tok", type: "text", props: {}, styles: { background: "$color.nope" } } as Block);
    const errs = validateManifest(m).join("\n");
    expect(errs).toMatch(/nesting deeper than 32/);
    expect(errs).toMatch(/unknown block type: nope/);
    expect(errs).toMatch(/duplicate block id: x/);
    expect(errs).toMatch(/unknown token: \$color\.nope/);
  });
});

