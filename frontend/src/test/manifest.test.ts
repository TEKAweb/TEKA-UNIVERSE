import { describe, expect, it } from "vitest";
import { manifestToHtml, MOTION_PRESETS, presetByKey, exportHtml } from "@/lib/manifestToHtml";
import { createBlock, createEmptyManifest, validateManifest, DEFAULT_THEME } from "@/lib/manifest";
import type { Manifest } from "@/lib/manifest";

function demoManifest(): Manifest {
  const m = createEmptyManifest();
  m.pages[0]!.blocks = [createBlock("nav"), createBlock("hero"), createBlock("footer")];
  return m;
}

describe("manifest validation", () => {
  it("accepts a well-formed manifest", () => {
    expect(validateManifest(demoManifest())).toEqual([]);
  });

  it("rejects duplicate block ids and unknown block types", () => {
    const m = demoManifest();
    m.pages[0]!.blocks[1]!.id = m.pages[0]!.blocks[0]!.id;
    const errs = validateManifest(m);
    expect(errs.some((e) => e.includes("duplicate block id"))).toBe(true);

    const m2 = demoManifest();
    (m2.pages[0]!.blocks[1] as unknown as { type: string }).type = "spaceRocket";
    expect(validateManifest(m2).some((e) => e.includes("unknown block type"))).toBe(true);
  });
});

describe("manifestToHtml renderer", () => {
  it("renders theme palette tokens and block content", () => {
    const html = manifestToHtml(demoManifest(), (demoManifest().pages[0]!.id), { mode: "static" });
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("#8657FF"); // accent from DEFAULT_THEME palette
    expect(html).toContain("Space Grotesk");
    expect(html).toContain("A headline worth remembering"); // hero default copy
  });

  it("emits data-teka-id markers in both modes (code-view round-trip)", () => {
    const m = demoManifest();
    const staticHtml = manifestToHtml(m, m.pages[0]!.id, { mode: "static" });
    const interactiveHtml = manifestToHtml(m, m.pages[0]!.id, { mode: "interactive" });
    expect(staticHtml.match(/<div data-teka-id=/g)?.length).toBe(3);
    expect(interactiveHtml.match(/<div data-teka-id=/g)?.length).toBe(3);
    expect(interactiveHtml).toContain("teka-canvas"); // bridge script present
    expect(staticHtml).not.toContain("teka-canvas"); // no bridge in static output
  });

  it("compiles motion presets into unique per-block keyframes with params", () => {
    const m = demoManifest();
    m.pages[0]!.blocks[1]!.animation = "cinematic";
    (m.pages[0]!.blocks[1]!.props as { _anim?: Record<string, number> })._anim = { duration: 1500, blur: 14 };
    const html = manifestToHtml(m, m.pages[0]!.id, { mode: "static" });
    expect(html).toContain("1500ms");
    expect(html).toContain("14px"); // blur param applied
  });

  it("export produces a standalone document without editor scaffolding", () => {
    const html = exportHtml(demoManifest());
    expect(html).toContain("</html>");
    expect(html).not.toContain("tk-canvas-selected");
  });
});

describe("motion preset registry", () => {
  it("has 12 presets with complete parameter sets", () => {
    expect(MOTION_PRESETS).toHaveLength(12);
    for (const p of MOTION_PRESETS) {
      expect(Object.keys(p.defaults)).toEqual(expect.arrayContaining(["duration", "delay", "easing", "stagger"]));
      expect(presetByKey(p.key)).toBe(p);
    }
  });
});
