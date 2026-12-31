/**
 * TEKA UNIVERSE — API server entry (long-running transport).
 * Dev mode: run with PORT=4000 behind the Vite dev proxy. Production: one
 * process on 0.0.0.0:3000 serving both the API and the SPA. The serverless
 * transport lives in api/index.js at the repo root.
 *
 * Lifecycle: the store is initialized/migrated before the listener accepts
 * traffic, and SIGTERM/SIGINT drain the queue + close the pool gracefully —
 * a deploy or scale-in can never orphan a claimed run (the lease reaper
 * covers anything that does not finish in time).
 */

import app, { shutdownApp } from "./app.js";
import { ready } from "./app.js";
import { engine } from "./store.js";

const port = Number(process.env.PORT) || 3000;
const host = "0.0.0.0";

const state = await ready;
if (!state.ok) {
  console.error(`[teka] refusing to listen — persistence layer failed to initialize (${state.code ?? "store_unavailable"}). Fix DATABASE_URL / disk access and restart.`);
  if (state.code === "database_not_configured") {
    console.error("[teka] production requires a durable database: set DATABASE_URL to a managed PostgreSQL connection string (docs/DATABASE.md).");
  }
  process.exit(1);
}

const server = app.listen(port, host, () => {
  console.log(`[teka] TEKA UNIVERSE API listening on http://${host}:${port} (engine: ${engine()})`);
});

let shuttingDown = false;
async function onSignal(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[teka] ${signal} received — draining the queue and closing the store…`);
  const result = await shutdownApp(20_000).catch((err) => ({ error: String(err?.message ?? err) }));
  console.log(`[teka] shutdown complete: ${JSON.stringify(result)}`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5_000).unref();
}
process.on("SIGTERM", () => void onSignal("SIGTERM"));
process.on("SIGINT", () => void onSignal("SIGINT"));
