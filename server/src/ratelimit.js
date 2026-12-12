/**
 * TEKA UNIVERSE — rate limiter with a durable shared store.
 *
 * v2: counters live in SQLite (the same WAL database as everything else), so
 * they survive restarts and are shared by every instance that points at the
 * same TEKA_DATA_DIR — no more per-process memory that resets on deploy.
 * A real Redis store remains the multi-host upgrade path (documented in
 * SECURITY.md §6); for single-host / serverless-per-instance deployments this
 * store is the honest, dependency-free enforcement layer.
 *
 * If the database becomes unavailable (disk error, read-only mount), the
 * limiter degrades to an in-process memory store — enforcement never stops.
 */

import { db } from "./db.js";

const WINDOW_MS = 60_000;
const LIMITS = { general: 240, auth: 15, generation: 10, star: 5, admin: 120 };

/* durable counter table (created alongside the core schema; safe to re-create) */
db.exec(`
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_reset ON rate_limits(reset_at);
`);

/* periodic sweep keeps the table bounded */
setInterval(() => {
  try { db.prepare("DELETE FROM rate_limits WHERE reset_at <= ?").run(Date.now()); }
  catch { /* swept by another instance or db busy — counters still expire on read */ }
}, 120_000).unref();

/* in-process fallback store — used only when the durable store throws */
const memory = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of memory) {
    if (entry.reset <= now) memory.delete(key);
  }
}, 120_000).unref();

function hitDurable(key, now) {
  const reset = now + WINDOW_MS;
  const row = db.prepare("SELECT count, reset_at FROM rate_limits WHERE key = ?").get(key);
  if (!row || row.reset_at <= now) {
    db.prepare(
      `INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)
       ON CONFLICT (key) DO UPDATE SET count = 1, reset_at = excluded.reset_at`,
    ).run(key, reset);
    return { count: 1, reset };
  }
  db.prepare("UPDATE rate_limits SET count = count + 1 WHERE key = ?").run(key);
  return { count: row.count + 1, reset: row.reset_at };
}

function hitMemory(key, now) {
  let entry = memory.get(key);
  if (!entry || entry.reset <= now) {
    entry = { count: 0, reset: now + WINDOW_MS };
    memory.set(key, entry);
  }
  entry.count++;
  return entry;
}

export default function rateLimit(kind = "general") {
  const limit = LIMITS[kind] ?? LIMITS.general;
  return (req, res, next) => {
    const ip = req.ip ?? req.socket?.remoteAddress ?? "unknown";
    const key = `${kind}:${ip}`;
    const now = Date.now();
    let entry;
    try {
      entry = hitDurable(key, now);
    } catch {
      entry = hitMemory(key, now); // honest degradation: still enforced, per-process
    }
    res.setHeader("X-RateLimit-Limit", String(limit));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, limit - entry.count)));
    if (entry.count > limit) {
      const retry = Math.ceil((entry.reset - now) / 1000);
      res.setHeader("Retry-After", String(retry));
      return res.status(429).json({ message: `Too many requests — retry in ${retry}s.`, code: "rate_limited" });
    }
    next();
  };
}
