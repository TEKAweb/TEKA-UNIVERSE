/**
 * TEKA UNIVERSE — rate limiter with a durable shared store.
 *
 * Counters live in the primary database (SQLite locally, PostgreSQL in
 * production), so they survive restarts and are shared by every instance
 * pointing at the same database. PostgreSQL increments are a single atomic
 * upsert; SQLite operations run through the serialized store queue.
 * A real Redis store remains the multi-host upgrade path (documented in
 * SECURITY.md §6).
 *
 * If the database becomes unavailable (disk error, read-only mount), the
 * limiter degrades to an in-process memory store — enforcement never stops.
 */

import { db, engine } from "./db.js";
import { ah } from "./util.js";

const WINDOW_MS = 60_000;
const LIMITS = { general: 240, auth: 15, generation: 10, star: 5, admin: 120, payment: 20, paymentVerify: 60, contact: 30 };
/* Deployment knob: scales every window (e.g. "2" doubles the requests allowed
   per minute). Used by the test suite to exercise flows that make many auth
   calls from one address; defaults to the hardened values above. */
const MULTIPLIER = Math.max(1, Number(process.env.TEKA_RATE_LIMIT_MULTIPLIER) || 1);
const limitFor = (kind) => Math.round((LIMITS[kind] ?? LIMITS.general) * MULTIPLIER);

/* in-process fallback store — used only when the durable store throws */
const memory = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of memory) {
    if (entry.reset <= now) memory.delete(key);
  }
}, 120_000).unref();

async function hitDurable(key, now) {
  const reset = now + WINDOW_MS;
  if (engine() === "postgres") {
    /* one atomic statement — no read-modify-write race between instances */
    const row = await db.get(
      `INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= ? THEN ? ELSE rate_limits.reset_at END
       RETURNING count, reset_at`,
      [key, reset, now, now, reset],
    );
    return { count: row.count, reset: row.reset_at };
  }
  const row = await db.get("SELECT count, reset_at FROM rate_limits WHERE key = ?", [key]);
  if (!row || row.reset_at <= now) {
    await db.run(
      `INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)
       ON CONFLICT (key) DO UPDATE SET count = 1, reset_at = excluded.reset_at`,
      [key, reset],
    );
    return { count: 1, reset };
  }
  await db.run("UPDATE rate_limits SET count = count + 1 WHERE key = ?", [key]);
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
  const limit = limitFor(kind);
  return ah(async (req, res, next) => {
    const ip = req.ip ?? req.socket?.remoteAddress ?? "unknown";
    const key = `${kind}:${ip}`;
    const now = Date.now();
    let entry;
    try {
      entry = await hitDurable(key, now);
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
  });
}

/** Periodic sweep — bounded table size (leader-leasable, but harmless if two run). */
export function startRateLimitSweep() {
  setInterval(() => {
    db.run("DELETE FROM rate_limits WHERE reset_at <= ?", [Date.now()])
      .catch(() => { /* swept by another instance — counters still expire on read */ });
  }, 120_000).unref();
}
