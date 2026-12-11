/**
 * TEKA UNIVERSE — API server entry (long-running transport).
 * Dev mode: run with PORT=4000 behind the Vite dev proxy. Production: one
 * process on 0.0.0.0:3000 serving both the API and the SPA. The serverless
 * transport lives in api/index.js at the repo root.
 */

import app from "./app.js";

const port = Number(process.env.PORT) || 3000;
const host = "0.0.0.0";
app.listen(port, host, () => {
  console.log(`[teka] TEKA UNIVERSE API listening on http://${host}:${port}`);
});
