import { describe, expect, it } from "vitest";
import { generateManifest, parseMotionInstruction } from "@/lib/engine/generator";
import { MOTION_PRESETS } from "@/lib/manifestToHtml";
import { validateManifest } from "@/lib/manifest";
import type { Manifest } from "@/lib/manifest";

describe("teka-local-v1 generation engine", () => {
  it("classifies an English SaaS prompt and produces a valid futuristic manifest", () => {
    const out = generateManifest({ prompt: 'A futuristic SaaS website called "Nova" with pricing and faq' });
    expect(out.driver).toBe("teka-local-v1");
    expect(out.intent.brand).toBe("Nova");
    expect(out.intent.industry).toBe("saas");
    expect(out.intent.direction).toBe("futuristic");
    expect(out.intent.language).toBe("en");
    const types = out.manifest.pages[0]!.blocks.map((b) => b.type);
    expect(types).toContain("hero");
    expect(types).toContain("pricing");
    expect(types).toContain("faq");
    expect(validateManifest(out.manifest as Manifest)).toEqual([]);
    expect(out.stages.length).toBeGreaterThanOrEqual(8);
    expect(out.stages.map((s) => s.key)).toContain("design_system");
  });

  it("produces RTL Persian output with a strong Persian display face", () => {
    const out = generateManifest({ prompt: "یک وبسایت رستوران لوکس به نام رامینه" });
    expect(out.intent.language).toBe("fa");
    expect(out.intent.industry).toBe("restaurant");
    expect(out.intent.direction).toBe("luxury");
    expect(out.manifest.theme.dir).toBe("rtl");
    // v4: Persian sites default to Estedad for display + Vazirmatn for body
    expect(out.manifest.theme.fonts.display).toBe("Estedad");
    expect(out.manifest.theme.fonts.body).toBe("Vazirmatn");
    expect(out.manifest.theme.palette.mode).toBe("dark"); // luxury → noir
  });

  it("keeps every generated block inside the allowlisted block library", () => {
    const out = generateManifest({ prompt: "An editorial news magazine with blog and team and video" });
    for (const page of out.manifest.pages) {
      for (const block of page.blocks) {
        expect(["nav", "hero", "logos", "features", "stats", "testimonials", "cta", "about", "gallery", "pricing", "faq", "team", "bloglist", "contact", "video", "footer"]).toContain(block.type);
      }
    }
  });
});

describe("motion instruction parser", () => {
  it("maps a cinematic instruction to the cinematic preset with slow timing", () => {
    const r = parseMotionInstruction("Make this hero feel cinematic, with a slow reveal", MOTION_PRESETS);
    expect(r.preset).toBe("cinematic");
    expect(r.params.duration).toBe(1500);
    expect(r.notes.length).toBeGreaterThan(0);
  });

  it("understands Persian instructions", () => {
    const r = parseMotionInstruction("انیمیشن سینمایی آهسته با عمق", MOTION_PRESETS);
    expect(r.preset).toBe("cinematic");
    expect(r.params.duration).toBe(1500);
    // depth keyword upgrades to parallax when no stronger preset matched
    const r2 = parseMotionInstruction("ظهور آهسته با پارالاکس", MOTION_PRESETS);
    expect(["parallaxDrift", "revealUp"]).toContain(r2.preset);
  });

  it("maps subtle and stagger hints onto parameters", () => {
    const r = parseMotionInstruction("subtle staggered entrance", MOTION_PRESETS);
    expect(r.params.distance).toBe(12);
    expect(r.params.stagger).toBe(120);
  });
});
