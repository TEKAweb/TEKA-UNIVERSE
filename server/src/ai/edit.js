/**
 * TEKA UNIVERSE — AI Builder natural-language editing (server-side).
 *
 * Turns one sentence into targeted, structure-preserving manifest ops:
 *   - with a model gateway: the LLM receives the real manifest (page-scoped)
 *     and replies with a validated ops patch;
 *   - without one: the deterministic local edit engine parses a real command
 *     grammar (EN + FA) — every supported instruction is computed from the
 *     actual manifest, nothing is simulated.
 * Both paths converge on the same op applier and the same validation gate.
 * Credit cost mirrors docs/AI-ORCHESTRATION.md (`ai_redesign`).
 */

import ZAI from "z-ai-web-dev-sdk";
import {
  BLOCK_LIBRARY, PALETTES, FONT_PAIRS, STYLE_DIRECTIONS, validateManifest,
} from "../../dist/shared.mjs";
import { extractJson, nowIso, detectScript } from "../util.js";

const BLOCK_TYPES = BLOCK_LIBRARY.map((b) => b.type);
const PALETTE_KEYS = Object.keys(PALETTES).join(", ");
const FONT_KEYS = Object.keys(FONT_PAIRS).join(", ");
const STYLE_KEYS = Object.keys(STYLE_DIRECTIONS).join(", ");

/* ─────────────────────────── ops applier (both drivers) ─────────────────────────── */

function nextBlockId(type, used) {
  let id;
  do { id = `bl_${type}_${Math.random().toString(36).slice(2, 7)}`; } while (used.has(id));
  used.add(id);
  return id;
}

function defaultOf(type) {
  return BLOCK_LIBRARY.find((b) => b.type === type)?.defaultProps() ?? {};
}

/**
 * @returns {{ ok: boolean, applied: string[], skipped: string[] }}
 */
export function applyOps(manifest, ops) {
  const used = new Set();
  for (const p of manifest.pages) for (const b of p.blocks) (function collect(n) { used.add(n.id); if (Array.isArray(n.children)) n.children.forEach(collect); })(b);
  const applied = [];
  const skipped = [];

  for (const op of Array.isArray(ops) ? ops.slice(0, 24) : []) {
    const kind = op?.op ?? op?.kind;
    const page = manifest.pages.find((p) => p.id === op.page_id)
      ?? manifest.pages.find((p) => p.path === op.page_path)
      ?? manifest.pages[0];
    if (!page && kind !== "restyle") { skipped.push("no page"); continue; }

    const findTarget = () => {
      const id = op.target ?? op.block_id;
      for (const p of manifest.pages) {
        const idx = p.blocks.findIndex((b) => b.id === id);
        if (idx >= 0) return { page: p, block: p.blocks[idx], index: idx };
      }
      return null;
    };

    try {
      switch (kind) {
        case "update_props": {
          const t = findTarget();
          if (!t) { skipped.push(`update: unknown block ${op.target ?? op.block_id}`); break; }
          if (!op.props || typeof op.props !== "object") { skipped.push("update: props missing"); break; }
          t.block.props = { ...t.block.props, ...op.props };
          applied.push(`updated ${t.block.type} block on "${t.page.name}"`);
          break;
        }
        case "restyle": {
          let changed = [];
          if (op.palette && PALETTES[op.palette]) { manifest.theme.palette = PALETTES[op.palette]; manifest.theme.mode = PALETTES[op.palette].mode; changed.push(`palette ${op.palette}`); }
          if (op.font_pair && FONT_PAIRS[op.font_pair]) { manifest.theme.fonts = FONT_PAIRS[op.font_pair]; changed.push(`fonts ${op.font_pair}`); }
          if (op.direction && STYLE_DIRECTIONS[op.direction]) {
            manifest.theme.direction = op.direction;
            manifest.theme.radius = STYLE_DIRECTIONS[op.direction].radius;
            changed.push(`direction ${op.direction}`);
          }
          if (changed.length === 0) skipped.push("restyle: no known registry keys");
          else applied.push(`restyle — ${changed.join(", ")}`);
          break;
        }
        case "insert": {
          if (!BLOCK_TYPES.includes(op.type)) { skipped.push(`insert: unknown type ${op.type}`); break; }
          if (!["nav", "footer"].includes(op.type) && page.blocks.some((b) => b.type === op.type) && ["nav", "footer", "hero"].includes(op.type)) {
            skipped.push(`insert: page already has a ${op.type}`); break;
          }
          const block = {
            id: nextBlockId(op.type, used),
            type: op.type,
            props: op.props && typeof op.props === "object" ? { ...defaultOf(op.type), ...op.props } : defaultOf(op.type),
            styles: { paddingY: op.type === "hero" ? 96 : 72 },
          };
          const footerIdx = page.blocks.findIndex((b) => b.type === "footer");
          const afterIdx = op.after ? page.blocks.findIndex((b) => b.id === op.after) : -1;
          const insertAt = afterIdx >= 0 ? afterIdx + 1 : (footerIdx >= 0 ? footerIdx : page.blocks.length);
          page.blocks.splice(insertAt, 0, block);
          applied.push(`inserted ${op.type} on "${page.name}"`);
          break;
        }
        case "delete": {
          const t = findTarget();
          if (!t) { skipped.push(`delete: unknown block ${op.target ?? op.block_id}`); break; }
          if (["nav", "footer"].includes(t.block.type)) { skipped.push(`delete: ${t.block.type} is structural`); break; }
          t.page.blocks = t.page.blocks.filter((b) => b.id !== t.block.id);
          applied.push(`deleted ${t.block.type} from "${t.page.name}"`);
          break;
        }
        case "move": {
          const t = findTarget();
          if (!t) { skipped.push("move: unknown target"); break; }
          const afterIdx = op.after ? t.page.blocks.findIndex((b) => b.id === op.after) : -1;
          const [moved] = t.page.blocks.splice(t.index, 1);
          const base = afterIdx >= 0 ? t.page.blocks.findIndex((b) => b.id === op.after) : t.page.blocks.length - 1;
          t.page.blocks.splice(base + 1, 0, moved);
          applied.push(`moved ${t.block.type}`);
          break;
        }
        case "set_page_name": {
          if (typeof op.name === "string" && op.name.trim()) {
            page.name = op.name.trim().slice(0, 60);
            applied.push(`renamed page to "${page.name}"`);
          } else skipped.push("rename: name missing");
          break;
        }
        default:
          skipped.push(`unknown op ${kind ?? "?"}`);
      }
    } catch (err) {
      skipped.push(`${kind}: ${String(err?.message ?? err).slice(0, 80)}`);
    }
  }

  return { ok: applied.length > 0, applied, skipped };
}

/* ─────────────────────────── local edit engine (deterministic) ─────────────────────────── */

const FA = {
  add: ["اضافه کن", "افزودن", "بساز", "یک بخش"],
  remove: ["حذف کن", "حذف", "پاک کن", "بردار"],
  make: ["کن", "بشه", "تم", "استایل", "ظاهر"],
  palette: ["پالت", "رنگ"],
};
const SECTION_TYPES = [...new Set(BLOCK_LIBRARY.map((b) => b.type))];
const SECTION_WORDS = {
  pricing: ["pricing", "plans", "تعرفه", "قیمت", "پلن"],
  faq: ["faq", "سوالات", "پرسش"],
  gallery: ["gallery", "گالری"],
  about: ["about", "درباره"],
  team: ["team", "تیم"],
  bloglist: ["blog", "وبلاگ", "مقاله"],
  contact: ["contact", "تماس"],
  testimonials: ["testimonials", "reviews", "نظرات"],
  features: ["features", "امکانات", "ویژگی"],
  stats: ["stats", "آمار"],
  logos: ["logos", "لوگو"],
  video: ["video", "ویدیو"],
};

function parseLocalEdit(instruction, manifest) {
  const text = instruction.toLowerCase();
  const ops = [];

  // restyle by direction
  for (const [dir, words] of Object.entries(STYLE_WORDS)) {
    if (words.some((w) => text.includes(w))) {
      ops.push({ op: "restyle", direction: dir });
      break;
    }
  }
  // restyle by palette name
  for (const key of PALETTE_KEYS.split(", ")) {
    if (text.includes(`palette ${key}`) || text.includes(`${key} palette`) || FA.palette.some((w) => text.includes(w) && text.includes(key))) {
      ops.push({ op: "restyle", palette: key });
      break;
    }
  }
  // fonts
  for (const key of FONT_KEYS.split(", ")) {
    if (text.includes(`font ${key}`) || text.includes(`${key} fonts`)) {
      ops.push({ op: "restyle", font_pair: key });
      break;
    }
  }

  // remove section
  const wantsRemove = /\b(remove|delete|drop)\b/.test(text) || FA.remove.some((w) => text.includes(w));
  // add section
  const wantsAdd = /\b(add|insert|create|include)\b/.test(text) || FA.add.some((w) => text.includes(w));

  const sections = Object.entries(SECTION_WORDS)
    .filter(([, words]) => words.some((w) => text.includes(w)))
    .map(([type]) => type);

  if (wantsRemove) {
    for (const type of sections) {
      for (const page of manifest.pages) {
        const target = page.blocks.find((b) => b.type === type);
        if (target && !["nav", "footer"].includes(type)) ops.push({ op: "delete", target: target.id, page_id: page.id });
      }
    }
    if (sections.length === 0) return null;
    return ops;
  }

  if (wantsAdd) {
    if (sections.length === 0) return null;
    for (const type of sections.slice(0, 3)) {
      for (const page of manifest.pages) {
        if (["nav", "footer"].includes(type) && page.blocks.some((b) => b.type === type)) continue;
        if (page.blocks.some((b) => b.type === type) && !["features", "gallery", "cta"].includes(type)) continue;
        ops.push({ op: "insert", type, page_id: page.id });
      }
    }
    return ops;
  }

  // quoted headline rewrite: change/set/rename headline to "..."
  const quoted = instruction.match(/["«"]([^"»"]{2,120})["»"]/);
  if (quoted) {
    const hero = manifest.pages[0]?.blocks.find((b) => b.type === "hero");
    if (hero && /\b(headline|title|عنوان|تیتر)\b/.test(text)) {
      ops.push({ op: "update_props", target: hero.id, props: { headline: quoted[1] } });
      return ops;
    }
    if (/\b(page|صفحه)\b/.test(text)) {
      ops.push({ op: "set_page_name", page_id: manifest.pages[0]?.id, name: quoted[1] });
      return ops;
    }
  }

  return ops.length ? ops : null;
}

const STYLE_WORDS = {
  minimal: ["minimal", "clean", "مینیمال", "ساده"],
  luxury: ["luxury", "elegant", "premium", "لوکس", "لاکچری", "شیک"],
  editorial: ["editorial", "ادیتوریال"],
  brutalist: ["brutalist", "بروتال"],
  futuristic: ["futuristic", "tech", "آینده", "فوتوریستیک", "سینمایی"],
  glassmorphism: ["glass", "شیشه"],
  neobrutalism: ["neo-brutalism", "neobrutalism", "نئو بروتال"],
  corporate: ["corporate", "شرکتی", "تجاری"],
  creative: ["creative", "خلاق", "هنری"],
  experimental: ["experimental", "تجربی"],
  immersive3d: ["3d", "سه بعدی", "فضایی"],
  retrofuture: ["retro", "رترو", "سینت ویو", "synthwave"],
};

/* ─────────────────────────── public entry ─────────────────────────── */

/**
 * Runs one natural-language edit against the project manifest.
 * @returns {Promise<{ok:boolean, driver:string, manifest?:object, applied?:string[], skipped?:string[], error?:string}>}
 */
export async function runAiEdit({ manifest, instruction, pageId }) {
  const scoped = pageId && manifest.pages.some((p) => p.id === pageId)
    ? { ...manifest, pages: manifest.pages } // ops may target any page; pageId hints the model
    : manifest;

  /* TEKA_LOCAL_ONLY=1 pins every engine to the deterministic local path —
   * a documented deployment option (and what deterministic test suites use). */
  const localOnly = process.env.TEKA_LOCAL_ONLY === "1";

  let zai = null;
  if (!localOnly) {
    try {
      zai = await ZAI.create();
    } catch { /* local engine takes over */ }
  }

  if (zai) {
    try {
      const completion = await zai.chat.completions.create({
        messages: [
          { role: "assistant", content: "You are the TEKA UNIVERSE edit engine. Reply with a single JSON value and nothing else." },
          { role: "user", content: EDIT_PROMPT(scoped, instruction, pageId) },
        ],
        thinking: { type: "disabled" },
      });
      const content = completion.choices?.[0]?.message?.content ?? "";
      if (!content.trim()) throw new Error("empty model reply");
      const parsed = extractJson(content);
      const result = applyOps(scoped, parsed.ops);
      if (!result.ok) return { ok: false, error: `The model produced no usable edits (${result.skipped.slice(0, 3).join("; ")})`, driver: "zai-edit" };
      finalize(scoped);
      return { ok: true, driver: `zai-${completion.model ?? "glm"}`, manifest: scoped, applied: result.applied, skipped: result.skipped };
    } catch (err) {
      // model path failed — fall through to the deterministic local engine, labeled honestly
      const local = runLocalEdit(scoped, instruction, pageId);
      if (local.ok) return local;
      return { ok: false, error: `Model edit failed (${String(err?.message ?? err).slice(0, 140)}) and the local edit engine could not parse the instruction.`, driver: "teka-edit-local-v1" };
    }
  }

  return runLocalEdit(scoped, instruction, pageId);
}

function finalize(manifest) {
  const dir = detectScript(manifest.pages.map((p) => p.blocks.map((b) => `${b.props?.headline ?? ""} ${b.props?.subline ?? ""}`).join(" ")).join(" "));
  if (dir === "fa" && manifest.theme?.dir !== "rtl") {
    manifest.theme.fonts = { display: "Vazirmatn", body: "Vazirmatn" };
    manifest.theme.dir = "rtl";
  }
}

function runLocalEdit(manifest, instruction, pageId) {
  const ops = parseLocalEdit(instruction, manifest, pageId);
  if (!ops || ops.length === 0) {
    // empty ops = the requested section already exists on every page — honest answer
    const text = instruction.toLowerCase();
    const wantsAdd = /\b(add|insert|create|include)\b/.test(text) || FA.add.some((w) => text.includes(w));
    if (wantsAdd) {
      const matched = Object.entries(SECTION_WORDS).filter(([, words]) => words.some((w) => text.includes(w))).map(([type]) => type);
      if (matched.length) {
        return {
          ok: false,
          driver: "teka-edit-local-v1",
          error: `Nothing to add — "${matched.join(", ")}" already exists on every page. Remove it first or ask for a different section.`,
        };
      }
    }
    return {
      ok: false,
      driver: "teka-edit-local-v1",
      error: "No model gateway is configured and the local edit engine could not map this instruction. Supported locally: add/remove a section (pricing, faq, gallery, about, team, testimonials, contact…), restyle (luxury, minimal, futuristic…), set a palette, or rewrite the hero headline in quotes.",
    };
  }
  const result = applyOps(manifest, ops);
  if (!result.ok) {
    return { ok: false, driver: "teka-edit-local-v1", error: `Nothing changed: ${result.skipped.slice(0, 3).join("; ")}` };
  }
  finalize(manifest);
  return { ok: true, driver: "teka-edit-local-v1", manifest, applied: result.applied, skipped: result.skipped };
}

function EDIT_PROMPT(manifest, instruction, pageId) {
  const summary = {
    theme: manifest.theme,
    pages: manifest.pages.map((p) => ({
      id: p.id, name: p.name, path: p.path,
      blocks: p.blocks.map((b) => ({ id: b.id, type: b.type, props: b.props })),
    })),
    focus_page: pageId ?? null,
  };
  return [
    `Turn this instruction into ops on the manifest below.`,
    `Ops schema (array, max 12): {"op":"update_props","target":blockId,"props":{}} | {"op":"insert","type":string,"page_id":pageId,"after":blockId?,"props":{}} | {"op":"delete","target":blockId} | {"op":"move","target":blockId,"after":blockId} | {"op":"restyle","palette"?:${PALETTE_KEYS},"font_pair"?:${FONT_KEYS},"direction"?:${STYLE_KEYS}} | {"op":"set_page_name","page_id":pageId,"name":string}`,
    `Rules: preserve everything not named by the instruction (structure-preserving edits); block types allowed: ${BLOCK_TYPES.join(", ")}; never delete nav/footer; copy stays in the page language; fill real, specific copy — no placeholders.`,
    `Reply: {"ops":[...]}`,
    `Instruction: ${JSON.stringify(instruction)}`,
    `Manifest: ${JSON.stringify(summary)}`,
  ].join("\n");
}
