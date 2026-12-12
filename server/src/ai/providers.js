/**
 * TEKA UNIVERSE — AI provider registry (spec §3D: provider-independent architecture).
 *
 * The gateway never talks to a hardcoded vendor: it resolves a provider
 * descriptor from configuration and only relies on this interface:
 *
 *   {
 *     id,                     // "zai" | "local" | <future>
 *     model,                  // optional model override from config
 *     timeoutMs, maxAttempts, // call policy applied around every model call
 *     isForced()              // true when configuration pins a provider
 *   }
 *
 * Providers live today:
 *   zai    — z-ai-web-dev-sdk GLM (the hosted model, used stage-by-stage)
 *   local  — teka-local-v1 deterministic engine (fallback + TEKA_LOCAL_ONLY pin)
 *
 * Future providers (OpenAI-compatible, Anthropic, self-hosted) plug in by
 * registering a descriptor here and adapting `complete()` — the pipeline,
 * validation, refunds and queue semantics are provider-agnostic.
 */

import { clampInt } from "../util.js";

export function providerConfig() {
  const forcedLocal = process.env.TEKA_LOCAL_ONLY === "1";
  return {
    id: forcedLocal ? "local" : (process.env.TEKA_AI_PROVIDER ?? "zai"),
    model: process.env.TEKA_AI_MODEL ?? null, // optional override, recorded on the run
    timeoutMs: clampInt(process.env.TEKA_AI_TIMEOUT_MS, 5_000, 600_000, 120_000),
    maxAttempts: clampInt(process.env.TEKA_AI_MAX_ATTEMPTS, 1, 6, 2),
    isForced: () => forcedLocal || Boolean(process.env.TEKA_AI_PROVIDER),
  };
}

/** Races a provider call against the configured timeout — an honest error, never a hang. */
export async function withProviderTimeout(factory, timeoutMs, stage) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${stage}: provider call exceeded ${timeoutMs}ms timeout`);
      err.providerTimeout = true;
      reject(err);
    }, timeoutMs);
  });
  try {
    return await Promise.race([factory(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
