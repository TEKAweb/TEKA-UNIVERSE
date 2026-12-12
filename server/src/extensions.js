/**
 * TEKA UNIVERSE — Extension platform foundation (spec §12).
 *
 * This module defines the PUBLIC extension contract and validates extension
 * manifests before anything ever sees them. It deliberately does NOT execute
 * extension code: untrusted code never runs with server privileges on TEKA.
 * The validator is the gate every future loader must pass.
 *
 * Extension manifest shape (documents + tests are the contract):
 *   {
 *     "id": "com.example.tool",        // reverse-DNS, unique
 *     "name": "Example Tool",
 *     "version": "1.2.0",              // semver
 *     "engine": ">=1.0.0 <2.0.0",      // TEKA API compatibility range
 *     "permissions": ["projects:read", "manifest:write"],
 *     "entrypoints": [{ "type": "panel" | "command" | "webhook", "id": "main", "url": "https://…" }]
 *   }
 *
 * Permission model:
 *   projects:read    — list/read projects the installing user owns
 *   manifest:write   — propose manifest edits (always land as reviewable versions)
 *   generations:use  — consume the installing user's AI credits
 *   cloud:read       — read publish history
 * Nothing outside this enum is grantable. Webhook entrypoints must be https.
 */

const PERMISSIONS = new Set([
  "projects:read",
  "manifest:write",
  "generations:use",
  "cloud:read",
]);

const ENTRY_TYPES = new Set(["panel", "command", "webhook"]);

const SEMVER_RE = /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/;
const ENGINE_RANGE_RE = /^(\*|>=\d+\.\d+\.\d+(\s+<\d+\.\d+\.\d+)?)$/;
const ID_RE = /^[a-z0-9]+(?:[.-][a-z0-9]+)+$/; // reverse-DNS style

/**
 * Validates an extension manifest. Returns { ok, errors[], warnings[] } —
 * never throws, never executes anything.
 */
export function validateExtensionManifest(input) {
  const errors = [];
  const warnings = [];
  const v = input && typeof input === "object" && !Array.isArray(input) ? input : null;

  if (!v) {
    return { ok: false, errors: ["manifest must be a JSON object"], warnings };
  }
  if (typeof v.id !== "string" || !ID_RE.test(v.id)) {
    errors.push("id must be reverse-DNS style, e.g. \"com.example.tool\"");
  }
  if (typeof v.name !== "string" || v.name.trim().length < 1 || v.name.length > 80) {
    errors.push("name must be 1-80 characters");
  }
  if (typeof v.version !== "string" || !SEMVER_RE.test(v.version)) {
    errors.push("version must be valid semver, e.g. \"1.2.0\"");
  }
  if (typeof v.engine !== "string" || !ENGINE_RANGE_RE.test(v.engine.trim())) {
    errors.push("engine must be a compatibility range like \">=1.0.0 <2.0.0\" or \"*\"");
  }
  if (!Array.isArray(v.permissions) || v.permissions.length === 0) {
    errors.push("permissions must be a non-empty array");
  } else {
    const unknown = v.permissions.filter((p) => !PERMISSIONS.has(p));
    if (unknown.length) errors.push(`unknown permissions: ${unknown.join(", ")} — allowed: ${[...PERMISSIONS].join(", ")}`);
    if (new Set(v.permissions).size !== v.permissions.length) errors.push("permissions must be unique");
  }
  if (!Array.isArray(v.entrypoints) || v.entrypoints.length === 0) {
    errors.push("entrypoints must be a non-empty array");
  } else {
    v.entrypoints.forEach((ep, i) => {
      if (!ep || typeof ep !== "object") { errors.push(`entrypoints[${i}] must be an object`); return; }
      if (!ENTRY_TYPES.has(ep.type)) errors.push(`entrypoints[${i}].type must be one of ${[...ENTRY_TYPES].join(", ")}`);
      if (typeof ep.id !== "string" || !ep.id.trim()) errors.push(`entrypoints[${i}].id is required`);
      if (ep.type === "webhook" && (typeof ep.url !== "string" || !ep.url.startsWith("https://"))) {
        errors.push(`entrypoints[${i}]: webhook entrypoints require an https url`);
      }
    });
  }

  // forward-compat nudge, not an error
  if (!v.description || typeof v.description !== "string") {
    warnings.push("description is recommended for marketplace discovery");
  }
  return { ok: errors.length === 0, errors, warnings };
}

/** Human-readable permission catalog for docs and UI pickers. */
export function extensionPermissions() {
  return [
    { scope: "projects:read", grants: "List and read projects owned by the installing user." },
    { scope: "manifest:write", grants: "Propose manifest edits — always saved as reviewable versions, never silent." },
    { scope: "generations:use", grants: "Start AI generation runs billed to the installing user's credits." },
    { scope: "cloud:read", grants: "Read publish history for the installing user's projects." },
  ];
}
