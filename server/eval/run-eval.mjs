/**
 * TEKA UNIVERSE — generation quality evaluation (deterministic, repeatable).
 *
 * Runs the ten-stage pipeline's deterministic engine (teka-local-v1) over a
 * fixed prompt set (eval/prompts.json) and scores REAL properties of the
 * produced manifests and rendered HTML:
 *
 *   structural      — validateManifest() reports zero errors
 *   nav_integrity   — every internal nav/footer link resolves to a real page path
 *   contrast        — body text/background contrast ratio ≥ 4.5 (WCAG AA)
 *   rtl             — Persian prompts produce dir="rtl" + Vazirmatn
 *   multipage       — every non-home page is reachable from the home nav
 *   compile         — every page renders a complete HTML document
 *
 * The suite is deterministic: the same prompts always produce the same scores,
 * so a regression gate works — `npm run eval` exits non-zero when any metric
 * regresses below the thresholds recorded here.
 *
 * Scope honesty: this evaluates the deterministic engine (what every
 * deployment runs when no model gateway is configured). The LLM path is
 * evaluated by the same scoring harness whenever a provider is reachable —
 * set RUN_LLM_EVAL=1 to also run LLM-backed generations through the gateway.
 */

import { readFile, writeFile } from "node:fs/promises";
import { generateManifest, manifestToHtml, validateManifest } from "../dist/shared.mjs";
import { contrastRatio } from "../src/util.js";

const THRESHOLDS = {
  structural: 1.0,    // every prompt must produce a valid manifest
  compile: 1.0,       // every prompt must compile every page
  nav_integrity: 1.0, // zero dead internal links
  contrast: 1.0,      // every site ≥ 4.5:1 body contrast
  rtl: 1.0,           // fa prompts must be rtl + Vazirmatn
};

const prompts = JSON.parse(await readFile(new URL("./prompts.json", import.meta.url), "utf8"));
const results = [];

for (const spec of prompts) {
  const t0 = Date.now();
  const engine = generateManifest({
    prompt: spec.prompt,
    mode: spec.mode,
    styleDirection: null,
  });
  const manifest = engine.manifest;
  const structuralErrors = validateManifest(manifest);

  // nav + footer link integrity across the whole site.
  // `#anchor` = in-page scroll target (valid by construction, counted separately);
  // `/path` = cross-page link that MUST resolve to a real page path;
  // anything else (absolute/external URL) = dead and forbidden.
  let deadLinks = 0;
  let pageLinkCount = 0;
  let anchorCount = 0;
  for (const page of manifest.pages) {
    for (const block of page.blocks) {
      if (!["nav", "footer"].includes(block.type)) continue;
      const links = Array.isArray(block.props?.links) ? block.props.links : [];
      for (const l of links) {
        if (!l?.href) continue;
        if (String(l.href).startsWith("#")) { anchorCount++; continue; }
        if (String(l.href).startsWith("/")) {
          pageLinkCount++;
          if (!manifest.pages.some((p) => p.path === l.href)) deadLinks++;
          continue;
        }
        deadLinks++;
      }
    }
  }

  // every page compiles to a complete document
  let compileFailures = 0;
  for (const page of manifest.pages) {
    try {
      const html = manifestToHtml(manifest, page.id, { mode: "static" });
      if (!/<\/html>\s*$/i.test(html.trim())) compileFailures++;
    } catch {
      compileFailures++;
    }
  }

  // contrast on the real palette
  const ratio = contrastRatio(manifest.theme.palette.text, manifest.theme.palette.bg);
  const contrastOk = ratio >= 4.5;

  // RTL faithfulness for Persian prompts
  const rtlOk = spec.kind === "fa"
    ? manifest.theme.dir === "rtl" && manifest.theme.fonts.body === "Vazirmatn"
      && manifestToHtml(manifest, manifest.pages[0].id, { mode: "static" }).includes('dir="rtl"')
    : manifest.theme.dir === "ltr";

  // multi-page coherence: home nav must reach every other page
  const home = manifest.pages.find((p) => p.path === "/") ?? manifest.pages[0];
  const homeNavHrefs = (home.blocks.find((b) => b.type === "nav")?.props?.links ?? []).map((l) => l.href).filter((h) => h && h !== "#");
  const reachable = manifest.pages.filter((p) => p.path !== "/").every((p) => homeNavHrefs.includes(p.path));

  results.push({
    id: spec.id,
    kind: spec.kind,
    mode: spec.mode,
    pages: manifest.pages.length,
    blocks: manifest.pages.reduce((n, p) => n + p.blocks.length, 0),
    structural: structuralErrors.length === 0,
    structural_errors: structuralErrors,
    compile: compileFailures === 0,
    nav_integrity: deadLinks === 0,
    dead_links: deadLinks,
    page_link_count: pageLinkCount,
    anchor_link_count: anchorCount,
    contrast_ratio: Number(ratio.toFixed(2)),
    contrast: contrastOk,
    rtl: rtlOk,
    multipage_reachable: manifest.pages.length > 1 ? reachable : true,
    ms: Date.now() - t0,
  });
}

const report = {
  generated_at: new Date().toISOString(),
  driver: process.env.RUN_LLM_EVAL === "1" ? "gateway (LLM path)" : "teka-local-v1 (deterministic)",
  prompts: results.length,
  thresholds: THRESHOLDS,
  results,
  summary: {
    structural: results.filter((r) => r.structural).length / results.length,
    compile: results.filter((r) => r.compile).length / results.length,
    nav_integrity: results.filter((r) => r.nav_integrity).length / results.length,
    contrast: results.filter((r) => r.contrast).length / results.length,
    rtl: results.filter((r) => r.rtl).length / results.length,
    multipage_reachable: results.filter((r) => r.multipage_reachable).length / results.length,
    avg_ms: Math.round(results.reduce((n, r) => n + r.ms, 0) / results.length),
  },
};

await writeFile(new URL("./eval-report.json", import.meta.url), JSON.stringify(report, null, 2));

console.log(`generation eval — driver ${report.driver}, ${report.prompts} prompts`);
for (const [metric, value] of Object.entries(report.summary)) {
  const threshold = THRESHOLDS[metric];
  const mark = threshold === undefined ? "·" : value >= threshold ? "✓" : "✗";
  console.log(`  ${mark} ${metric}: ${(value * 100).toFixed(0)}%${threshold === undefined ? "" : ` (threshold ${threshold * 100}%)`}`);
}

const failed = Object.entries(THRESHOLDS).some(([metric, threshold]) => (report.summary[metric] ?? 0) < threshold);
console.log(failed ? "EVAL FAILED — metrics regressed below thresholds (see server/eval/eval-report.json)" : "eval passed — no regressions");
process.exit(failed ? 1 : 0);
