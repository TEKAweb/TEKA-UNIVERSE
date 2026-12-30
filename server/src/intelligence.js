/**
 * TEKA UNIVERSE — Design Intelligence (design critic + one-click fixes).
 *
 * A deterministic critic that audits a real manifest and reports findings with
 * severities. It never invents problems: every finding is computed from the
 * actual manifest data (contrast math, structure checks, copy inspection).
 * Mechanical fixes carry a real `op` the apply route executes — each apply is
 * versioned like every other project mutation.
 */

import {
  PALETTES, FONT_PAIRS, BLOCK_LIBRARY, validateManifest, manifestToHtml,
} from "../dist/shared.mjs";
import { contrastRatio, detectScript, nowIso, newId } from "./util.js";
import { db } from "./db.js";

const SEVERITY_WEIGHT = { critical: 12, warning: 6, info: 2 };

function eachBlock(manifest, fn) {
  for (const page of manifest.pages) {
    for (const block of page.blocks) fn(page, block);
  }
}

/** Applies a mechanical fix op to the manifest (mutates). Returns a change description. */
export function applyFixOp(manifest, op) {
  const pageOf = (id) => manifest.pages.find((p) => p.id === id);
  const defaultOf = (type) => BLOCK_LIBRARY.find((b) => b.type === type)?.defaultProps();

  switch (op.kind) {
    case "add_footer": {
      const page = pageOf(op.pageId);
      if (!page || page.blocks.some((b) => b.type === "footer")) return null;
      const d = defaultOf("footer");
      page.blocks.push({
        id: `bl_footer_${Math.random().toString(36).slice(2, 7)}`,
        type: "footer", props: { ...d, headline: manifest.pages[0]?.blocks.find((b) => b.type === "nav")?.props?.headline ?? "Brand" },
        styles: { paddingY: 48 },
      });
      return `footer added to "${page.name}"`;
    }
    case "add_hero": {
      const page = pageOf(op.pageId);
      if (!page || page.blocks.some((b) => b.type === "hero")) return null;
      const d = defaultOf("hero");
      const navIdx = page.blocks.findIndex((b) => b.type === "nav");
      page.blocks.splice(navIdx >= 0 ? navIdx + 1 : 0, 0, {
        id: `bl_hero_${Math.random().toString(36).slice(2, 7)}`,
        type: "hero", props: { ...d, headline: page.name === "Home" ? (navOf(manifest)?.props?.headline ?? d.headline) : page.name },
        styles: { paddingY: 96 },
      });
      return `hero added to "${page.name}"`;
    }
    case "dedupe_hero": {
      const page = pageOf(op.pageId);
      if (!page) return null;
      const heroes = page.blocks.filter((b) => b.type === "hero");
      if (heroes.length <= 1) return null;
      let removed = 0;
      const seen = new Set();
      page.blocks = page.blocks.filter((b) => {
        if (b.type !== "hero") return true;
        if (seen.size === 0) { seen.add(b.id); return true; }
        removed++;
        return false;
      });
      return removed ? `${removed} duplicate hero section(s) removed from "${page.name}"` : null;
    }
    case "drop_empty_blocks": {
      const page = pageOf(op.pageId);
      if (!page) return null;
      const before = page.blocks.length;
      page.blocks = page.blocks.filter((b) => {
        if (["nav", "footer"].includes(b.type)) return true;
        const items = Array.isArray(b.props?.items) ? b.props.items : null;
        const tiers = Array.isArray(b.props?.tiers) ? b.props.tiers : null;
        const hasCore = Boolean(b.props?.headline ?? b.props?.quote ?? b.props?.subline);
        return hasCore || (items && items.length > 0) || (tiers && tiers.length > 0);
      });
      return before !== page.blocks.length ? `${before - page.blocks.length} empty block(s) removed from "${page.name}"` : null;
    }
    case "fix_placeholder": {
      const block = findBlock(manifest, op.blockId);
      if (!block) return null;
      const d = defaultOf(block.block.type) ?? {};
      let changed = 0;
      for (const [field, value] of Object.entries(block.block.props)) {
        if (typeof value === "string" && isPlaceholder(value)) {
          const fallback = d[field];
          if (typeof fallback === "string") { block.block.props[field] = fallback; changed++; }
        }
      }
      if (Array.isArray(block.block.props?.items)) {
        const dItems = Array.isArray(d.items) ? d.items : [];
        block.block.props.items = block.block.props.items.map((item, i) => {
          const next = { ...item };
          for (const [field, value] of Object.entries(next)) {
            if (typeof value === "string" && isPlaceholder(value)) {
              const fallback = dItems[i % Math.max(dItems.length, 1)]?.[field];
              if (typeof fallback === "string") { next[field] = fallback; changed++; }
            }
          }
          return next;
        });
      }
      return changed ? `${changed} placeholder field(s) regenerated in ${block.block.type} block` : null;
    }
    case "fix_nav_links": {
      let changed = 0;
      for (const page of manifest.pages) {
        for (const b of page.blocks.filter((x) => x.type === "nav")) {
          const links = Array.isArray(b.props?.links) ? b.props.links : null;
          if (!links) continue;
          const targets = manifest.pages.filter((p) => p.path !== "/");
          b.props.links = links.map((l, i) => {
            const exists = l?.href === "#" || manifest.pages.some((p) => p.path === l?.href);
            if (exists) return l;
            changed++;
            // when no other page exists, neutralize the dead link instead of leaving a 404
            const target = targets[i % Math.max(targets.length, 1)];
            return target ? { label: l.label, href: target.path } : { label: l.label, href: "#" };
          });
        }
      }
      return changed ? `${changed} navigation link(s) repaired` : null;
    }
    case "fix_rtl_fonts": {
      manifest.theme.fonts = { display: "Vazirmatn", body: "Vazirmatn" };
      manifest.theme.dir = "rtl";
      return "typography switched to Vazirmatn with RTL direction";
    }
    case "fix_duplicate_paths": {
      const seen = new Map();
      let changed = 0;
      for (const p of manifest.pages) {
        const base = p.path || `/${p.name.toLowerCase().replace(/\s+/g, "-")}`;
        if (seen.has(base)) {
          const n = seen.get(base) + 1;
          seen.set(base, n);
          p.path = `${base}-${n}`;
          changed++;
        } else seen.set(base, 1);
      }
      return changed ? `${changed} duplicate page path(s) made unique` : null;
    }
    default:
      return null;
  }
}

function navOf(manifest) {
  for (const page of manifest.pages) {
    const nav = page.blocks.find((b) => b.type === "nav");
    if (nav) return nav;
  }
  return null;
}

function findBlock(manifest, id) {
  for (const page of manifest.pages) {
    const idx = page.blocks.findIndex((b) => b.id === id);
    if (idx >= 0) return { page, block: page.blocks[idx] };
  }
  return null;
}

const PLACEHOLDER_RE = /\b(lorem|ipsum|placeholder|todo|tbd|xxx|coming soon|sample text|متن نمونه|جایگزین)\b/i;
function isPlaceholder(value) {
  return typeof value === "string" && value.trim().length > 0 && PLACEHOLDER_RE.test(value);
}

/** The deterministic critic — every finding is computed from the real manifest. */
export function critiqueManifest(manifest) {
  const findings = [];
  const add = (code, severity, message, extra = {}) => findings.push({ code, severity, message, ...extra });

  const structural = validateManifest(manifest);
  for (const err of structural.slice(0, 5)) {
    add("structure_invalid", "critical", `Structural validation failed: ${err}`);
  }

  // palette + contrast (registry palettes always pass; custom overrides may not)
  const p = manifest.theme?.palette;
  if (p?.bg && p?.text) {
    const ratio = contrastRatio(p.text, p.bg);
    if (ratio < 4.5) {
      add("contrast_low", "critical", `Body contrast ${ratio.toFixed(2)}:1 is below WCAG AA (4.5:1).`, { ratio: Number(ratio.toFixed(2)) });
    }
    const known = Object.values(PALETTES).some((pal) => JSON.stringify(pal) === JSON.stringify(p));
    if (!known) add("palette_custom", "info", "The palette is not part of the Design Universe registry — token consistency is not guaranteed.");
  } else {
    add("palette_missing", "critical", "The manifest has no usable palette.");
  }

  // typography consistency
  const fonts = manifest.theme?.fonts;
  if (!fonts?.display || !fonts?.body) {
    add("fonts_missing", "critical", "Display or body font is missing from the theme.");
  } else {
    const knownFont = Object.values(FONT_PAIRS).some((f) => f.display === fonts.display && f.body === fonts.body)
      || (fonts.display === "Vazirmatn" && fonts.body === "Vazirmatn");
    if (!knownFont) add("fonts_custom", "info", `"${fonts.display}" / "${fonts.body}" is not a curated font pair — check that both load.`);
  }

  // per-page checks
  const paths = new Set();
  for (const page of manifest.pages) {
    if (page.path && paths.has(page.path)) {
      add("path_duplicate", "warning", `Two pages share the path "${page.path}" — routing is ambiguous.`, { pageId: page.id, fix: "fix_duplicate_paths" });
    }
    paths.add(page.path);

    const heroes = page.blocks.filter((b) => b.type === "hero");
    if (heroes.length === 0) {
      add("hero_missing", "warning", `Page "${page.name}" has no hero — the first impression is weak.`, { pageId: page.id, fix: "add_hero" });
    } else if (heroes.length > 1) {
      add("hero_duplicate", "warning", `Page "${page.name}" has ${heroes.length} hero sections — keep one.`, { pageId: page.id, fix: "dedupe_hero" });
    }

    const footer = page.blocks.some((b) => b.type === "footer");
    if (!footer) {
      add("footer_missing", "warning", `Page "${page.name}" ends without a footer.`, { pageId: page.id, fix: "add_footer" });
    }

    for (const block of page.blocks) {
      if (!["nav", "footer"].includes(block.type)) {
        const items = Array.isArray(block.props?.items) ? block.props.items : null;
        const tiers = Array.isArray(block.props?.tiers) ? block.props.tiers : null;
        const empty = !block.props?.headline && !block.props?.quote && !block.props?.subline
          && (!items || items.length === 0) && (!tiers || tiers.length === 0);
        if (empty) add("block_empty", "warning", `A ${block.type} block on "${page.name}" carries no content.`, { pageId: page.id, blockId: block.id, fix: "drop_empty_blocks" });
      }
      // placeholder copy
      const texts = [
        block.props?.headline, block.props?.subline, block.props?.quote,
        ...(Array.isArray(block.props?.items) ? block.props.items.flatMap((i) => [i?.title, i?.description]) : []),
      ].filter((t) => typeof t === "string");
      if (texts.some(isPlaceholder)) {
        add("placeholder_copy", "critical", `Placeholder text found in a ${block.type} block on "${page.name}".`, { pageId: page.id, blockId: block.id, fix: "fix_placeholder" });
      }
    }

    // heading hierarchy: hero headline is the h1 of the page
    const navLinks = page.blocks.find((b) => b.type === "nav")?.props?.links;
    if (Array.isArray(navLinks)) {
      const broken = navLinks.filter((l) => l?.href && l.href !== "#" && !manifest.pages.some((pg) => pg.path === l.href));
      if (broken.length) {
        add("nav_link_broken", "warning", `Page "${page.name}" nav links to ${broken.length} path(s) that do not exist.`, { pageId: page.id, fix: "fix_nav_links" });
      }
    }

    // rhythm: block density
    if (page.blocks.length > 10) add("density_high", "info", `Page "${page.name}" has ${page.blocks.length} blocks — consider splitting the story across pages.`);
    if (page.blocks.length > 0 && page.blocks.length < 3) add("density_low", "info", `Page "${page.name}" has only ${page.blocks.length} block(s) — the page may feel empty.`);

    // motion overuse
    const animated = page.blocks.filter((b) => b.animation).length;
    if (page.blocks.length > 0 && animated / page.blocks.length > 0.7) {
      add("motion_overuse", "info", `${animated}/${page.blocks.length} blocks animate on "${page.name}" — motion works best as an accent.`);
    }
  }

  // RTL / script consistency
  const sample = manifest.pages.map((pg) => [
    ...pg.blocks.map((b) => [b.props?.headline, b.props?.subline].join(" ")),
  ].join(" ")).join(" ");
  const script = detectScript(sample);
  if (script === "fa" && manifest.theme?.dir !== "rtl") {
    add("rtl_missing", "critical", "The copy is Persian but the theme is not RTL — switch to Vazirmatn + RTL.", { fix: "fix_rtl_fonts" });
  }

  // compile integrity of the real output
  let compileOk = true;
  for (const page of manifest.pages) {
    try {
      const html = manifestToHtml(manifest, page.id, { mode: "static" });
      const open = (html.match(/<section/g) ?? []).length;
      const close = (html.match(/<\/section>/g) ?? []).length;
      if (open !== close) {
        compileOk = false;
        add("compile_unbalanced", "critical", `Rendered HTML of "${page.name}" has unbalanced <section> tags.`);
      }
    } catch (err) {
      compileOk = false;
      add("compile_failed", "critical", `Page "${page.name}" failed to render: ${String(err?.message ?? err).slice(0, 120)}`);
    }
  }

  const score = Math.max(0, Math.min(100, 100 - findings.reduce((acc, f) => acc + (SEVERITY_WEIGHT[f.severity] ?? 0), 0)));
  const fixCodes = [...new Set(findings.filter((f) => f.fix).map((f) => f.fix))];
  const fixes = fixCodes.map((code) => ({ code, label: FIX_LABELS[code] ?? code }));
  return {
    score: findings.length === 0 && compileOk ? 100 : score,
    findings,
    fixes,
    compile_ok: compileOk,
    audited_at: nowIso(),
  };
}

const FIX_LABELS = {
  add_footer: "Add the missing footer",
  add_hero: "Add a hero section",
  dedupe_hero: "Keep a single hero per page",
  drop_empty_blocks: "Remove empty blocks",
  fix_placeholder: "Regenerate placeholder copy",
  fix_nav_links: "Point nav links at real pages",
  fix_rtl_fonts: "Switch to Vazirmatn + RTL",
  fix_duplicate_paths: "Make page paths unique",
};

/** Applies a set of critic fix codes to the manifest (mutates a clone, then returns it).
 *  Findings with block/page targets are passed so precise fixes (placeholder copy)
 *  land on the exact block that raised the finding. */
export function applyCriticFixes(manifest, fixCodes, findings = []) {
  const next = JSON.parse(JSON.stringify(manifest));
  const applied = [];
  for (const code of fixCodes) {
    let touched = false;
    if (code === "fix_placeholder") {
      for (const f of findings.filter((x) => x.fix === "fix_placeholder" && x.blockId)) {
        const change = applyFixOp(next, { kind: "fix_placeholder", blockId: f.blockId });
        if (change) touched = true;
      }
    } else if (code === "fix_rtl_fonts") {
      const change = applyFixOp(next, { kind: "fix_rtl_fonts" });
      if (change) touched = true;
    } else if (code === "fix_duplicate_paths" || code === "fix_nav_links") {
      const change = applyFixOp(next, { kind: code });
      if (change) touched = true;
    } else {
      for (const page of next.pages) {
        const change = applyFixOp(next, { kind: code, pageId: page.id });
        if (change) touched = true;
      }
    }
    if (touched) applied.push(code);
  }
  const errs = validateManifest(next);
  if (errs.length) throw new Error(`fix application produced an invalid manifest: ${errs[0]}`);
  return { manifest: next, applied, changes: applied.map((c) => FIX_LABELS[c] ?? c) };
}

/** Versioned save helper shared by critic/agent/edit routes. */
export async function saveManifestVersion(project, manifest, message, userId) {
  const last = await db.get("SELECT MAX(version) AS v FROM project_versions WHERE project_id = ?", [project.id]);
  const version = Number(last?.v ?? 0) + 1;
  await db.run(
    "INSERT INTO project_versions (project_id, version, message, manifest, created_at) VALUES (?, ?, ?, ?, ?)",
    [project.id, version, message.slice(0, 200), JSON.stringify(manifest), nowIso()],
  );
  await db.run(
    "UPDATE projects SET manifest = ?, theme_direction = ?, updated_at = ? WHERE id = ?",
    [JSON.stringify(manifest), manifest.theme?.direction ?? project.theme_direction, nowIso(), project.id],
  );
  return version;
}

export { newId };
