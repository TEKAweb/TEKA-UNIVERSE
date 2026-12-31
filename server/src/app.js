/**
 * TEKA UNIVERSE — API server app (transport-agnostic).
 * Serves the REST contract (docs/API.md) plus the built frontend when present.
 * `index.js` listens on a real port locally; `api/index.js` (Vercel) exports
 * this app to the serverless runtime. One app, two transports, one truth.
 *
 * Bootstrap (v3): the persistence layer initializes and migrates BEFORE the
 * first request is answered — both transports await the same `ready` promise.
 * Observability: every request carries a correlation id (x-request-id), one
 * structured log line per request, and honest health/readiness endpoints.
 */

import express from "express";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { authRoutes, authenticate } from "./auth.js";
import { meRoutes } from "./me.js";
import { planRoutes, creditRoutes } from "./credits.js";
import { projectRoutes } from "./projects.js";
import { generationRoutes } from "./generations.js";
import { notificationRoutes } from "./notifications.js";
import { previewRoutes } from "./preview.js";
import { cloudRoutes, publicCloudRoutes } from "./cloud.js";
import { aiRoutes } from "./ai-routes.js";
import { marketplaceRoutes } from "./marketplace.js";
import { paymentRoutes } from "./payments.js";
import { contactRoutes } from "./contact.js";
import { starGateRoutes } from "./stargate.js";
import { githubOAuthRoutes } from "./github-oauth.js";
import { adminRoutes } from "./admin.js";
import { startExternalDbScheduler } from "./externaldb.js";
import { allPlans, initDb, db, sweepExpired, migrateGithubTokens } from "./db.js";
import { engine } from "./store.js";
import { nowIso, ah } from "./util.js";
import { recoverOrphans, startQueueWorker, pokeQueue, queueHealth, shutdownQueue } from "./queue.js";
import { acquireOrRenewLease } from "./leases.js";
import { startRateLimitSweep } from "./ratelimit.js";
import { closeStore, isDatabaseUnavailableError, isEphemeral, persistenceClass, storeDiagnostics } from "./store.js";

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

/* request correlation + one structured log line per request.
   Sensitive headers (authorization, cookie) are never logged. */
app.use((req, res, next) => {
  const requestId = req.headers["x-request-id"]?.toString().slice(0, 64) || randomUUID();
  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  const t0 = Date.now();
  res.on("finish", () => {
    if (req.path === "/api/v1/health") return; // liveness probes would drown the log
    const line = {
      ts: nowIso(), request_id: requestId, method: req.method, path: req.path,
      status: res.statusCode, ms: Date.now() - t0,
      ...(req.user?.id ? { user_id: req.user.id } : {}),
    };
    console.log(JSON.stringify(line));
  });
  next();
});

/* ── async bootstrap: migrate + seed + queue recovery, once per process ── */
let readyResolve;
const ready = new Promise((resolve) => { readyResolve = resolve; });
const BOOT_LABEL = "[teka] store init";
const bootT0 = Date.now();

async function bootstrap() {
  await initDb();
  const recovered = await recoverOrphans();
  startQueueWorker();
  startExternalDbScheduler();
  startRateLimitSweep();
  /* encrypt-at-rest sweep for pre-encryption GitHub tokens (secretbox.js):
     idempotent, data-preserving, runs once per boot when the key exists */
  const tokenMigration = await migrateGithubTokens();
  if (tokenMigration.scanned > 0) {
    console.log(`[teka] github token encryption sweep: ${JSON.stringify(tokenMigration)}`);
  } else if (!tokenMigration.key_configured) {
    console.error("[teka] TEKA_TOKEN_KEY is not set — GitHub access tokens will NOT be persisted (fail-closed). See secretbox.js.");
  }
  /* maintenance sweep (expired sessions, OAuth handshakes, stale references)
     under a leader lease — one instance pays the cost when scaled out */
  setInterval(() => {
    acquireOrRenewLease("maintenance-sweep", 180_000)
      .then((leader) => { if (leader) return sweepExpired({ olderThanDays: 60 }); })
      .catch((err) => console.error("[teka] sweep failed:", err.message));
  }, 120_000).unref();
  console.log(`${BOOT_LABEL} ok — engine=${engine()}, recovery=${JSON.stringify(recovered)}, ${Date.now() - bootT0}ms`);
}
void bootstrap()
  .then(() => readyResolve({ ok: true }))
  .catch((err) => {
    console.error("[teka] FATAL: persistence layer failed to initialize:", err?.message ?? err);
    if (err?.hint) console.error(`[teka] fix: ${err.hint}`);
    readyResolve({ ok: false, error: String(err?.message ?? err), code: err?.code ?? "store_unavailable" });
  });

/* every request waits for the store — serverless included — and fails
   honestly (503) when the database itself could not be initialized */
app.use((req, res, next) => {
  ready
    .then((state) => {
      if (state.ok) return next();
      if (req.path.startsWith("/api")) {
        res.setHeader("Retry-After", "30");
        res.status(503).json({
          message: state.code === "database_not_configured"
            ? "The database is not configured — nothing can be stored until the deployment sets DATABASE_URL to a managed PostgreSQL instance."
            : "The persistence layer is not available — the deployment is misconfigured.",
          code: state.code ?? "store_unavailable",
          ...(state.code === "database_not_configured" ? { hint: "Provision PostgreSQL and set DATABASE_URL (docs/DATABASE.md). Data is never written to a temporary store in production." } : {}),
        });
      } else {
        res.status(503).type("html").send("<h1>TEKA UNIVERSE is starting up</h1><p>The persistence layer is not available. Check DATABASE_URL and the server logs.</p>");
      }
    })
    .catch(next);
});

/* API v1 */
const api = express.Router();
api.use((req, res, next) => {
  // serverless instances resume draining the durable queue on every request
  pokeQueue();
  next();
});
api.use("/auth", authRoutes());
api.use("/auth/github", githubOAuthRoutes()); // Sign in with GitHub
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
api.use("/payments", paymentRoutes()); // ZarinPal — create, verify (gateway callback), status
api.use("/contact", contactRoutes()); // generated sites → Telegram (bot token encrypted at rest)
api.use("/admin", adminRoutes());

/* liveness — answers once the process is up, no database round-trip.
   `persistence` tells the truth about durability: "ephemeral" means nothing
   written here survives a restart (never the case in production unless the
   operator opted in — see store.js). */
api.get("/health", (_req, res) => {
  res.json({
    ok: true, time: nowIso(), engine: engine(),
    persistence: persistenceClass(),
    ...(isEphemeral() ? { warning: "ephemeral store — data is not durable and will be lost on restart" } : {}),
  });
});

/* readiness — real database + queue state; 503 when not ready */
api.get("/health/ready", ah(async (_req, res) => {
  const state = await ready;
  if (!state.ok) {
    return res.status(503).json({ ready: false, store: "unavailable", error: state.error, code: state.code ?? "store_unavailable" });
  }
  let dbOk = true;
  let diagnostics = null;
  try {
    await db.get("SELECT 1 AS ok");
    diagnostics = await storeDiagnostics();
  } catch (err) {
    dbOk = false;
    diagnostics = { error: isDatabaseUnavailableError(err) ? "database_unavailable" : "query_failed" };
  }
  const queue = dbOk ? await queueHealth().catch(() => ({ error: "unavailable" })) : null;
  res.status(dbOk ? 200 : 503).json({
    ready: dbOk,
    engine: engine(),
    database: dbOk ? "ok" : "unreachable",
    store: diagnostics,
    queue,
    time: nowIso(),
  });
}));

/* queue observability for the ops dashboards */
api.get("/health/queue", ah(async (_req, res) => {
  res.json(await queueHealth());
}));

app.use("/api/v1", api);

/* public preview runtime + TEKA Cloud published sites */
app.use("/preview", previewRoutes());
app.use("/p", publicCloudRoutes());

/* external database mirror — only runs when EXTERNAL_DB_URL + API key are set */

/* unknown API paths answer JSON, never the SPA */
app.use("/api", (_req, res) => {
  res.status(404).json({ message: "Endpoint not found.", code: "not_found" });
});

/* static frontend (production: frontend/dist). Always absolute — res.sendFile
   refuses relative paths, and a relative TEKA_STATIC_DIR must not 500 the SPA. */
const staticDir = resolve(process.env.TEKA_STATIC_DIR ?? join(here, "..", "..", "frontend", "dist"));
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

/* JSON error handler. A database that becomes unreachable mid-flight (lost
   connection, timeouts, shutdown, exhausted resources) answers a controlled,
   retryable 503 — never a misleading 500 and never a half-written response. */
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  const status = err?.type === "entity.too.large" ? 413 : err?.status ?? 500;
  const unavailable = status >= 500 && isDatabaseUnavailableError(err);
  const finalStatus = unavailable ? 503 : status;
  if (finalStatus >= 500) {
    console.error(JSON.stringify({
      ts: nowIso(), level: "error", request_id: req?.requestId ?? null,
      path: req?.path ?? null, message: String(err?.message ?? err).slice(0, 400),
      ...(unavailable ? { database_unavailable: true } : {}),
    }));
  }
  if (unavailable) res.setHeader("Retry-After", "5");
  res.status(finalStatus).json({
    message: finalStatus === 413
      ? "Payload too large."
      : unavailable
        ? "The database is temporarily unreachable — nothing was changed. Please retry in a few seconds."
        : "Server error — the incident was logged.",
    code: unavailable ? "database_unavailable" : finalStatus >= 500 ? "server_error" : "bad_request",
  });
});

/** Graceful lifecycle: stop the queue, then close the pool. Used by index.js. */
export async function shutdownApp(timeoutMs = 25_000) {
  const queue = await shutdownQueue(timeoutMs);
  await closeStore();
  return queue;
}

export { ready };
export default app;
