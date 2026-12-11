/**
 * Bundles the frontend's shared TypeScript libs (manifest model, HTML renderer,
 * Design Universe registry) into a single ESM module the Node server imports.
 * Run from server/: `npm run bundle:shared`
 */
import { build } from "esbuild";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const outfile = join(root, "dist", "shared.mjs");

mkdirSync(join(root, "dist"), { recursive: true });

await build({
  entryPoints: [join(root, "src", "shared-entry.ts")],
  outfile,
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "node24",
  legalComments: "none",
  minify: false,
  sourcemap: "inline",
  logLevel: "info",
});

console.log("shared bundle written:", outfile);
