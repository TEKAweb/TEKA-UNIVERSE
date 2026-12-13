/** Small shared helpers for the TEKA UNIVERSE API server. */

import { createHash, randomBytes } from "node:crypto";

export function nowIso() {
  return new Date().toISOString();
}

/** Wraps an async express handler so rejections reach the error middleware. */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function newId(prefix) {
  return `${prefix}_${randomBytes(9).toString("hex")}`;
}

export function newToken() {
  return randomBytes(32).toString("hex");
}

export function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function slugify(name) {
  return name.toLowerCase().trim().replace(/[^a-z0-9\u0600-\u06FF]+/g, "-").replace(/^-+|-+$/g, "") || "project";
}

export function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Detects Persian/Arabic script by Unicode range — deterministic ground truth. */
export function detectScript(text) {
  const arabic = (text.match(/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g) ?? []).length;
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  return letters > 0 && arabic / letters > 0.3 ? "fa" : "en";
}

/** WCAG relative luminance + contrast ratio — used by the error_detection stage. */
function luminance(hex) {
  const m = hex.replace("#", "");
  const full = m.length === 3 ? m.split("").map((c) => c + c).join("") : m;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a, b) {
  try {
    const l1 = luminance(a);
    const l2 = luminance(b);
    const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
    return (hi + 0.05) / (lo + 0.05);
  } catch {
    return 0;
  }
}

/** Extracts the first JSON object/array from a model reply (tolerates fences,
 *  prose wrappers and <think> blocks). Scans every balanced candidate and
 *  returns the first one that actually parses — the longest wins ties, since
 *  truncated fragments rarely parse at all. */
export function extractJson(content) {
  let text = String(content).trim();
  // some replies carry reasoning blocks even with thinking disabled — never parse them
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();

  const candidates = [];
  for (let start = 0; start < text.length; start++) {
    const opener = text[start];
    if (opener !== "{" && opener !== "[") continue;
    const closer = opener === "{" ? "}" : "]";
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === opener) depth++;
      else if (ch === closer) {
        depth--;
        if (depth === 0) {
          candidates.push(text.slice(start, i + 1));
          start = i; // resume scanning after this candidate
          break;
        }
      }
    }
    if (candidates.length >= 8) break; // enough candidates — stop scanning
  }

  // try in order, longest first: prose-prefixed replies often bracket the real payload
  const ordered = [...candidates].sort((a, b) => b.length - a.length);
  for (const candidate of ordered) {
    try {
      return JSON.parse(candidate);
    } catch { /* next candidate */ }
  }
  if (candidates.length) throw new Error("unbalanced/unparsable JSON in model reply");
  throw new Error("no JSON found in model reply");
}
