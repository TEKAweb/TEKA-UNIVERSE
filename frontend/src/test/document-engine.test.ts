/**
 * Document engine — store operations over the nested tree: insertion, deletion,
 * movement, components, design tokens, responsive inheritance and undo/redo.
 */

import { describe, test, expect, beforeEach } from "vitest";
import { createBlock, createEmptyManifest, findBlock, normalizeManifest, type Block, type Manifest } from "@/lib/manifest";
import { manifestToHtml } from "@/lib/manifestToHtml";
import { useEditor, inheritedFrom, stylesAt, effectiveNode, activeNodes } from "@/stores/editor";

let manifest: Manifest;
let pageId: string;

beforeEach(() => {
  useEditor.setState({ selectedId: null, selectedIds: [], editingComponentId: null });
  manifest = createEmptyManifest();
  pageId = manifest.pages[0]!.id;
  useEditor.getState().open("pr_test", "Test", manifest);
});

function node(id: string): Block {
  const hit = findBlock(useEditor.getState().manifest!, id);
  if (!hit) throw new Error(`node ${id} not found`);
  return hit.block;
}
function container(children: Block[] = [], extra: Partial<Block> = {}): Block {
  return { ...createBlock("container"), children: children.length ? children : undefined, ...extra };
}

describe("nested insertion and deletion", () => {
  test("addBlock inside a selected container becomes its child", () => {
    const c = container();
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [c] }] }, "seed");
    useEditor.getState().select(c.id);
    useEditor.getState().addBlock("heading");
    const st = useEditor.getState();
    expect(st.selectedId).toBeDefined();
    expect(node(st.selectedId!).type).toBe("heading");
    expect(findBlock(st.manifest!, st.selectedId!)!.parent?.id).toBe(c.id);
  });

  test("addBlock after a selected nested node inserts a sibling, not a page root", () => {
    const leaf = createBlock("text");
    const c = container([leaf]);
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [c] }] }, "seed");
    useEditor.getState().select(leaf.id);
    useEditor.getState().addBlock("button");
    const st = useEditor.getState();
    const added = findBlock(st.manifest!, st.selectedId!)!;
    expect(added.parent?.id).toBe(c.id);
    expect(added.index).toBe(1);
    expect(st.manifest!.pages[0]!.blocks).toHaveLength(1);
  });

  test("deleting a parent removes its subtree; deleting a child keeps the parent", () => {
    const leaf = createBlock("text");
    const c = container([leaf]);
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [c] }] }, "seed");
    useEditor.getState().removeBlockIds([leaf.id]);
    expect(node(c.id).children).toBeUndefined();
    useEditor.getState().undo();
    expect(node(c.id).children?.[0]!.id).toBe(leaf.id);
    useEditor.getState().removeBlockIds([c.id]);
    expect(useEditor.getState().manifest!.pages[0]!.blocks).toHaveLength(0);
    expect(findBlock(useEditor.getState().manifest!, leaf.id)).toBeUndefined();
  });

  test("locked parents protect their children from deletion and movement", () => {
    const leaf = createBlock("text");
    const c = container([leaf], { locked: true });
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [c, createBlock("hero")] }] }, "seed");
    useEditor.getState().removeBlockIds([leaf.id]);
    expect(findBlock(useEditor.getState().manifest!, leaf.id)).toBeDefined();
    expect(useEditor.getState().moveNodeTo(leaf.id, { parentId: null, index: 0 })).toBe(false);
    expect(useEditor.getState().past).toHaveLength(1); // only the seed command
  });
});

describe("reordering and movement", () => {
  test("moveNodeTo moves a node into a container and back out with the right index", () => {
    const a = createBlock("text");
    const b = createBlock("text");
    const c = container();
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [a, b, c] }] }, "seed");
    expect(useEditor.getState().moveNodeTo(b.id, { parentId: c.id, index: 0 })).toBe(true);
    expect(node(c.id).children?.map((x) => x.id)).toEqual([b.id]);
    expect(useEditor.getState().manifest!.pages[0]!.blocks.map((x) => x.id)).toEqual([a.id, c.id]);
    expect(useEditor.getState().moveNodeTo(b.id, { parentId: null, index: 1 })).toBe(true);
    expect(useEditor.getState().manifest!.pages[0]!.blocks.map((x) => x.id)).toEqual([a.id, b.id, c.id]);
    expect(node(c.id).children).toBeUndefined();
  });

  test("a node can never be dropped into its own subtree", () => {
    const inner = container();
    const outer = container([inner]);
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [outer] }] }, "seed");
    expect(useEditor.getState().moveNodeTo(outer.id, { parentId: inner.id, index: 0 })).toBe(false);
    expect(findBlock(useEditor.getState().manifest!, outer.id)!.parent).toBeNull();
  });

  test("reorderBlock works for nested siblings and records one history entry", () => {
    const a = createBlock("text");
    const b = createBlock("text");
    const d = createBlock("text");
    const c = container([a, b, d]);
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [c] }] }, "seed");
    const before = useEditor.getState().past.length;
    useEditor.getState().reorderBlock(d.id, 0);
    expect(node(c.id).children?.map((x) => x.id)).toEqual([d.id, a.id, b.id]);
    expect(useEditor.getState().past).toHaveLength(before + 1);
    useEditor.getState().undo();
    expect(node(c.id).children?.map((x) => x.id)).toEqual([a.id, b.id, d.id]);
  });

  test("keyboardMove: up/down reorder, inward enters the previous container, outward leaves the parent", () => {
    const a = createBlock("text");
    const c = container();
    const b = createBlock("text");
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [a, c, b] }] }, "seed");
    useEditor.getState().keyboardMove(b.id, "ArrowUp");
    expect(useEditor.getState().manifest!.pages[0]!.blocks.map((x) => x.id)).toEqual([a.id, b.id, c.id]);
    useEditor.getState().keyboardMove(b.id, "ArrowUp");
    expect(useEditor.getState().manifest!.pages[0]!.blocks.map((x) => x.id)).toEqual([b.id, a.id, c.id]);
    useEditor.getState().keyboardMove(c.id, "ArrowDown"); // already last — no-op
    expect(useEditor.getState().manifest!.pages[0]!.blocks.map((x) => x.id)).toEqual([b.id, a.id, c.id]);
    useEditor.getState().keyboardMove(c.id, "ArrowLeft"); // LTR manifest: into previous sibling (a)
    expect(node(a.id).children?.map((x) => x.id)).toEqual([c.id]);
    useEditor.getState().keyboardMove(c.id, "ArrowRight"); // back out after the parent
    expect(useEditor.getState().manifest!.pages[0]!.blocks.map((x) => x.id)).toEqual([b.id, a.id, c.id]);
    expect(node(a.id).children).toBeUndefined();
  });

  test("duplicate clones the whole subtree with fresh ids", () => {
    const leaf = createBlock("text");
    const c = container([leaf]);
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [c] }] }, "seed");
    useEditor.getState().duplicateBlock(c.id);
    const st = useEditor.getState();
    const copy = st.manifest!.pages[0]!.blocks[1]!;
    expect(copy.id).not.toBe(c.id);
    expect(copy.children?.[0]!.id).not.toBe(leaf.id);
    expect(st.selectedId).toBe(copy.id);
    expect(findBlock(st.manifest!, copy.children![0]!.id)).toBeDefined();
  });
});

describe("selection and sync", () => {
  test("selectAll covers every nested node of the active page", () => {
    const leaf = createBlock("text");
    const c = container([leaf]);
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [c, createBlock("hero")] }] }, "seed");
    useEditor.getState().selectAll();
    expect(new Set(useEditor.getState().selectedIds)).toEqual(new Set([c.id, leaf.id, useEditor.getState().manifest!.pages[0]!.blocks[1]!.id]));
    expect(activeNodes(useEditor.getState().manifest!, pageId, null)).toHaveLength(3);
  });

  test("selecting an unknown id is ignored", () => {
    useEditor.getState().select("nope");
    expect(useEditor.getState().selectedId).toBeNull();
  });
});

describe("reusable components", () => {
  function seed(): { heading: Block; para: Block; c: Block } {
    const heading = createBlock("heading");
    const para = createBlock("text");
    const c = container([heading, para]);
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [c, createBlock("hero")] }] }, "seed");
    useEditor.getState().select(c.id);
    return { heading, para, c };
  }

  test("createComponentFromSelection moves the nodes into a definition and leaves an instance", () => {
    const { c, heading, para } = seed();
    useEditor.getState().select(c.id);
    const defId = useEditor.getState().createComponentFromSelection("Card")!;
    const st = useEditor.getState();
    expect(st.manifest!.components).toHaveLength(1);
    const def = st.manifest!.components![0]!;
    expect(def.id).toBe(defId);
    // a lone container becomes the definition root — ids, styles and children preserved
    expect(def.root.id).toBe(c.id);
    expect(def.root.children?.map((x) => x.id)).toEqual([heading.id, para.id]);
    const inst = st.manifest!.pages[0]!.blocks[0]!;
    expect(inst.type).toBe("component");
    expect(inst.ref).toBe(defId);
    expect(st.selectedId).toBe(inst.id);
    // the canvas renders the definition inside the instance with addressable ids
    const html = manifestToHtml(st.manifest!, pageId, { mode: "interactive" });
    expect(html).toContain(`data-teka-id="${inst.id}::${heading.id}"`);
    expect(html).toContain(`data-teka-component="${defId}"`);
    // published output has no instance markers, only content
    const out = manifestToHtml(st.manifest!, pageId, { mode: "static" });
    expect(out).toContain("A clear heading");
    expect(out).not.toMatch(/data-teka-id="[^"]*::[^"]*"/);
    useEditor.getState().undo();
    expect(useEditor.getState().manifest!.components ?? []).toHaveLength(0);
    expect(findBlock(useEditor.getState().manifest!, heading.id)!.parent?.id).toBe(c.id);
  });

  test("editing a node inside an instance writes an override, never the definition", () => {
    const { heading } = seed();
    useEditor.getState().createComponentFromSelection("Card");
    const st = useEditor.getState();
    const inst = st.manifest!.pages[0]!.blocks[0]!;
    const innerId = `${inst.id}::${heading.id}`;
    useEditor.getState().select(innerId);
    useEditor.getState().updateProps(innerId, { headline: "Only here" });
    useEditor.getState().updateStyles(innerId, { fontSize: 40 });
    const m = useEditor.getState().manifest!;
    expect(m.components![0]!.root.children![0]!.props.headline).toBe("A clear heading");
    expect(m.pages[0]!.blocks[0]!.overrides?.[heading.id]).toMatchObject({ props: { headline: "Only here" }, styles: { fontSize: 40 } });
    const eff = effectiveNode(m, innerId)!;
    expect(eff.props.headline).toBe("Only here");
    expect(eff.styles.fontSize).toBe(40);
    const html = manifestToHtml(m, pageId, { mode: "interactive" });
    expect(html).toContain("Only here");
    expect(html).toContain("--fs:40px");
  });

  test("editing the definition updates every instance", () => {
    seed();
    useEditor.getState().createComponentFromSelection("Card");
    useEditor.getState().insertComponentInstance(useEditor.getState().manifest!.components![0]!.id, null);
    const m0 = useEditor.getState().manifest!;
    const def = m0.components![0]!;
    const headingId = def.root.children![0]!.id;
    useEditor.getState().updateProps(headingId, { headline: "Changed everywhere" });
    const m = useEditor.getState().manifest!;
    const html = manifestToHtml(m, pageId, { mode: "static" });
    expect(html.split("Changed everywhere")).toHaveLength(3); // two instances
    expect(html.split("A clear heading")).toHaveLength(1);
  });

  test("component properties bind {{key}} placeholders per instance", () => {
    const { heading } = seed();
    useEditor.getState().updateProps(heading.id, { headline: "{{title}}" });
    const defId = useEditor.getState().createComponentFromSelection("Card")!;
    useEditor.getState().setComponentProp(defId, "title", { key: "title", label: "Title", defaultValue: "Default title" });
    const inst = useEditor.getState().manifest!.pages[0]!.blocks[0]!;
    let html = manifestToHtml(useEditor.getState().manifest!, pageId, { mode: "static" });
    expect(html).toContain("Default title");
    useEditor.getState().setInstanceProp(inst.id, "title", "Hello TEKA");
    html = manifestToHtml(useEditor.getState().manifest!, pageId, { mode: "static" });
    expect(html).toContain("Hello TEKA");
    expect(html).not.toContain("{{title}}");
  });

  test("detaching materializes the definition with overrides applied and no reference", () => {
    const { heading } = seed();
    useEditor.getState().createComponentFromSelection("Card");
    const inst = useEditor.getState().manifest!.pages[0]!.blocks[0]!;
    useEditor.getState().updateProps(`${inst.id}::${heading.id}`, { headline: "Detached text" });
    expect(useEditor.getState().detachInstance(inst.id)).toBe(true);
    const m = useEditor.getState().manifest!;
    const root = m.pages[0]!.blocks[0]!;
    expect(root.type).toBe("container");
    expect(root.ref).toBeUndefined();
    expect(root.children?.[0]!.props.headline).toBe("Detached text");
    expect(m.components).toHaveLength(1);
    useEditor.getState().undo();
    expect(useEditor.getState().manifest!.pages[0]!.blocks[0]!.type).toBe("component");
  });

  test("deleting a component detaches its instances instead of losing content", () => {
    seed();
    const defId = useEditor.getState().createComponentFromSelection("Card")!;
    useEditor.getState().deleteComponent(defId);
    const m = useEditor.getState().manifest!;
    expect(m.components).toHaveLength(0);
    expect(m.pages[0]!.blocks[0]!.type).toBe("container");
    expect(m.pages[0]!.blocks[0]!.children).toHaveLength(2);
    expect(manifestToHtml(m, pageId, { mode: "static" })).toContain("A clear heading");
  });

  test("a dangling instance reference renders a canvas placeholder and nothing in the published page", () => {
    seed();
    useEditor.getState().createComponentFromSelection("Card");
    const inst = { id: "bl_dangling", type: "component" as const, ref: "cmp_missing", props: {}, styles: {} };
    const m = normalizeManifest({ ...useEditor.getState().manifest!, pages: [{ ...useEditor.getState().manifest!.pages[0]!, blocks: [inst] }] });
    expect(manifestToHtml(m, pageId, { mode: "interactive" })).toContain("missing component");
    expect(manifestToHtml(m, pageId, { mode: "static" })).not.toContain("missing component");
  });
});

describe("design tokens", () => {
  test("a token reference resolves in the output and follows token edits", () => {
    const c = container([], { styles: { background: "$color.primary", radius: "$radius.lg" } });
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [c] }] }, "seed");
    let html = manifestToHtml(useEditor.getState().manifest!, pageId, { mode: "static" });
    expect(html).toContain("--bg:#8657FF");
    expect(html).toContain("--br:24px");
    useEditor.getState().setToken("color", "primary", "#FF0000");
    html = manifestToHtml(useEditor.getState().manifest!, pageId, { mode: "static" });
    expect(html).toContain("--bg:#FF0000");
    expect(html).toContain("--accent:#FF0000"); // the theme role follows the token
    expect(useEditor.getState().tokenUsage("color", "primary")).toBe(1);
  });

  test("renaming a token rewrites every reference; deleting unlinks them to literal values", () => {
    const a = container([], { styles: { background: "$color.primary" } });
    const b = container([], { styles: { background: "$color.primary" }, responsive: { mobile: { background: "$color.primary" } } });
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [a, b] }] }, "seed");
    expect(useEditor.getState().renameToken("color", "primary", "brand")).toBe(true);
    const m = useEditor.getState().manifest!;
    expect(m.pages[0]!.blocks[0]!.styles.background).toBe("$color.brand");
    expect(m.pages[0]!.blocks[1]!.responsive?.mobile?.background).toBe("$color.brand");
    expect(m.theme.tokens?.color?.brand).toBe("#8657FF");
    expect(m.theme.tokens?.color?.primary).toBeUndefined();
    expect(useEditor.getState().renameToken("color", "brand", "nope")).toBe(true);
    expect(useEditor.getState().manifest!.pages[0]!.blocks[0]!.styles.background).toBe("$color.nope");
    const unlinked = useEditor.getState().deleteToken("color", "nope");
    expect(unlinked).toBe(3);
    expect(useEditor.getState().manifest!.pages[0]!.blocks[0]!.styles.background).toBe("#8657FF");
    // the published page renders identically before and after the unlink
    expect(manifestToHtml(useEditor.getState().manifest!, pageId, { mode: "static" })).toContain("--bg:#8657FF");
  });

  test("renaming to an existing name is refused without touching history", () => {
    const before = useEditor.getState().past.length;
    expect(useEditor.getState().renameToken("color", "primary", "muted")).toBe(false);
    expect(useEditor.getState().past).toHaveLength(before);
  });

  test("page-level tokens override the global ones for that page only", () => {
    const c = container([], { styles: { background: "$color.primary" } });
    const m: Manifest = { ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [c] }, { ...manifest.pages[0]!, id: "pg2", name: "Two", path: "/two", blocks: [container([], { styles: { background: "$color.primary" } })] }] };
    useEditor.getState().replaceManifest(m, "seed");
    useEditor.getState().setToken("color", "primary", "#00FF00", true);
    const out = useEditor.getState().manifest!;
    const page1 = manifestToHtml(out, pageId, { mode: "static" });
    const page2 = manifestToHtml(out, "pg2", { mode: "static" });
    expect(page1).toContain("--bg:#00FF00");
    expect(page2).toContain("--bg:#8657FF");
  });

  test("a dangling token reference falls back to the inherited default and is reported", () => {
    const c = container([], { styles: { background: "$color.gone", radius: 8 } });
    const m: Manifest = { ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [c] }] };
    const html = manifestToHtml(m, pageId, { mode: "static" });
    expect(html).not.toContain("$color.gone");
    expect(html).toContain("--br:8px");
  });
});

describe("responsive inheritance", () => {
  test("stylesAt cascades desktop ← laptop ← tablet ← mobile", () => {
    const b: Block = { ...createBlock("container"), styles: { paddingY: 72 }, responsive: { laptop: { paddingY: 60 }, mobile: { paddingY: 24 } } };
    expect(stylesAt(b).paddingY).toBe(72);
    expect(stylesAt(b, "laptop").paddingY).toBe(60);
    expect(stylesAt(b, "tablet").paddingY).toBe(60);
    expect(stylesAt(b, "mobile").paddingY).toBe(24);
    expect(inheritedFrom(b, "tablet", "paddingY")).toBe("laptop");
    expect(inheritedFrom(b, "mobile", "paddingY")).toBe("mobile");
    expect(inheritedFrom(b, "mobile", "maxWidth")).toBe("desktop");
  });

  test("a tablet edit never writes the laptop or desktop values; clearing an override restores inheritance", () => {
    const c = container([], { styles: { paddingY: 72 } });
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [c] }] }, "seed");
    useEditor.getState().updateStyles(c.id, { paddingY: 40 }, "tablet");
    const b = node(c.id);
    expect(b.styles.paddingY).toBe(72);
    expect(b.responsive?.tablet?.paddingY).toBe(40);
    expect(b.responsive?.laptop).toBeUndefined();
    useEditor.getState().clearStyleOverride(c.id, "tablet", "paddingY");
    expect(node(c.id).responsive).toBeUndefined();
    // only breakpoints with overrides emit rules, widest first
    useEditor.getState().updateStyles(c.id, { maxWidth: 600 }, "mobile");
    useEditor.getState().updateStyles(c.id, { maxWidth: 900 }, "laptop");
    const html = manifestToHtml(useEditor.getState().manifest!, pageId, { mode: "static" });
    const laptop = html.indexOf("@media(max-width:1365px)"), tablet = html.indexOf("@media(max-width:1023px)"), mobile = html.indexOf("@media(max-width:767px)");
    expect(laptop).toBeGreaterThan(-1);
    expect(tablet).toBe(-1);
    expect(mobile).toBeGreaterThan(laptop);
  });

  test("hiding on a breakpoint is emitted as a media query and nested nodes keep their own rules", () => {
    const leaf = createBlock("text");
    const c = container([leaf]);
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [c] }] }, "seed");
    useEditor.getState().setHiddenOn(leaf.id, "mobile", true);
    const html = manifestToHtml(useEditor.getState().manifest!, pageId, { mode: "static" });
    expect(html).toMatch(new RegExp(`@media\\(max-width:767px\\){\\[data-teka-id="${leaf.id}"\\]\\{display:none\\}`));
  });
});

describe("history integrity", () => {
  test("a failed move records nothing and a no-op gesture records nothing", () => {
    const c = container();
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [c] }] }, "seed");
    const before = useEditor.getState().past.length;
    expect(useEditor.getState().moveNodeTo("missing", { parentId: null, index: 0 })).toBe(false);
    expect(useEditor.getState().past).toHaveLength(before);
    useEditor.getState().beginGesture();
    useEditor.getState().endGesture("nothing");
    expect(useEditor.getState().past).toHaveLength(before);
  });

  test("undo restores nested structure exactly and redo re-applies it", () => {
    const a = createBlock("text");
    const b = createBlock("text");
    useEditor.getState().replaceManifest({ ...manifest, pages: [{ ...manifest.pages[0]!, blocks: [a, b] }] }, "seed");
    useEditor.getState().moveNodeTo(b.id, { parentId: a.id, index: 0 });
    const nested = JSON.stringify(useEditor.getState().manifest!.pages[0]!.blocks);
    useEditor.getState().undo();
    expect(JSON.stringify(useEditor.getState().manifest!.pages[0]!.blocks)).toBe(JSON.stringify([a, b]));
    useEditor.getState().redo();
    expect(JSON.stringify(useEditor.getState().manifest!.pages[0]!.blocks)).toBe(nested);
  });

  test("open() normalizes a legacy manifest (ids kept, tokens seeded)", () => {
    const legacy = JSON.parse(JSON.stringify(manifest)) as Manifest;
    delete legacy.theme.tokens;
    legacy.pages[0]!.blocks.push({ id: "bl_old", type: "hero", props: { headline: "Old" }, styles: { paddingY: 40 } });
    useEditor.getState().open("pr_legacy", "Legacy", legacy);
    const m = useEditor.getState().manifest!;
    expect(m.pages[0]!.blocks[0]!.id).toBe("bl_old");
    expect(m.theme.tokens?.color?.primary).toBe("#8657FF");
    expect(m.components).toEqual([]);
  });
});
