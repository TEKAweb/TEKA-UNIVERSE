/**
 * TEKA UNIVERSE — API server entry.
 * Serves the REST contract (docs/API.md) plus the built frontend when present.
 * Dev mode: run with PORT=4000 behind the Vite dev proxy. Production: one
 * process on 0.0.0.0:3000 serving both the API and the SPA.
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
import { allPlans } from "./db.js";
import { nowIso } from "./util.js";

const here = dirname(fileURLToPath(import.meta.url));
const app = express();

app.disable("x-powered-by");
app.set("trust proxy", true);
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
api.use("/auth", authRoutes());
api.use("/me", meRoutes());
api.use("/plans", planRoutes());
api.use("/credits", creditRoutes());
api.use("/projects", projectRoutes());
api.use("/generations", generationRoutes());
api.use("/notifications", notificationRoutes());
api.get("/health", (_req, res) => res.json({ ok: true, time: nowIso(), plans: allPlans().length }));
app.use("/api/v1", api);

/* public preview runtime */
app.use("/preview", previewRoutes());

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

const port = Number(process.env.PORT) || 3000;
const host = "0.0.0.0";
app.listen(port, host, () => {
  console.log(`[teka] TEKA UNIVERSE API listening on http://${host}:${port} (frontend: ${hasFrontend ? "serving dist" : "external/dev"})`);
});
