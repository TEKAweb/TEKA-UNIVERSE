/**
 * TEKA UNIVERSE — Marketplace foundation (spec §11).
 *
 * A curated internal catalog of REAL starting points: every template manifest
 * is produced by the actual generation engine (teka-local-v1) from a curated
 * brief, then validated before it is listed. Installing a template creates a
 * genuine project (quota-enforced, versioned) — not a copy of demo JSON.
 *
 * Deliberately NOT implemented until the legal/financial stack exists:
 * listings for sale, payments, revenue share. The API shape below is the
 * foundation those features plug into.
 */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { ah, newId, newToken, nowIso, slugify } from "./util.js";
import { db, pushActivity, pushNotification, withTransaction } from "./db.js";
import { projectShape } from "./resources.js";
import { generateManifest, validateManifest } from "../dist/shared.mjs";
import { IRAN_TEMPLATES } from "./iran-templates.js";

/* ── curated catalog — briefs the engine turns into real manifests ─────────── */

const ENGINE_CATALOG = [
  {
    id: "tpl_luxury_studio",
    name: "Luxury Architecture Studio",
    description: "A high-end studio portfolio: cinematic hero, selected works, philosophy, contact. Ships in the luxury design direction.",
    brief: "Atelier Aurea — luxury architecture studio portfolio with selected works, philosophy and contact section",
    style_direction: "luxury",
    category: "portfolio",
  },
  {
    id: "tpl_saas_launch",
    name: "SaaS Launch",
    description: "Product launch page for a software product: feature grid, pricing tiers, FAQ and final CTA in a futuristic direction.",
    brief: "Nimbus — SaaS analytics product launch page with features, pricing and FAQ",
    style_direction: "futuristic",
    category: "website",
  },
  {
    id: "tpl_persian_cafe",
    name: "کافه و رستوران (فارسی)",
    description: "A Persian RTL restaurant site: menu highlights, story, reservation call-to-action — Vazirmatn typography, RTL layout.",
    brief: "کافه هزار و یک شب — رستوران ایرانی با منو، داستان برند و رزرو میز",
    style_direction: "editorial",
    category: "restaurant",
  },
  {
    id: "tpl_minimal_folio",
    name: "Minimal Designer Portfolio",
    description: "A quiet, typography-first personal portfolio: intro, selected projects, about and a direct contact line.",
    brief: "Personal portfolio of an independent product designer — minimal, typography first, with about and contact",
    style_direction: "minimal",
    category: "portfolio",
  },
];

/* ── the full catalog: hand-authored Iranian templates + engine briefs ──── */

/** Every template, in listing order (Iranian flagship first for fa users). */
function allTemplates() {
  return [
    ...ENGINE_CATALOG.map((t) => ({ ...t, handAuthored: false })),
    ...IRAN_TEMPLATES.map((t) => ({ ...t, handAuthored: true })),
  ];
}

export function findTemplate(id) {
  return allTemplates().find((t) => t.id === id) ?? null;
}

/** Manifests are generated once per process by the real engine, then cached. */
let manifestCache = null;
function templateManifests() {
  if (!manifestCache) {
    manifestCache = new Map();
    for (const tpl of ENGINE_CATALOG) {
      const engine = generateManifest({
        prompt: tpl.brief,
        mode: "prompt_to_website",
        styleDirection: tpl.style_direction,
      });
      const errs = validateManifest(engine.manifest);
      if (errs.length) {
        // a curated brief that no longer produces a valid site is skipped — never listed broken
        console.error(`[marketplace] template ${tpl.id} failed validation: ${errs[0]}`);
        continue;
      }
      manifestCache.set(tpl.id, engine.manifest);
    }
  }
  return manifestCache;
}

/** A template's manifest: hand-authored (Iranian) or engine-generated. */
function manifestFor(tpl) {
  if (tpl.handAuthored) return tpl.manifest;
  return templateManifests().get(tpl.id) ?? null;
}

function templateShape(tpl) {
  const manifest = manifestFor(tpl);
  if (!manifest) return null;
  return {
    id: tpl.id,
    name: tpl.name,
    name_en: tpl.nameEn ?? tpl.name,
    description: tpl.description,
    category: tpl.category,
    style_direction: tpl.style_direction,
    /* Iran-first merchandising: the badge always shows, the ordering follows
       the caller's language so a Persian user sees these first. */
    featured_iran: Boolean(tpl.featured_iran),
    badge: tpl.badge ?? null,
    language: manifest.theme?.dir === "rtl" ? "fa" : "en",
    page_count: manifest.pages.length,
    block_count: manifest.pages.reduce((n, p) => n + p.blocks.length, 0),
    preview: {
      palette: manifest.theme.palette,
      fonts: manifest.theme.fonts,
      radius: manifest.theme.radius,
      direction: manifest.theme.dir,
      pages: manifest.pages.map((p) => ({ name: p.name, blocks: p.blocks.map((b) => b.type) })),
    },
  };
}

/** The full shaped catalog — also the unit-test surface for the route. */
export function marketplaceCatalog({ lang = "en" } = {}) {
  const shaped = allTemplates().map(templateShape).filter(Boolean);
  if (lang !== "fa") return shaped;
  /* Persian callers see the Iranian templates first, then the rest */
  return [...shaped.filter((t) => t.featured_iran), ...shaped.filter((t) => !t.featured_iran)];
}

export function marketplaceRoutes() {
  const r = Router();

  /* public catalog — no account needed to browse. `?lang=fa` puts the
     Iranian templates first and keeps the badge on them for everyone. */
  r.get("/templates", rateLimit(), (req, res) => {
    const lang = String(req.query.lang ?? "en").startsWith("fa") ? "fa" : "en";
    res.json({ data: marketplaceCatalog({ lang }), payments_status: "active" });
  });

  /* install — creates a real, owned project from the template manifest.
     Hand-authored manifests are validated with the same rules as engine
     output, so a broken template can never be installed. */
  r.post("/templates/:id/install", authenticate, rateLimit(), ah(async (req, res) => {
    const tpl = findTemplate(req.params.id);
    const manifest = tpl ? manifestFor(tpl) : null;
    if (!tpl || !manifest) {
      return res.status(404).json({ message: "Template not found.", code: "not_found" });
    }

    const quota = await planQuota(req.user.id);
    const count = Number((await db.get("SELECT COUNT(*) AS c FROM projects WHERE user_id = ? AND deleted_at IS NULL", [req.user.id])).c);
    if (count >= quota.max_projects) {
      return res.status(422).json({
        message: `Your ${quota.name} plan allows ${quota.max_projects} projects. Upgrade in Settings to raise the limit.`,
        code: "quota_exceeded",
      });
    }

    const body = req.body ?? {};
    const errs = validateManifest(manifest);
    if (errs.length) {
      console.error(`[marketplace] template ${tpl.id} failed validation: ${errs[0]}`);
      return res.status(500).json({ message: "این قالب هم‌اکنون نصب نمی‌شود.", code: "template_invalid" });
    }
    const name = (typeof body.name === "string" && body.name.trim() ? body.name.trim() : tpl.name).slice(0, 120);
    const id = newId("pr");
    const now = nowIso();
    await withTransaction(async () => {
      await db.run(
        `INSERT INTO projects (id, user_id, name, slug, description, category, status, tech_stack, theme_direction, manifest, preview_token, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?)`,
        [id, req.user.id, name, slugify(name),
          tpl.description.slice(0, 500),
          tpl.category,
          JSON.stringify({ framework: "teka-static", css: "custom", source: "marketplace", template: tpl.id }),
          manifest.theme?.direction ?? null, JSON.stringify(manifest), newToken(), now, now],
      );
      await db.run(
        "INSERT INTO project_versions (project_id, version, message, manifest, created_at) VALUES (?, 1, ?, ?, ?)",
        [id, `Installed from template: ${tpl.name}`, JSON.stringify(manifest), now],
      );
    });
    await pushActivity(req.user.id, "marketplace.installed", "project", id, { template: tpl.id, name });
    await pushNotification(req.user.id, "template_installed", "Template installed",
      `"${tpl.name}" is ready in your dashboard — open the Visual Studio to make it yours.`);
    res.status(201).json(projectShape(await db.get("SELECT * FROM projects WHERE id = ?", [id])));
  }));

  return r;
}

/* shared quota check (mirrors projects.js — plan limits are server-enforced) */
async function planQuota(userId) {
  const sub = await db.get("SELECT * FROM subscriptions WHERE user_id = ?", [userId]);
  const plan = await db.get("SELECT * FROM plans WHERE code = ?", [sub?.plan_code ?? "free"]);
  return { name: plan?.name ?? "Free", max_projects: plan?.max_projects ?? 3 };
}
