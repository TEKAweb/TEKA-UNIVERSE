/**
 * Tests for the local AI Code Writer (teka-coder-v1).
 * The core promise: every reported action is a real diff, every claim is verifiable.
 */
import { describe, expect, it } from "vitest";
import { createEmptyManifest, createBlock, type Manifest } from "@/lib/manifest";
import {
  addFeature, analyzeManifest, askProject, detectCoderIntent, explainCode,
  findIssues, fixIssues, refactorManifest, restyleManifest, rewriteCopy, runCoder,
} from "@/lib/engine/coder";

function sampleManifest(): Manifest {
  const m = createEmptyManifest();
  m.pages[0]!.blocks = [
    { ...createBlock("nav"), props: { headline: "Aurora Studio", links: [{ label: "Features", href: "#" }, { label: "Contact", href: "#contact" }], cta: "Start" }, styles: { paddingY: 20 } },
    { ...createBlock("hero"), props: { eyebrow: "New", headline: "hi", subline: "", cta: "Start", ctaSecondary: "More" }, styles: { paddingY: 96 } },
    { ...createBlock("features"), props: { eyebrow: "Why us", headline: "Everything", items: [{ title: "Speed", description: "Fast setup." }, { title: "", description: "" }] }, styles: { paddingY: 72 } },
    { ...createBlock("stats"), props: { items: [{ value: "12k+", label: "Users" }] }, styles: { paddingY: 72 } },
    { ...createBlock("stats"), props: { items: [{ value: "98%", label: "Happy" }] }, styles: { paddingY: 300 } },
    { ...createBlock("cta"), props: { headline: "Ready", subline: "Start now.", cta: "Go" }, styles: { paddingY: 72 } },
    { ...createBlock("footer"), props: { headline: "Aurora Studio", links: [{ label: "Privacy", href: "#" }], subline: "© 2026" }, styles: { paddingY: 56 } },
  ];
  return m;
}

describe("analyzeManifest", () => {
  it("computes real stats from the real manifest", () => {
    const a = analyzeManifest(sampleManifest());
    expect(a.pages).toBe(1);
    expect(a.blocks).toBe(7);
    expect(a.blocksByType.stats).toBe(2);
    expect(a.brand).toBe("Aurora Studio");
    expect(a.words).toBeGreaterThan(10);
    expect(a.contrastRatio).toBeGreaterThan(1);
  });
});

describe("findIssues + fixIssues", () => {
  it("detects real structural problems", () => {
    const { issues } = findIssues(sampleManifest());
    const titles = issues.map((i) => i.title);
    expect(titles).toContain("Hero headline is thin");
    expect(titles).toContain("Hero subline is empty");
    expect(titles).toContain("Empty items in list");
    expect(titles).toContain("Duplicate adjacent blocks");
    expect(titles).toContain("Oversized vertical padding");
  });

  it("applies real fixes and every action corresponds to a real diff", () => {
    const result = fixIssues(sampleManifest());
    expect(result.ok).toBe(true);
    expect(result.manifest).toBeDefined();
    const m = result.manifest!;
    // hero headline must now be substantial
    const hero = m.pages[0]!.blocks.find((b) => b.type === "hero")!;
    expect((hero.props.headline as string).length).toBeGreaterThanOrEqual(12);
    expect((hero.props.subline as string).length).toBeGreaterThan(0);
    // empty feature item must be filled
    const features = m.pages[0]!.blocks.find((b) => b.type === "features")!;
    const items = features.props.items as { title: string; description: string }[];
    expect(items.every((it) => it.title.trim().length > 1)).toBe(true);
    // duplicate stats block must be gone (the richer one kept)
    const stats = m.pages[0]!.blocks.filter((b) => b.type === "stats");
    expect(stats.length).toBe(1);
    // oversized padding clamped
    expect(stats[0]!.styles.paddingY).toBeLessThanOrEqual(160);
    // every reported action line is real: actions exist when manifest changed
    expect(result.report.some((r) => r.kind === "action")).toBe(true);
  });

  it("a clean manifest yields zero issues and no fake fixes", () => {
    const result = fixIssues(sampleManifest());
    const m2 = result.manifest!;
    const second = fixIssues(m2);
    expect(second.manifest).toBeUndefined(); // nothing left to fix — honest no-op
    expect(second.report.some((r) => r.kind === "action")).toBe(false);
  });
});

describe("addFeature", () => {
  it("maps a natural language request to a real block with real copy", () => {
    const result = addFeature(sampleManifest(), "add a pricing section with three tiers");
    expect(result.ok).toBe(true);
    expect(result.manifest).toBeDefined();
    const pricing = result.manifest!.pages[0]!.blocks.find((b) => b.type === "pricing");
    expect(pricing).toBeDefined();
    expect((pricing!.props.tiers as unknown[]).length).toBe(3);
    // inserted before footer
    const types = result.manifest!.pages[0]!.blocks.map((b) => b.type);
    expect(types.indexOf("pricing")).toBeLessThan(types.indexOf("footer"));
  });

  it("rejects unknown features honestly", () => {
    const result = addFeature(sampleManifest(), "add a quantum flux capacitor");
    expect(result.ok).toBe(false);
    expect(result.manifest).toBeUndefined();
    expect(result.report.some((r) => r.kind === "error")).toBe(true);
  });

  it("refuses a duplicate section instead of pretending", () => {
    const result = addFeature(sampleManifest(), "add a features section");
    expect(result.ok).toBe(false);
    expect(result.report[0]!.kind).toBe("error");
  });
});

describe("refactorManifest", () => {
  it("merges duplicate adjacent blocks and snaps spacing", () => {
    const result = refactorManifest(sampleManifest());
    expect(result.manifest).toBeDefined();
    const m = result.manifest!;
    const blocks = m.pages[0]!.blocks;
    for (let i = 1; i < blocks.length; i++) {
      expect(blocks[i]!.type).not.toBe(blocks[i - 1]!.type);
    }
    for (const b of blocks) {
      const py = b.styles.paddingY as number;
      expect(py % 8).toBe(0);
      expect(py).toBeGreaterThanOrEqual(24);
      expect(py).toBeLessThanOrEqual(160);
    }
  });
});

describe("rewriteCopy", () => {
  it("really rewrites hero copy in the manifest language", () => {
    const result = rewriteCopy(sampleManifest());
    const hero = result.manifest!.pages[0]!.blocks.find((b) => b.type === "hero")!;
    expect(hero.props.headline).not.toBe("hi");
  });
});

describe("restyleManifest", () => {
  it("swaps the design system from the registry, never inventing values", () => {
    const result = restyleManifest(sampleManifest(), "make it luxury");
    expect(result.manifest!.theme.direction).toBe("luxury");
    expect(result.manifest!.theme.palette.bg).toBe("#0C0C0C"); // noir from the registry
  });
});

describe("askProject", () => {
  it("answers from real data", () => {
    const r = askProject(sampleManifest(), "how many blocks are there?");
    expect(r.ok).toBe(true);
    expect(r.report.length).toBeGreaterThan(0);
    const r2 = askProject(sampleManifest(), "what is the brand?");
    expect(r2.report[0]!.text).toContain("Aurora Studio");
  });
  it("admits when a question is not understood", () => {
    const r = askProject(sampleManifest(), "what is the meaning of life?");
    expect(r.ok).toBe(false);
  });
});

describe("detectCoderIntent", () => {
  it("routes free text to the right capability", () => {
    expect(detectCoderIntent("add a pricing section")).toBe("add_feature");
    expect(detectCoderIntent("fix the bugs")).toBe("fix");
    expect(detectCoderIntent("explain the code")).toBe("explain");
    expect(detectCoderIntent("refactor this")).toBe("refactor");
    expect(detectCoderIntent("make it luxury")).toBe("restyle");
    expect(detectCoderIntent("what font is used?")).toBe("ask");
  });
});

describe("runCoder (unified)", () => {
  it("executes every capability without throwing", () => {
    const m = sampleManifest();
    for (const intent of ["explain", "issues", "fix", "refactor", "copy", "restyle"] as const) {
      const r = runCoder({ intent, manifest: m, input: "pricing" });
      expect(r.ok).toBe(true);
      expect(r.report.length).toBeGreaterThan(0);
    }
  });
});
