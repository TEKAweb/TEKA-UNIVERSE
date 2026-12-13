/**
 * TEKA UNIVERSE — API server app (transport-agnostic).
 * Serves the REST contract (docs/API.md) plus the built frontend when present.
 * `index.js` listens on a real port locally; `api/index.js` (Vercel) exports
 * this app to the serverless runtime. One app, two transports, one truth.
 */

import express from "express";
import { existsSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { authRoutes, authenticate, bearer } from "./auth.js";
import { meRoutes } from "./me.js";
import { planRoutes, creditRoutes } from "./credits.js";
import { projectRoutes } from "./projects.js";
import { generationRoutes } from "./generations.js";
import { notificationRoutes } from "./notifications.js";
import { previewRoutes } from "./preview.js";
import { cloudRoutes, publicCloudRoutes } from "./cloud.js";
import { aiRoutes } from "./ai-routes.js";
import { marketplaceRoutes } from "./marketplace.js";
import { starGateRoutes } from "./stargate.js";
import { githubOAuthRoutes } from "./github-oauth.js";
import { adminRoutes } from "./admin.js";
import { startExternalDbScheduler } from "./externaldb.js";
import { allPlans } from "./db.js";
import { nowIso } from "./util.js";
import { recoverOrphans, startQueueWorker, pokeQueue } from "./queue.js";

const here = dirname(fileURLToPath(import.meta.url));
const app = express();

app.disable("x-powered-by");
/* Trust proxy — never blindly "true". Express only trusts the number of hops
 * configured here when deriving req.ip for rate limiting. Defaults: one hop on
 * Vercel (the edge proxy), loopback locally, and fully configurable via
 * TEKA_TRUST_PROXY (false | true | number | specific IP) for other hosts.
 * Behind an untrusted or misconfigured proxy, set TEKA_TRUST_PROXY=false and
 * rate limiting falls back to the socket address. */
const TRUST_PROXY = process.env.TEKA_TRUST_PROXY ?? (process.env.VERCEL === "1" ? "1" : "loopback");
app.set(
  "trust proxy",
  TRUST_PROXY === "true" ? true
    : TRUST_PROXY === "false" ? false
    : /^\d+$/.test(TRUST_PROXY) ? Number(TRUST_PROXY)
    : TRUST_PROXY,
);
app.use(express.json({ limit: "2mb" }));

/* baseline security headers for every answer */
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

/* API v1 */
const api = express.Router();
api.use((req, res, next) => {
  // serverless instances resume draining the durable queue on every request
  pokeQueue();
  next();
});
api.use("/auth", authRoutes());
api.use("/auth/github", githubOAuthRoutes()); // Sign in with GitHub (v1.5)
api.use("/me", meRoutes());
api.use("/me", starGateRoutes());
api.use("/plans", planRoutes());
api.use("/credits", creditRoutes());
api.use("/projects", projectRoutes());
api.use("/projects", cloudRoutes()); // publish / publishes / rollback / domains
api.use("/generations", generationRoutes());
api.use("/notifications", notificationRoutes());
api.use("/ai", aiRoutes());
api.use("/marketplace", marketplaceRoutes());
api.use("/admin", adminRoutes());
api.get("/health", (_req, res) => res.json({ ok: true, time: nowIso(), plans: allPlans().length }));
app.use("/api/v1", api);

/* public preview runtime + TEKA Cloud published sites */
app.use("/preview", previewRoutes());
app.use("/p", publicCloudRoutes());

/* durable generation queue: recover orphaned runs once, then keep draining */
recoverOrphans();
startQueueWorker();

/* external database mirror — only runs when EXTERNAL_DB_URL + API key are set */
startExternalDbScheduler();

/* unknown API paths answer JSON, never the SPA */
app.use("/api", (_req, res) => {
  res.status(404).json({ message: "Endpoint not found.", code: "not_found" });
});

/* static frontend (production: frontend/dist) */
const staticDir = process.env.TEKA_STATIC_DIR ?? join(here, "..", "..", "frontend", "dist");
const hasFrontend = existsSync(join(staticDir, "index.html"));
if (hasFrontend) {
  app.use(express.static(staticDir, { index: "index.html", maxAge: "1h", setHeaders: setImmuableAssets }));
  app.get("*", (req, res, next) => {
    if (req.method !== "GET") return next();
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.sendFile(join(staticDir, "index.html"));
  });
}

function setImmuableAssets(res, path) {
  if (normalize(path).includes(`${normalize("/assets/")}`)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
}

/* JSON error handler */
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  const status = err?.type === "entity.too.large" ? 413 : err?.status ?? 500;
  if (status >= 500) console.error("[teka] unhandled error:", err);
  res.status(status).json({ message: status === 413 ? "Payload too large." : "Server error — the incident was logged.", code: status >= 500 ? "server_error" : "bad_request" });
});

export default app;
