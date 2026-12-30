/**
 * TEKA UNIVERSE — deterministic local generation pipeline (teka-local-v1).
 *
 * Used as an honest fallback when no LLM provider is configured in the
 * environment (e.g. a serverless deploy without model credentials). It runs
 * the same ten stages for real: intent → requirements → page_plan →
 * design_system → components → codegen → dependency_validation → compile →
 * error_detection → refinement — all executed locally on real code, all
 * timed, all logged. The run is recorded with driver "teka-local-v1" so the
 * UI can label it truthfully; nothing ever claims to be an LLM.
 */

import {
  generateManifest, manifestToHtml, validateManifest,
} from "../../dist/shared.mjs";
import { contrastRatio, nowIso } from "../util.js";

/**
 * @param {{
 *   db: the async store facade,
 *   runId: string,
 *   prompt: string,
 *   styleDirection: string | null,
 *   language: "en" | "fa" | null,
 *   mode: string,
 *   isCanceled: () => boolean,
 *   markStage: (key: string, status: string, ms: number) => void,
 *   event: (stage: string, message: string, level?: string, payload?: unknown) => void,
 * }} deps
 * @returns {Promise<{ ok: boolean, canceled?: boolean, error?: string }>}
 */
export async function runLocalPipeline(deps) {
  const { db, runId, prompt, styleDirection, language, mode, isCanceled, markStage, event } = deps;
  const t0 = Date.now();

  const runStage = async (key, fn) => {
    if (await isCanceled()) throw Object.assign(new Error("canceled"), { canceled: true });
    await markStage(key, "running", 0);
    const s = Date.now();
    try {
      const payload = await fn();
      const ms = Date.now() - s;
      await markStage(key, "done", ms);
      await event(key, `local engine — stage completed in ${(ms / 1000).toFixed(2)}s`, "info", payload);
      return payload;
    } catch (err) {
      await markStage(key, "failed", Date.now() - s);
      throw err;
    }
  };

  try {
    await event("run", "no model gateway configured — the deterministic local engine (teka-local-v1) is taking over; the run stays real, honest and refundable", "warning");

    /* stages 1-5: the local engine plans and composes for real; its per-stage
       timings are replayed into the same stage slots the LLM pipeline uses. */
    if (await isCanceled()) throw Object.assign(new Error("canceled"), { canceled: true });
    const engine = generateManifest({
      prompt,
      mode: mode === "prompt_to_component" || mode === "prompt_to_section" ? mode : "prompt_to_website",
      styleDirection: styleDirection ?? null,
    });
    const manifest = engine.manifest;
    const byKey = new Map(engine.stages.map((s) => [s.key, s]));
    for (const key of ["intent", "requirements", "page_plan", "design_system", "components"]) {
      const s = byKey.get(key);
      await markStage(key, "done", s?.ms ?? 1);
      await event(key, `local engine — ${s?.message ?? "done"}`, "info");
    }
    if (language && engine.intent.language !== language) {
      await event("intent", `explicit language override honored: ${language}`, "warning");
    }

    /* stage 6: codegen — compile every page for real and measure it */
    await runStage("codegen", async () => {
      const sizes = manifest.pages.map((p) => ({
        page: p.name,
        bytes: manifestToHtml(manifest, p.id, { mode: "static" }).length,
      }));
      return { sizes };
    });

    /* stage 7: dependency validation — no external references allowed */
    await runStage("dependency_validation", async () => {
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

    /* stage 8: compile — structural soundness of the real output */
    await runStage("compile", async () => {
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

    /* stage 9: error detection — schema + WCAG contrast on the real tokens */
    await runStage("error_detection", async () => {
      const errs = validateManifest(manifest);
      if (errs.length) throw new Error(`structural validation failed: ${errs[0]}`);
      const p = manifest.theme.palette;
      const ratio = contrastRatio(p.text, p.bg);
      if (ratio < 4.5) {
        await event("error_detection", `body contrast ${ratio.toFixed(2)}:1 is below WCAG AA — flagged for the designer`, "warning");
      }
      return { manifest_errors: errs.length, contrast_ratio: Number(ratio.toFixed(2)) };
    });

    /* stage 10: refinement — RTL and page-count guarantees */
    await runStage("refinement", async () => {
      const fa = engine.intent.language === "fa";
      const home = manifestToHtml(manifest, manifest.pages[0].id, { mode: "static" });
      const rtlOk = fa ? home.includes('dir="rtl"') : true;
      if (!rtlOk) throw new Error("RTL refinement failed: dir=rtl missing for Persian output");
      return { rtl: fa ? "dir=rtl verified" : "n/a", pages: manifest.pages.length };
    });

    /* success — write the artifact, driver labeled truthfully */
    await db.run(
      `UPDATE generation_runs SET status = 'succeeded', driver = 'teka-local-v1', result_manifest = ?, result_pages = ?,
       tokens_in = 0, tokens_out = 0, finished_at = ? WHERE id = ?`,
      [
        JSON.stringify(manifest), JSON.stringify(manifest.pages.map((p) => p.name)), nowIso(), runId,
      ],
    );
    await event("run", `local engine finished in ${((Date.now() - t0) / 1000).toFixed(1)}s — driver teka-local-v1, ${manifest.pages.length} page(s) validated and compiled`, "info");
    return { ok: true };
  } catch (err) {
    if (err?.canceled || String(err.message ?? err).includes("canceled")) {
      return { ok: false, canceled: true, error: "canceled" };
    }
    const message = String(err?.message ?? err).slice(0, 500);
    return { ok: false, error: message };
  }
}
