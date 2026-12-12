/**
 * Client-side twin of server/src/capabilities.js (spec §4).
 * The API serves the authoritative record; this mirror keeps the Studio
 * display in sync with unsaved canvas edits without a round-trip.
 */

import type { Manifest } from "./manifest";
import type { ProjectCapabilities } from "./types";

export function computeCapabilitiesClient(manifest: Manifest): ProjectCapabilities {
  const pages = Array.isArray(manifest?.pages) ? manifest.pages : [];
  const blocks = pages.flatMap((p) => (Array.isArray(p.blocks) ? p.blocks : []));
  const animated = blocks.filter((b) => b.animation && typeof b.animation === "object");
  const nav = blocks.find((b) => b.type === "nav");
  const navEntries = Array.isArray(nav?.props?.links) ? nav.props.links.length : 0;
  const direction = manifest.theme.dir === "rtl" ? "rtl" : "ltr";

  return {
    product_type: "static_website",
    generated_with: "teka-engine",
    pages: pages.length,
    page_paths: pages.map((p) => p.path),
    structure: {
      hero: blocks.some((b) => b.type === "hero"),
      footer: blocks.some((b) => b.type === "footer"),
      sections: blocks.length,
    },
    navigation: {
      supported: navEntries > 0 || pages.length > 1,
      kind: pages.length > 1 ? "multi_page" : navEntries > 0 ? "anchor" : "none",
      entries: navEntries,
    },
    interactions: {
      anchor_navigation: navEntries > 0,
      hover_states: true,
      scroll_animations: animated.length > 0,
      animation_blocks: animated.length,
    },
    responsive: { supported: true, preview_devices: ["desktop", "tablet", "mobile"] },
    i18n: {
      language: direction === "rtl" ? "fa" : "en",
      direction,
      rtl_ready: direction === "rtl",
      note: direction === "rtl" ? "Right-to-left layout with Persian typography (Vazirmatn)." : "Left-to-right layout.",
    },
    backend_features: {
      forms_submit: { supported: false, note: "Form blocks render visually; submission needs a backend that is not wired yet." },
      authentication: { supported: false, note: "No auth runtime is generated." },
      database: { supported: false, note: "No database is generated." },
      payments: { supported: false, note: "No payment processing is generated." },
      file_storage: { supported: false, note: "No file uploads are generated." },
    },
    hosting: { supported: true, target: "teka-cloud", kind: "static", url_kind: "shareable /p/:token" },
    export: { supported: true, format: "single-file html", external_dependencies: "Google Fonts only" },
    computed_at: new Date().toISOString(),
  };
}
