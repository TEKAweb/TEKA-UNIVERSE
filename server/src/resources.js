/** Shared resource shapers — every endpoint answers in the documented snake_case contract. */

import { db, userShape, walletShape, subscriptionShape, refreshAllowance } from "./db.js";
import { slugify, ah } from "./util.js";
import { computeCapabilities } from "./capabilities.js";

export function projectShape(row) {
  const manifest = JSON.parse(row.manifest);
  return {
    id: row.id,
    name: row.name,
    slug: row.slug || slugify(row.name),
    description: row.description ?? null,
    category: row.category,
    status: row.status,
    pinned: Boolean(row.pinned ?? 0),
    tech_stack: JSON.parse(row.tech_stack ?? "{}"),
    updated_at: row.updated_at,
    last_opened_at: row.last_opened_at ?? null,
    preview_url: row.preview_token ? `/preview/${row.preview_token}` : null,
    theme_direction: row.theme_direction ?? manifest?.theme?.direction ?? null,
    page_count: Array.isArray(manifest?.pages) ? manifest.pages.length : 0,
    /* spec §4 — what this product genuinely supports, recomputed live */
    capabilities: computeCapabilities(manifest),
    manifest,
    created_at: row.created_at,
  };
}

export async function runShape(row, { withEvents = false } = {}) {
  const base = {
    id: row.id,
    mode: row.mode,
    prompt: row.prompt,
    style_direction: row.style_direction ?? null,
    language: row.language,
    status: row.status,
    driver: row.driver ?? null,
    stages: JSON.parse(row.stages ?? "[]"),
    result_manifest: row.result_manifest ? JSON.parse(row.result_manifest) : null,
    result_pages: row.result_pages ? JSON.parse(row.result_pages) : null,
    tokens_in: row.tokens_in,
    tokens_out: row.tokens_out,
    credits_spent: row.credits_spent,
    error: row.error ?? null,
    preview_url: row.preview_token ? `/preview/${row.preview_token}` : null,
    created_at: row.created_at,
  };
  if (withEvents) {
    base.events = (await db.all("SELECT * FROM generation_events WHERE run_id = ? ORDER BY id ASC", [row.id]))
      .map((e) => ({
        id: e.id, stage: e.stage, message: e.message, level: e.level,
        payload: e.payload ? JSON.parse(e.payload) : null, created_at: e.created_at,
      }));
  }
  return base;
}

export function versionShape(row) {
  return { id: row.id, version: row.version, message: row.message ?? null, created_at: row.created_at };
}

export function transactionShape(row) {
  return {
    id: row.id, amount: row.amount, balance_after: row.balance_after, reason: row.reason,
    meta: row.meta ? JSON.parse(row.meta) : null, created_at: row.created_at,
  };
}

export function notificationShape(row) {
  return {
    id: row.id, type: row.type, title: row.title, body: row.body,
    data: row.data ? JSON.parse(row.data) : null, read_at: row.read_at ?? null, created_at: row.created_at,
  };
}

export async function mePayload(userId) {
  await refreshAllowance(userId);
  const row = await db.get("SELECT * FROM users WHERE id = ?", [userId]);
  return { user: userShape(row), wallet: await walletShape(userId), subscription: await subscriptionShape(userId) };
}

export function paginate(rows, req, perPageDefault = 20) {
  const page = Math.max(1, Number(req.query.page) || 1);
  const perPage = Math.min(50, Math.max(1, Number(req.query.per_page) || perPageDefault));
  const total = rows.length;
  const lastPage = Math.max(1, Math.ceil(total / perPage));
  return {
    data: rows.slice((page - 1) * perPage, page * perPage),
    meta: { current_page: page, last_page: lastPage, per_page: perPage, total },
  };
}
