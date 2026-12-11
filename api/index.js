/**
 * Vercel entrypoint — bridges the same Express app used by the long-running
 * server to the serverless runtime. One codebase, one contract.
 */
import app from "../server/src/app.js";

export default app;
