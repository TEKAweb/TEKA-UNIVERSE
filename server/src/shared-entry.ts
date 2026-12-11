/** Re-exports the shared TS libs (manifest model, renderer, design registry,
 *  local generation engine) so the Node runtime and the frontend always speak
 *  the exact same schema. */
export * from "../../frontend/src/lib/manifest";
export * from "../../frontend/src/lib/manifestToHtml";
export * from "../../frontend/src/lib/engine/registry";
export * from "../../frontend/src/lib/engine/generator";
