/**
 * TEKA UNIVERSE — durable generation queue.
 *
 * v2: runs are no longer executed inline inside the request handler. The POST
 * endpoint writes a `queued` row (credits reserved) and this worker picks it
 * up. Because the queue state lives in SQLite:
 *
 *   - a crash or restart can no longer leave a run stuck in `queued`/`running`:
 *     on boot, `recoverOrphans()` re-drives every `queued` run and closes every
 *     `running` run honestly (marked failed, credits refunded with a ledger
 *     row, user notified).
 *   - concurrency is bounded (TEKA_QUEUE_CONCURRENCY, default 2) so one burst
 *     of runs cannot starve the process.
 *   - cancel still works: the gateway polls the run row and aborts.
 */

import {
  db, grantCredits, pushNotification, pushActivity,
} from "./db.js";
import { nowIso } from "./util.js";
import { Gateway } from "./ai/gateway.js";

const CONCURRENCY = Math.max(1, Math.min(4, Number(process.env.TEKA_QUEUE_CONCURRENCY) || 2));
const POLL_MS = 500;
let inFlight = 0;
let timer = null;
let draining = false;

/* Vision references live in process memory only — never persisted (privacy +
 * size). If the process restarts before the run starts, the run fails honestly
 * with an automatic refund instead of analyzing from a stale image. */
const visionRefs = new Map();

/** Registers the reference image for a queued screenshot-to-website run. */
export function stageVisionReference(runId, dataUrl) {
  visionRefs.set(runId, dataUrl);
}

/** Explicit refund with a ledger row — exactly once per run (idempotent guard). */
function refundOnce(run, reason) {
  const already = db.prepare(
    "SELECT 1 FROM credit_transactions WHERE user_id = ? AND reason = 'generation_refund' AND meta LIKE ? LIMIT 1",
  ).get(run.user_id, `%"run":"${run.id}"%`);
  if (already) return false;
  if (run.credits_spent > 0) {
    grantCredits(run.user_id, run.credits_spent, "generation_refund", {
      mode: run.mode, run: run.id, reason,
    });
  }
  return true;
}

/** Marks a failed/running run failed + refunds — returns true when it transitioned. */
function finishFailed(run, message, reason) {
  const changed = db.prepare(
    "UPDATE generation_runs SET status = 'failed', error = ?, finished_at = ? WHERE id = ? AND status NOT IN ('succeeded','failed','canceled')",
  ).run(String(message).slice(0, 500), nowIso(), run.id).changes;
  if (changed > 0) {
    db.prepare(
      "INSERT INTO generation_events (run_id, stage, message, level, payload, created_at) VALUES (?, 'run', ?, 'error', NULL, ?)",
    ).run(run.id, String(message).slice(0, 500), nowIso());
    refundOnce(run, reason);
    return true;
  }
  return false;
}

/** Called once per process start — before the HTTP listener accepts traffic. */
export function recoverOrphans() {
  const orphans = db.prepare(
    "SELECT * FROM generation_runs WHERE status IN ('queued','running')",
  ).all();

  for (const run of orphans) {
    if (run.status === "running") {
      // no worker survives a restart — the run is closed honestly, never faked
      const refunded = finishFailed(run, "The server restarted while this run was in progress. Credits were refunded automatically.", "recovered_after_restart");
      if (refunded) {
        pushNotification(run.user_id, "generation_failed", "Generation recovered",
          `Run ${run.id} was interrupted by a server restart. Your ${run.credits_spent} credits were refunded automatically.`);
      }
    }
    // queued runs were never started — they stay queued and the worker re-drives them
  }
  const requeued = orphans.filter((r) => r.status === "queued").length;
  if (orphans.length) {
    console.log(`[teka-queue] recovery: ${orphans.length - requeued} orphaned run(s) closed + refunded, ${requeued} queued run(s) re-driven`);
  }
  return orphans.length;
}

/** Starts the background worker (idempotent). */
export function startQueueWorker() {
  if (timer) return;
  timer = setInterval(() => { void drain(); }, POLL_MS);
  timer.unref();
  void drain();
}

async function drain() {
  if (draining) return;
  draining = true;
  try {
    while (inFlight < CONCURRENCY) {
      const run = db.prepare(
        "SELECT * FROM generation_runs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1",
      ).get();
      if (!run) break;
      const claimed = db.prepare(
        "UPDATE generation_runs SET status = 'running', started_at = ? WHERE id = ? AND status = 'queued'",
      ).run(nowIso(), run.id);
      if (claimed.changes === 0) break; // another worker claimed it first
      inFlight++;
      void execute(run).catch(() => { /* execute never throws */ }).finally(() => {
        inFlight--;
      });
    }
  } finally {
    draining = false;
  }
}

async function execute(run) {
  const t0 = Date.now();
  try {
    const gateway = new Gateway(db, run.id, {
      styleDirection: run.style_direction,
      language: run.language,
      mode: run.mode,
      prompt: run.prompt,
      referenceImage: visionRefs.get(run.id) ?? null,
    });
    visionRefs.delete(run.id);
    const result = await gateway.run();
    const fresh = db.prepare("SELECT * FROM generation_runs WHERE id = ?").get(run.id);
    if (!result.ok) {
      // the gateway already wrote the failed row — close the loop: refund + notify
      refundOnce(fresh ?? run, result.canceled ? "canceled" : "failed");
      pushNotification(run.user_id, result.canceled ? "generation_canceled" : "generation_failed",
        result.canceled ? "Generation canceled" : "Generation failed",
        result.canceled
          ? "The run was canceled and the credits were refunded."
          : `Error: ${result.error} Credits were refunded automatically.`);
    } else {
      pushNotification(run.user_id, "generation_succeeded", "Generation finished",
        `Run for "${fresh.mode.replace(/_/g, " ")}" succeeded — ${JSON.parse(fresh.result_pages ?? "[]").length} page(s) ready to accept in ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
      pushActivity(run.user_id, "generation.succeeded", "generation_run", run.id,
        { mode: fresh.mode, driver: fresh.driver, tokens_in: fresh.tokens_in, tokens_out: fresh.tokens_out });
    }
  } catch (err) {
    // belt & braces: the gateway itself catches, but never lose a refund
    const fresh = db.prepare("SELECT * FROM generation_runs WHERE id = ?").get(run.id);
    finishFailed(fresh ?? run, err?.message ?? String(err), "crashed");
    pushNotification(run.user_id, "generation_failed", "Generation failed",
      "An unexpected error interrupted this run. Credits were refunded automatically.");
  }
}

/** Nudges the worker after a run row is committed. Resolves immediately. */
export function enqueueGeneration() {
  void drain();
}

/** Cheap resume hook for serverless instances: drains any queued work. */
export function pokeQueue() {
  void drain();
}
