/**
 * TEKA UNIVERSE — AI Gateway (Node runtime).
 *
 * Principle: never fabricate a successful generation. Every run either produces
 * a structurally validated manifest + compiled HTML, or fails honestly with an
 * actionable error and an automatic credit refund. All LLM stages call the real
 * model through z-ai-web-dev-sdk; deterministic stages (codegen, validation,
 * compile, error detection, refinement) are real code operating on real output.
 *
 * Pipeline stages (mirrors docs/AI-ORCHESTRATION.md):
 *   intent → requirements → page_plan → design_system → components →
 *   codegen → dependency_validation → compile → error_detection → refinement
 */

import ZAI from "z-ai-web-dev-sdk";
import {
  BLOCK_LIBRARY, validateManifest, manifestToHtml, STYLE_DIRECTIONS, PALETTES,
  FONT_PAIRS, OPTIONAL_BLOCKS,
} from "../../dist/shared.mjs";
import { contrastRatio, detectScript, extractJson, nowIso } from "../util.js";
import { runLocalPipeline } from "./local.js";
import { providerConfig, withProviderTimeout } from "./providers.js";

const STAGE_KEYS = [
  "intent", "requirements", "page_plan", "design_system", "components",
  "codegen", "dependency_validation", "compile", "error_detection", "refinement",
];

const OPTIONAL_LIST = OPTIONAL_BLOCKS.join(", ");
const BLOCK_TYPES = BLOCK_LIBRARY.map((b) => b.type).join(", ");
const PALETTE_KEYS = Object.keys(PALETTES).join(", ");
const FONT_KEYS = Object.keys(FONT_PAIRS).join(", ");
const STYLE_KEYS = Object.keys(STYLE_DIRECTIONS).join(", ");

/** block prop contracts — the concrete default shapes the model must fill. */
const BLOCK_CONTRACTS = BLOCK_LIBRARY
  .map((b) => `- "${b.type}": ${JSON.stringify(b.defaultProps())}`)
  .join("\n");

const SYSTEM = "You are the TEKA UNIVERSE generation engine — an expert web architect, designer and copywriter. You always reply with a single valid JSON value and nothing else: no markdown fences, no commentary.";

/* ─────────────────────────── run bookkeeping ─────────────────────────── */

class Gateway {
  constructor(db, runId, { styleDirection, language, mode, prompt, referenceImage = null }) {
    this.db = db;
    this.runId = runId;
    this.styleDirection = styleDirection;
    this.language = language;
    this.mode = mode;
    this.prompt = prompt;
    this.referenceImage = referenceImage;
    this.requiresVision = mode === "screenshot_to_website" && Boolean(referenceImage);
    this.tokensIn = 0;
    this.tokensOut = 0;
    this.modelName = null;
    this.stages = STAGE_KEYS.map((key) => ({ key, status: "pending", ms: 0 }));
    this.zai = null;
    this.aborted = false;
    this.provider = providerConfig(); // §3D — resolved from configuration, never hardcoded
  }

  /* DB accessors */
  async isCanceled() {
    const row = await this.db.get("SELECT status FROM generation_runs WHERE id = ?", [this.runId]);
    return row?.status === "canceled";
  }

  async markStage(key, status, ms) {
    const stage = this.stages.find((s) => s.key === key);
    if (stage) { stage.status = status; stage.ms = ms; }
    await this.db.run("UPDATE generation_runs SET stages = ? WHERE id = ?", [JSON.stringify(this.stages), this.runId]);
  }

  async event(stage, message, level = "info", payload = null) {
    await this.db.run(
      "INSERT INTO generation_events (run_id, stage, message, level, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [this.runId, stage, message, level, payload ? JSON.stringify(payload) : null, nowIso()],
    );
  }

  async llmJson(stage, userPrompt, validate, { maxAttempts, vision = false } = {}) {
    if (!this.zai) {
      try {
        this.zai = await ZAI.create();
      } catch (err) {
        const unreachable = new Error("AI provider unreachable in this environment — no model gateway config found.");
        unreachable.providerUnreachable = true;
        throw unreachable;
      }
    }
    const attempts = maxAttempts ?? this.provider.maxAttempts;
    let lastError = null;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      if (await this.isCanceled()) throw new Error("canceled");
      const t0 = Date.now();
      try {
        const messages = vision && this.referenceImage
          ? [{
              role: "user",
              content: [
                { type: "text", text: userPrompt },
                { type: "image_url", image_url: { url: this.referenceImage } },
              ],
            }]
          : [
              { role: "assistant", content: SYSTEM },
              { role: "user", content: userPrompt },
            ];
        const call = vision
          ? () => this.zai.chat.completions.createVision({ messages, thinking: { type: "disabled" } })
          : () => this.zai.chat.completions.create({ messages, thinking: { type: "disabled" } });
        const completion = await withProviderTimeout(call, this.provider.timeoutMs, stage);
        const content = completion.choices?.[0]?.message?.content ?? "";
        if (!content.trim()) throw new Error("empty model reply");
        this.modelName = completion.model ?? this.modelName;
        const usage = completion.usage;
        this.tokensIn += usage?.prompt_tokens ?? Math.ceil(JSON.stringify(userPrompt).length / 4);
        this.tokensOut += usage?.completion_tokens ?? Math.ceil(content.length / 4);
        const parsed = extractJson(content);
        const problem = validate(parsed);
        if (problem) throw new Error(`schema violation: ${problem}`);
        await this.event(stage, `model reply validated (${Math.round((Date.now() - t0) / 100) / 10}s${attempt > 1 ? `, attempt ${attempt}` : ""})`, "info", {
          tokens_in: usage?.prompt_tokens ?? null, tokens_out: usage?.completion_tokens ?? null,
        });
        return parsed;
      } catch (err) {
        lastError = err;
        if (String(err.message ?? err).includes("canceled")) throw err;
        await this.event(stage, `attempt ${attempt} rejected: ${String(err.message ?? err).slice(0, 180)}`, "warning");
      }
    }
    throw new Error(`${stage}: model output failed validation after ${attempts} attempts — ${String(lastError?.message ?? lastError).slice(0, 200)}`);
  }

  /* ─────────────────────────── stage: intent ─────────────────────────── */
  async stageIntent() {
    const script = detectScript(this.prompt);
    const visionNote = this.requiresVision
      ? "\nA reference screenshot is attached — derive the industry, tone and audience from what the image actually shows (layout kind, palette, industry cues) and keep the classification faithful to it."
      : "";
    const out = await this.llmJson("intent",
      `Classify this website brief. Reply with JSON: {"language":"en|fa","industry":"saas|restaurant|portfolio|agency|shop|education|medical|realestate|fitness|music|news|personal","brand":string|null,"audience":string,"tone":string}${visionNote}\nBrief: ${JSON.stringify(this.prompt)}`,
      (v) => {
        if (!v || typeof v !== "object") return "not an object";
        if (v.language !== "en" && v.language !== "fa") return "language must be en|fa";
        if (typeof v.industry !== "string") return "industry missing";
        return null;
      },
      { vision: this.requiresVision });
    // script detection is deterministic ground truth — the model never overrides it
    if (out.language !== script) {
      await this.event("intent", `model said "${out.language}" but the script classifier detected "${script}" — using script evidence`, "warning");
      out.language = script;
    }
    if (this.language && this.language !== out.language) {
      await this.event("intent", `explicit language override honored: ${this.language}`, "warning");
      out.language = this.language;
    }
    this.language = out.language;
    return out;
  }

  /* ─────────────────────────── stage: requirements ─────────────────────────── */
  async stageRequirements(intent) {
    const INDUSTRIES = "saas|restaurant|portfolio|agency|shop|education|medical|realestate|fitness|music|news|personal";
    return this.llmJson("requirements",
      `Extract structured requirements for a website build. Allowed optional sections: ${OPTIONAL_LIST}.\nReply with JSON: {"brand":string,"industry":string (one of ${INDUSTRIES}),"tone":string,"sections":string[],"pages_wishlist":string[],"notes":string}\nBrand must be a concrete name (invent a fitting one only when the brief has none). Sections must be a subset of [${OPTIONAL_LIST}] chosen from the brief.\nBrief: ${JSON.stringify(this.prompt)}\nIntent: ${JSON.stringify(intent)}`,
      (v) => {
        if (!v || typeof v !== "object") return "not an object";
        if (typeof v.brand !== "string" || !v.brand.trim()) return "brand missing";
        if (!Array.isArray(v.sections)) return "sections must be an array";
        const bad = v.sections.filter((s) => !OPTIONAL_BLOCKS.includes(s));
        if (bad.length) return `unknown sections: ${bad.join(", ")}`;
        return null;
      });
  }

  /* ─────────────────────────── stage: page_plan ─────────────────────────── */
  async stagePagePlan(requirements) {
    return this.llmJson("page_plan",
      `Plan the sitemap and section order. Block types allowed: ${BLOCK_TYPES}.\nRules: first page is "Home" at path "/"; every page that is meant for navigation includes a "nav" block; the last page of the site closes with a "footer"; 1-4 pages total; each page 4-9 blocks; use the requested sections [${requirements.sections.join(", ") || "none"}] where sensible.\nReply with JSON: {"pages":[{"name":string,"path":string,"blocks":string[]}]}\nBrand: ${requirements.brand}. Industry: ${requirements.industry}.`,
      (v) => {
        if (!v || !Array.isArray(v.pages) || v.pages.length === 0) return "pages missing";
        for (const p of v.pages) {
          if (typeof p.name !== "string" || typeof p.path !== "string") return "page missing name/path";
          if (!Array.isArray(p.blocks) || p.blocks.length === 0) return "page has no blocks";
          const bad = p.blocks.filter((b) => !BLOCK_LIBRARY.some((x) => x.type === b));
          if (bad.length) return `unknown block types: ${bad.join(", ")}`;
        }
        const all = v.pages.flatMap((p) => p.blocks);
        if (!all.includes("footer")) return "no footer block anywhere";
        return null;
      });
  }

  /* ─────────────────────────── stage: design_system ─────────────────────────── */
  async stageDesignSystem(requirements) {
    const direction = this.styleDirection ?? null;
    const userConstrained = direction !== null;
    const out = await this.llmJson("design_system",
      `Choose the design system from the token registry — never invent values.\nStyle directions: ${STYLE_KEYS}\nPalettes: ${PALETTE_KEYS}\nFont pairs: ${FONT_KEYS}\n${userConstrained ? `The user explicitly chose style_direction "${direction}" — use exactly that.` : "Pick the style_direction that best fits the brief."}\nReply with JSON: {"style_direction":string,"palette":string,"font_pair":string}\nBrief: ${JSON.stringify(this.prompt)}\nRequirements: ${JSON.stringify({ brand: requirements.brand, industry: requirements.industry, tone: requirements.tone })}`,
      (v) => {
        if (!v || typeof v !== "object") return "not an object";
        const dir = userConstrained ? direction : v.style_direction;
        if (!STYLE_DIRECTIONS[dir]) return `unknown style_direction ${v.style_direction}`;
        if (!PALETTES[v.palette]) return `unknown palette ${v.palette}`;
        if (userConstrained && !STYLE_DIRECTIONS[dir]) return "direction invalid";
        if (!FONT_PAIRS[v.font_pair]) return `unknown font_pair ${v.font_pair}`;
        return null;
      });
    const dir = userConstrained ? direction : out.style_direction;
    const theme = {
      direction: dir,
      palette: PALETTES[out.palette],
      fonts: FONT_PAIRS[out.font_pair],
      radius: STYLE_DIRECTIONS[dir].radius,
      mode: PALETTES[out.palette].mode,
      dir: this.language === "fa" ? "rtl" : "ltr",
    };
    if (this.language === "fa") theme.fonts = { display: "Vazirmatn", body: "Vazirmatn" };
    await this.event("design_system", `tokens locked: ${dir} / ${out.palette} / ${out.font_pair}${this.language === "fa" ? " / Vazirmatn (RTL)" : ""}`);
    return { theme, choices: out };
  }

  /* ─────────────────────────── stage: components ─────────────────────────── */
  async stageComponents(requirements, plan, design) {
    const manifest = await this.llmJson("components",
      `Build the full site manifest as JSON. Fill every block with REAL, specific copy — concrete numbers, real-sounding feature names, zero lorem ipsum, no placeholder text. Language: ${this.language === "fa" ? "Persian (فارسی) — natural, idiomatic copy" : "English"}.\n\nManifest shape: {"version":1,"theme":{"direction":${JSON.stringify(design.theme.direction)},"palette":the object given below,"fonts":the object given below,"radius":number,"mode":"${design.theme.mode}","dir":"${design.theme.dir}"},"pages":[{...plan pages, in order, each {"id":string,"name":string,"path":string,"blocks":[{"id":string,"type":string,"props":object,"styles":{"paddingY":number}}]}}],"assets":[]}\n\nBlock id convention: unique strings like "bl_hero1". Block props must match these contracts (extra keys allowed, but every shown key must exist with a filled value):\n${BLOCK_CONTRACTS}\n\nUse exactly this theme: ${JSON.stringify({ palette: design.theme.palette, fonts: design.theme.fonts })} and exactly this page plan: ${JSON.stringify(plan.pages)}.\nBrand: ${requirements.brand}. Tone: ${requirements.tone}. Industry: ${requirements.industry}.\nNo external image URLs — blocks carry text only; the renderer handles visuals.`,
      (v) => {
        if (!v || typeof v !== "object") return "not an object";
        if (v.version !== 1) return "version must be 1";
        if (!Array.isArray(v.pages)) return "pages missing";
        return null;
      });
    const { manifest: normalized, warnings } = normalizeManifest(manifest, design.theme, plan);
    for (const w of warnings.slice(0, 10)) await this.event("components", `auto-repair: ${w}`, "warning");
    return normalized;
  }

  /* ─────────────────────────── run orchestration ─────────────────────────── */
  async run() {
    const t0 = Date.now();
    try {
      /* TEKA_LOCAL_ONLY=1 pins the run to the deterministic local engine —
         a documented deployment option, labeled honestly on the run. */
      if (process.env.TEKA_LOCAL_ONLY === "1") {
        const local = await runLocalPipeline({
          db: this.db, runId: this.runId, prompt: this.prompt,
          styleDirection: this.styleDirection, language: this.language, mode: this.mode,
          isCanceled: () => this.isCanceled(),
          markStage: (key, status, ms) => this.markStage(key, status, ms),
          event: (stage, message, level, payload) => this.event(stage, message, level, payload),
        });
        if (local.ok) return { ok: true, driver: "teka-local-v1" };
        throw new Error(local.error ?? "local pipeline failed");
      }

      await this.event("provider", `provider ${this.provider.id} · timeout ${this.provider.timeoutMs}ms · max attempts ${this.provider.maxAttempts}${this.provider.model ? ` · model override requested: ${this.provider.model}` : ""}`);

      const intent = await this.runStage("intent", () => this.stageIntent());
      await this.runStage("requirements", async () => {
        this.requirements = await this.stageRequirements(intent);
        return null;
      });
      await this.runStage("page_plan", async () => {
        this.plan = await this.stagePagePlan(this.requirements);
        return null;
      });
      await this.runStage("design_system", async () => {
        this.design = await this.stageDesignSystem(this.requirements);
        return null;
      });
      let manifest;
      await this.runStage("components", async () => {
        manifest = await this.stageComponents(this.requirements, this.plan, this.design);
        return null;
      });

      await this.runStage("codegen", async () => {
        const sizes = manifest.pages.map((p) => {
          const html = manifestToHtml(manifest, p.id, { mode: "static" });
          return { page: p.name, bytes: html.length };
        });
        return { sizes };
      });

      await this.runStage("dependency_validation", async () => {
        for (const page of manifest.pages) {
          const html = manifestToHtml(manifest, page.id, { mode: "static" });
          /* Trusted font hosts only: Google Fonts, plus jsDelivr for the
             self-hosted Persian faces (Estedad/Shabnam/Vazirmatn) — and even
             there only .woff2 files, never scripts or images. */
          const externals = [...html.matchAll(/(?:src|href)\s*=\s*["']https?:\/\/([^/"' ]+)([^"' ]*)/gi)]
            .map((m) => ({ host: m[1], path: m[2] }))
            .filter(({ host, path }) => {
              if (/^(fonts\.googleapis\.com|fonts\.gstatic\.com)$/.test(host)) return false;
              if (host === "cdn.jsdelivr.net" && /\.woff2$/i.test(path)) return false;
              return true;
            })
            .map(({ host }) => host);
          if (externals.length) {
            throw new Error(`external references are not allowed in generated sites: ${[...new Set(externals)].join(", ")}`);
          }
          const scripts = [...html.matchAll(/<script[^>]*src=/gi)].length;
          if (scripts > 0) throw new Error("external <script src> found — generated sites must be self-contained");
        }
        return { external_refs: 0 };
      });

      await this.runStage("compile", async () => {
        const pages = manifest.pages.map((p) => {
          const html = manifestToHtml(manifest, p.id, { mode: "static" });
          const open = (html.match(/<section/g) ?? []).length;
          const close = (html.match(/<\/section>/g) ?? []).length;
          if (open !== close) throw new Error(`unbalanced <section> tags on page "${p.name}" (${open} open / ${close} close)`);
          if (!/<\/html>\s*$/i.test(html.trim())) throw new Error(`page "${p.name}" did not compile to a complete document`);
          return { name: p.name, path: p.path, bytes: html.length };
        });
        return { pages };
      });

      await this.runStage("error_detection", async () => {
        const errs = validateManifest(manifest);
        if (errs.length) throw new Error(`structural validation failed: ${errs[0]}`);
        const p = manifest.theme.palette;
        const ratio = contrastRatio(p.text, p.bg);
        if (ratio < 4.5) {
          this.event("error_detection", `body contrast ${ratio.toFixed(2)}:1 is below WCAG AA — flagged for the designer`, "warning");
        }
        return { manifest_errors: errs.length, contrast_ratio: Number(ratio.toFixed(2)) };
      });

      await this.runStage("refinement", async () => {
        const home = manifestToHtml(manifest, manifest.pages[0].id, { mode: "static" });
        const rtlOk = this.language === "fa" ? home.includes('dir="rtl"') : true;
        if (!rtlOk) throw new Error("RTL refinement failed: dir=rtl missing for Persian output");
        return { rtl: this.language === "fa" ? "dir=rtl verified" : "n/a", pages: manifest.pages.length };
      });

      // success — write the artifact
      const driver = this.modelName ? `zai-${this.modelName}` : "zai-glm";
      await this.db.run(
        `UPDATE generation_runs SET status = 'succeeded', driver = ?, result_manifest = ?, result_pages = ?,
         tokens_in = ?, tokens_out = ?, finished_at = ? WHERE id = ?`,
        [
          driver, JSON.stringify(manifest), JSON.stringify(manifest.pages.map((p) => p.name)),
          this.tokensIn, this.tokensOut, nowIso(), this.runId,
        ],
      );
      await this.event("run", `run succeeded in ${((Date.now() - t0) / 1000).toFixed(1)}s — driver ${driver}, ${this.tokensIn} in / ${this.tokensOut} out tokens`, "info");
      return { ok: true };
    } catch (err) {
      /* honest degradation: with no model gateway configured, the deterministic
         local engine runs the very same ten stages for real instead of failing.
         The vision mode is the exception — a screenshot cannot be read without
         a model, so the run fails honestly and the credits refund. */
      if (err?.providerUnreachable && this.requiresVision) {
        const message = "The screenshot needs a vision model, but no model gateway is configured in this environment. Credits were refunded — retry once a vision provider is reachable.";
        const canceled = await this.isCanceled();
        if (!canceled) {
          await this.db.run(
            "UPDATE generation_runs SET status = 'failed', error = ?, finished_at = ? WHERE id = ?",
            [message.slice(0, 500), nowIso(), this.runId],
          );
          await this.event("run", message, "error");
        }
        return { ok: false, canceled, error: message };
      }
      if (err?.providerUnreachable) {
        this.stages = STAGE_KEYS.map((key) => ({ key, status: "pending", ms: 0 }));
        await this.db.run("UPDATE generation_runs SET stages = ? WHERE id = ?", [JSON.stringify(this.stages), this.runId]);
        const local = await runLocalPipeline({
          db: this.db, runId: this.runId, prompt: this.prompt,
          styleDirection: this.styleDirection, language: this.language, mode: this.mode,
          isCanceled: () => this.isCanceled(),
          markStage: (key, status, ms) => this.markStage(key, status, ms),
          event: (stage, message, level, payload) => this.event(stage, message, level, payload),
        });
        if (local.ok) return { ok: true, driver: "teka-local-v1" };
        err = new Error(local.error ?? "local pipeline failed");
      }
      const canceled = await this.isCanceled();
      const message = String(err?.message ?? err).slice(0, 500);
      if (!canceled) {
        await this.db.run(
          "UPDATE generation_runs SET status = 'failed', error = ?, finished_at = ? WHERE id = ?",
          [message, nowIso(), this.runId],
        );
        await this.event("run", `run failed: ${message}`, "error");
      }
      return { ok: false, canceled, error: message };
    }
  }

  async runStage(key, fn) {
    if (await this.isCanceled()) throw new Error("canceled");
    await this.markStage(key, "running", 0);
    const t0 = Date.now();
    try {
      const payload = await fn();
      const ms = Date.now() - t0;
      await this.markStage(key, "done", ms);
      await this.event(key, `stage completed in ${(ms / 1000).toFixed(1)}s`, "info", payload);
      return payload;
    } catch (err) {
      await this.markStage(key, "failed", Date.now() - t0);
      throw err;
    }
  }
}

/** Repairs + validates the model manifest: injects the locked theme, fixes ids, prunes junk. */
function normalizeManifest(raw, theme, plan) {
  const warnings = [];
  const ids = new Set();
  let counter = 0;
  const nextId = (type) => `bl_${type}_${(++counter).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

  const plannedNames = plan.pages.map((p) => p.name.toLowerCase());
  let pages = Array.isArray(raw.pages) ? raw.pages : [];
  pages = pages.filter((p) => p && Array.isArray(p.blocks) && p.blocks.length > 0);
  if (pages.length === 0) throw new Error("components stage produced no usable pages");

  pages = pages.map((page, i) => {
    const planned = plan.pages[Math.min(i, plan.pages.length - 1)];
    const blocks = page.blocks
      .filter((b) => b && BLOCK_LIBRARY.some((x) => x.type === b.type))
      .map((b) => {
        let id = typeof b.id === "string" && b.id && !ids.has(b.id) ? b.id : null;
        if (!id) { warnings.push(`regenerated block id for ${b.type}`); id = nextId(b.type); }
        ids.add(id);
        return {
          id,
          type: b.type,
          props: typeof b.props === "object" && b.props ? b.props : {},
          styles: typeof b.styles === "object" && b.styles ? b.styles : { paddingY: b.type === "hero" ? 96 : 72 },
        };
      });
    if (blocks.length === 0) warnings.push(`page "${page.name}" had no valid blocks and was dropped`);
    return {
      id: typeof page.id === "string" && page.id ? page.id : `pg_${(planned?.name ?? "page").toLowerCase().replace(/[^a-z0-9]/g, "")}_${Math.random().toString(36).slice(2, 6)}`,
      name: typeof page.name === "string" && page.name ? page.name : planned?.name ?? `Page ${i + 1}`,
      path: typeof page.path === "string" && page.path ? page.path : planned?.path ?? "/",
      blocks,
    };
  }).filter((p) => p.blocks.length > 0);

  if (!plannedNames.includes("home") && pages[0]) { pages[0].path = "/"; pages[0].name = pages[0].name || "Home"; }

  const manifest = {
    version: 1,
    theme,
    pages,
    assets: Array.isArray(raw.assets) ? raw.assets.filter((a) => a && typeof a.dataUrl === "string").slice(0, 20) : [],
  };
  const errs = validateManifest(manifest);
  if (errs.length) throw new Error(`normalized manifest still invalid: ${errs[0]}`);
  return { manifest, warnings };
}

export { Gateway, STAGE_KEYS };
