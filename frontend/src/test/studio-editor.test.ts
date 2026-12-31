/**
 * Studio editor engine — every capability here drives the real document:
 * responsive overrides never touch desktop styles, locks block destructive
 * operations, hide/lock/name live in the manifest, multi-select copy/paste
 * works, drags produce ONE history entry, and the renderer turns all of it
 * into the published markup.
 */
import { describe, test, expect, beforeEach } from "vitest";
import { useEditor } from "@/stores/editor";
import { manifestToHtml } from "@/lib/manifestToHtml";
import { createBlock, createEmptyManifest, type Block, type Manifest } from "@/lib/manifest";

function twoBlocks(): Manifest {
  const m = createEmptyManifest();
  m.pages = [{ id: "pg", name: "Home", path: "/", blocks: [createBlock("hero"), createBlock("features")] }];
  return m;
}

function block(id: string): Block {
  return useEditor.getState().manifest!.pages[0]!.blocks.find((b) => b.id === id)!;
}

beforeEach(() => {
  window.localStorage.clear();
  useEditor.getState().open("pr_1", "Demo", twoBlocks());
});

describe("responsive overrides", () => {
  test("a mobile edit writes only the mobile override — desktop styles are untouched", () => {
    const id = block(useEditor.getState().manifest!.pages[0]!.blocks[0]!.id).id;
    const desktopBefore = JSON.stringify(block(id).styles);
    useEditor.getState().updateStyles(id, { paddingY: 24, maxWidth: 480 }, "mobile");
    expect(JSON.stringify(block(id).styles)).toBe(desktopBefore);
    expect(block(id).responsive?.mobile).toMatchObject({ paddingY: 24, maxWidth: 480 });
    expect(block(id).responsive?.tablet).toBeUndefined();
  });

  test("clearing a breakpoint removes its overrides and visibility rules", () => {
    const id = useEditor.getState().manifest!.pages[0]!.blocks[0]!.id;
    useEditor.getState().updateStyles(id, { paddingY: 24 }, "tablet");
    useEditor.getState().setHiddenOn(id, "tablet", true);
    useEditor.getState().clearBreakpoint(id, "tablet");
    expect(block(id).responsive?.tablet).toBeUndefined();
    expect(block(id).hiddenOn ?? []).not.toContain("tablet");
  });

  test("the renderer emits breakpoint media queries that only override variables", () => {
    const id = useEditor.getState().manifest!.pages[0]!.blocks[0]!.id;
    useEditor.getState().updateStyles(id, { paddingY: 96 });
    useEditor.getState().updateStyles(id, { paddingY: 24 }, "mobile");
    useEditor.getState().setHiddenOn(id, "tablet", true);
    const html = manifestToHtml(useEditor.getState().manifest!, "pg", { mode: "static" });
    expect(html).toMatch(/style="[^"]*--py:96px/);
    expect(html).toMatch(/@media\(max-width:767px\)\{\[data-teka-id="[^"]+"\]\{--py:24px\}\}/);
    expect(html).toMatch(/@media\(max-width:1023px\)\{\[data-teka-id="[^"]+"\]\{display:none\}\}/);
  });
});

describe("layers: lock, hide and name are document state", () => {
  test("locked blocks refuse delete, duplicate and reorder", () => {
    const [a] = useEditor.getState().manifest!.pages[0]!.blocks;
    useEditor.getState().setBlockMeta(a!.id, { locked: true });
    useEditor.getState().select(a!.id);
    useEditor.getState().removeSelected();
    useEditor.getState().duplicateSelected();
    useEditor.getState().reorderBlock(a!.id, 1);
    expect(useEditor.getState().manifest!.pages[0]!.blocks.length).toBe(2);
    expect(useEditor.getState().manifest!.pages[0]!.blocks[0]!.id).toBe(a!.id);
  });

  test("hidden blocks are omitted from the published site and marked locked on the canvas", () => {
    const [a] = useEditor.getState().manifest!.pages[0]!.blocks;
    useEditor.getState().setBlockMeta(a!.id, { hidden: true, name: "Hero اصلی" });
    const published = manifestToHtml(useEditor.getState().manifest!, "pg", { mode: "static" });
    expect(published.includes(a!.id)).toBe(false);
    const canvas = manifestToHtml(useEditor.getState().manifest!, "pg", { mode: "interactive" });
    expect(canvas).toContain("tk-block-hidden");
    useEditor.getState().setBlockMeta(a!.id, { locked: true });
    expect(manifestToHtml(useEditor.getState().manifest!, "pg", { mode: "interactive" })).toContain('data-teka-locked="1"');
  });

  test("meta changes are undoable", () => {
    const [a] = useEditor.getState().manifest!.pages[0]!.blocks;
    useEditor.getState().setBlockMeta(a!.id, { hidden: true });
    useEditor.getState().undo();
    expect(block(a!.id).hidden).toBeUndefined();
  });
});

describe("multi-select, copy and paste", () => {
  test("shift-select builds a multi-selection and duplicate clones every unlocked block", () => {
    const [a, b] = useEditor.getState().manifest!.pages[0]!.blocks;
    useEditor.getState().select(a!.id);
    useEditor.getState().select(b!.id, { additive: true });
    expect(useEditor.getState().selectedIds).toEqual([a!.id, b!.id]);
    useEditor.getState().duplicateSelected();
    expect(useEditor.getState().manifest!.pages[0]!.blocks.length).toBe(4);
    expect(useEditor.getState().selectedIds.length).toBe(2);
  });

  test("copy → paste inserts fresh ids after the selection", () => {
    const [a] = useEditor.getState().manifest!.pages[0]!.blocks;
    useEditor.getState().select(a!.id);
    expect(useEditor.getState().copySelected()?.length).toBe(1);
    useEditor.getState().paste();
    const blocks = useEditor.getState().manifest!.pages[0]!.blocks;
    expect(blocks.length).toBe(3);
    expect(blocks[1]!.id).not.toBe(a!.id);
    expect(blocks[1]!.type).toBe(a!.type);
  });

  test("deleting a multi-selection removes exactly those blocks", () => {
    const [a, b] = useEditor.getState().manifest!.pages[0]!.blocks;
    useEditor.getState().select(a!.id);
    useEditor.getState().select(b!.id, { additive: true });
    useEditor.getState().removeSelected();
    expect(useEditor.getState().manifest!.pages[0]!.blocks.length).toBe(0);
  });
});

describe("history", () => {
  test("a drag gesture records one undo entry, not one per pointer move", () => {
    const [a] = useEditor.getState().manifest!.pages[0]!.blocks;
    const before = useEditor.getState().past.length;
    useEditor.getState().beginGesture();
    for (const v of [600, 608, 616, 624]) useEditor.getState().applyGesture((m) => { m.pages[0]!.blocks[0]!.styles.maxWidth = v; });
    useEditor.getState().endGesture("resize");
    expect(useEditor.getState().past.length).toBe(before + 1);
    expect(block(a!.id).styles.maxWidth).toBe(624);
    useEditor.getState().undo();
    expect(block(a!.id).styles.maxWidth).toBeUndefined();
  });

  test("a gesture that changed nothing records nothing", () => {
    const before = useEditor.getState().past.length;
    useEditor.getState().beginGesture();
    useEditor.getState().endGesture("noop");
    expect(useEditor.getState().past.length).toBe(before);
  });
});

describe("renderer honours real style properties", () => {
  test("maxWidth, background, radius, opacity and padding become CSS variables", () => {
    const [a] = useEditor.getState().manifest!.pages[0]!.blocks;
    useEditor.getState().updateStyles(a!.id, { maxWidth: 960, background: "#101010", radius: 12, opacity: 0.5, paddingX: 24 });
    const html = manifestToHtml(useEditor.getState().manifest!, "pg", { mode: "static" });
    const wrapper = html.slice(html.indexOf(`data-teka-id="${a!.id}"`), html.indexOf(">", html.indexOf(`data-teka-id="${a!.id}"`)));
    expect(wrapper).toContain("--mw:960px");
    expect(wrapper).toContain("--bg:#101010");
    expect(wrapper).toContain("--br:12px");
    expect(wrapper).toContain("--op:0.5");
    expect(wrapper).toContain("--px:24px");
    expect(html).toContain("max-width:var(--mw,none)");
    expect(html).toContain("padding:var(--py,72px) var(--px,0px)");
  });
});
