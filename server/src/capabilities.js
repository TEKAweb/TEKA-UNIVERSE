/**
 * TEKA UNIVERSE — project capability manifest (spec §4).
 *
 * Generating an interface is not the same as implementing a backend. This
 * module inspects a real manifest and records what that product GENUINELY
 * supports — every backend capability is honestly `false` until the platform
 * actually ships it. Nothing aspirational, nothing faked.
 *
 * The manifest is recomputed from the live manifest on every API read, so it
 * can never drift from the project's actual state.
 */

import { detectScript } from "./util.js";

/**
 * @param {object} manifest a TEKA site manifest (validated shape assumed)
 * @returns {object} capability record in the documented snake_case contract
 */
export function computeCapabilities(manifest) {
  const pages = Array.isArray(manifest?.pages) ? manifest.pages : [];
  // v5: nested nodes count too (pre-order over the whole tree)
  const blocks = pages.flatMap((p) => Array.isArray(p.blocks) ? p.blocks : []).flatMap(function flat(b) { return Array.isArray(b.children) && b.children.length ? [b, ...b.children.flatMap(flat)] : [b]; });

  const animated = blocks.filter((b) => b?.animation && typeof b.animation === "object");
  const nav = blocks.find((b) => b?.type === "nav");
  const footer = blocks.some((b) => b?.type === "footer");
  const hero = blocks.some((b) => b?.type === "hero");
  const forms = blocks.filter((b) => b?.type === "form" || b?.type === "contact");
  const navEntries = Array.isArray(nav?.props?.links) ? nav.props.links.length : 0;
  const anchorNav = Boolean(nav && pages.length === 1);
  const pageNav = Boolean(nav && pages.length > 1);

  const script = detectScript(blocks.map((b) => JSON.stringify(b?.props ?? {})).join(" ")); // "fa" | "en"
  const direction = manifest?.theme?.dir ?? (script === "fa" ? "rtl" : "ltr");

  return {
    product_type: "static_website",
    generated_with: "teka-engine",
    pages: pages.length,
    page_paths: pages.map((p) => p?.path ?? "/"),
    structure: {
      hero,
      footer,
      sections: blocks.length,
    },
    navigation: {
      supported: navEntries > 0 || pages.length > 1,
      kind: pageNav ? "multi_page" : anchorNav ? "anchor" : "none",
      entries: navEntries,
    },
    interactions: {
      anchor_navigation: anchorNav || pageNav,
      hover_states: true,           // the renderer emits hover styles for buttons/cards
      scroll_animations: animated.length > 0,
      animation_blocks: animated.length,
    },
    responsive: {
      supported: true,              // manifestToHtml emits viewport-aware layout
      preview_devices: ["desktop", "tablet", "mobile"],
    },
    i18n: {
      language: script,
      direction,
      rtl_ready: direction === "rtl",
      note: direction === "rtl"
        ? "Right-to-left layout with Persian typography (Vazirmatn)."
        : "Left-to-right layout.",
    },
    /* the honest part — static sites have no runtime backend yet */
    backend_features: {
      forms_submit: {
        supported: false,
        note: forms.length
          ? `${forms.length} form block(s) render visually; submission needs a backend that is not wired yet.`
          : "No form blocks on this site.",
      },
      authentication: { supported: false, note: "No auth runtime is generated." },
      database: { supported: false, note: "No database is generated." },
      payments: { supported: false, note: "No payment processing is generated." },
      file_storage: { supported: false, note: "No file uploads are generated." },
    },
    hosting: {
      supported: true,
      target: "teka-cloud",
      kind: "static",
      url_kind: "shareable /p/:token",
    },
    export: {
      supported: true,
      format: "single-file html",
      external_dependencies: "Google Fonts only",
    },
    computed_at: new Date().toISOString(),
  };
}
