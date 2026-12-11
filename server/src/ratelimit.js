/** Simple in-memory rate limiter (per IP class). Real enforcement, no external deps. */

const WINDOW_MS = 60_000;
const LIMITS = { general: 120, auth: 15, generation: 10 };
const buckets = new Map();

// periodic cleanup keeps the map bounded
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of buckets) {
    if (entry.reset <= now) buckets.delete(key);
  }
}, 120_000).unref();

export default function rateLimit(kind = "general") {
  const limit = LIMITS[kind] ?? LIMITS.general;
  return (req, res, next) => {
    const ip = req.ip ?? req.socket?.remoteAddress ?? "unknown";
    const key = `${kind}:${ip}`;
    const now = Date.now();
    let entry = buckets.get(key);
    if (!entry || entry.reset <= now) {
      entry = { count: 0, reset: now + WINDOW_MS };
      buckets.set(key, entry);
    }
    entry.count++;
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
