/**
 * Vercel entrypoint — bridges the same Express app used by the long-running
 * server to the serverless runtime. One codebase, one contract. The app's
 * first middleware awaits the persistence bootstrap (migrations + seed) on
 * cold start, so no request is ever answered before the schema exists.
 */
import app from "../server/src/app.js";

export default app;
