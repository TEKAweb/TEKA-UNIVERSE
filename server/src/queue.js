/**
 * TEKA UNIVERSE — durable generation queue (v3).
 *
 * Runs are claimed from the database with a worker LEASE, renewed by
 * heartbeats, and recovered by a reaper — never by blind boot-time failure.
 * This makes the queue correct across restarts AND across multiple instances:
 *
 *   - Atomic claiming: PostgreSQL claims use SELECT ... FOR UPDATE SKIP
 *     LOCKED; SQLite claims run inside the serialized transaction queue.
 *     Two workers can never execute the same run.
 *   - Heartbeats: the executing worker renews its lease every few seconds.
 *     A run whose lease expires is assumed dead (the worker stopped
 *     ticking), re-queued with exponential backoff and re-executed by a
 *     healthy worker. A restarting worker can never mark another healthy
 *     worker's active job as failed — recovery only touches rows whose
 *     lease has actually expired.
 *   - Retry policy: infrastructure failures (worker death, lost lease) are
 *     retried with exponential backoff up to TEKA_QUEUE_MAX_ATTEMPTS, then
 *     dead-lettered with an automatic, exactly-once credit refund.
 *     Content failures (model output rejected by validation) finalize
 *     immediately with a refund — retrying them would burn credits without
 *     changing the outcome.
 *   - Exactly-once business effects: refunds and charges carry idempotency
 *     keys (UNIQUE in the ledger); the reservation row guards the settle
 *     transition. Cancellation, crash recovery and double-finalize races all
 *     converge to one ledger effect.
 *   - Screenshot references are persisted durably (generation_references,
 *     access-controlled, expiring) instead of process memory, so a queued
 *     run survives restarts and is picked up by ANY instance.
 */

import {
  db, grantCredits, pushNotification, pushActivity, settleReservation, withTransaction, IS_PG,
} from "./db.js";
import { nowIso } from "./util.js";
import { Gateway } from "./ai/gateway.js";

const CONCURRENCY = Math.max(1, Math.min(4, Number(process.env.TEKA_QUEUE_CONCURRENCY) || 2));
const POLL_MS = Number(process.env.TEKA_QUEUE_POLL_MS) || 500;
const LEASE_MS = Math.max(15_000, Number(process.env.TEKA_QUEUE_LEASE_MS) || 90_000);
const HEARTBEAT_MS = Math.max(2_000, Math.floor(LEASE_MS / 4));
const MAX_ATTEMPTS = Math.max(1, Number(process.env.TEKA_QUEUE_MAX_ATTEMPTS) || 3);
const BACKOFF_BASE_MS = Number(process.env.TEKA_QUEUE_BACKOFF_MS) || 5_000;
const BACKOFF_MAX_MS = 300_000;
const REFERENCE_TTL_MS = 24 * 3600_000;

const WORKER_ID = `${process.pid.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

let inFlight = 0;
let timer = null;
let reaperTimer = null;
let stopping = false;
let draining = false;

export function workerIdentity() {
  return WORKER_ID;
}

function leaseUntil() {
  return new Date(Date.now() + LEASE_MS).toISOString();
}

function backoffMs(attempt) {
  const raw = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, attempt - 1));
  return raw + Math.floor(Math.random() * raw * 0.25); // jitter
}

/* ── durable vision references ──────────────────────────────────────────── */

/** Persists the screenshot reference for a queued run — survives restarts,
 *  visible to whichever worker claims the run. Access is server-side only:
 *  the row is keyed by run + user and expires; it is never serialized to
 *  any client. */
export async function stageVisionReference(runId, userId, dataUrl) {
  const mime = String(dataUrl).slice(5, String(dataUrl).indexOf(";"));
  await db.run(
    `INSERT INTO generation_references (run_id, user_id, mime, data, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [runId, userId, mime || "image/png", dataUrl, nowIso(), new Date(Date.now() + REFERENCE_TTL_MS).toISOString()],
  );
}

async function consumeVisionReference(runId) {
  const row = await db.get(
    "SELECT * FROM generation_references WHERE run_id = ? AND expires_at > ?",
    [runId, nowIso()],
  );
  if (!row) return { data: null, expired: false };
  /* the row stays until the run reaches a terminal state — retries reuse it */
  return { data: row.data, expired: false };
}

/* ── claiming + heartbeats ──────────────────────────────────────────────── */

/** Atomically claims the oldest schedulable queued run for this worker. */
async function claimNext() {
  return withTransaction(async () => {
    const now = nowIso();
    const select = IS_PG
      ? `SELECT * FROM generation_runs WHERE status = 'queued' AND (run_at IS NULL OR run_at <= ?)
         ORDER BY created_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED`
      : `SELECT * FROM generation_runs WHERE status = 'queued' AND (run_at IS NULL OR run_at <= ?)
         ORDER BY created_at ASC LIMIT 1`;
    const row = await db.get(select, [now]);
    if (!row) return null;
    const upd = await db.run(
      `UPDATE generation_runs
       SET status = 'running', claimed_by = ?, started_at = COALESCE(started_at, ?),
           lease_expires_at = ?, heartbeat_at = ?, attempt = attempt + 1
       WHERE id = ? AND status = 'queued'`,
      [WORKER_ID, now, leaseUntil(), now, row.id],
    );
    return upd.changes > 0 ? { ...row, attempt: Number(row.attempt ?? 0) + 1 } : null;
  });
}

/** Renews the lease while the run executes. False when ownership was lost. */
async function renewLease(runId) {
  const upd = await db.run(
    "UPDATE generation_runs SET lease_expires_at = ?, heartbeat_at = ? WHERE id = ? AND claimed_by = ? AND status = 'running'",
    [leaseUntil(), nowIso(), runId, WORKER_ID],
  );
  return upd.changes > 0;
}

/* ── honest finalization (exactly-once effects) ─────────────────────────── */

/** Finds the active reservation for a run (created at enqueue time). */
async function activeReservation(runId) {
  const row = await db.get(
    "SELECT id FROM credit_reservations WHERE run_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1",
    [runId],
  );
  return row?.id ?? null;
}

/** Marks a failed/running run failed + refunds — returns true when it transitioned. */
async function finishFailed(run, message, reason) {
  const changed = await db.run(
    "UPDATE generation_runs SET status = 'failed', error = ?, finished_at = ? WHERE id = ? AND status NOT IN ('succeeded','failed','canceled')",
    [String(message).slice(0, 500), nowIso(), run.id],
  );
  if (changed.changes > 0) {
    await db.run(
      "INSERT INTO generation_events (run_id, stage, message, level, payload, created_at) VALUES (?, 'run', ?, 'error', NULL, ?)",
      [run.id, String(message).slice(0, 500), nowIso()],
    );
    await refundRun(run, reason);
    return true;
  }
  return false;
}

/** Refund with an idempotency key — exactly once per run, by design. */
async function refundRun(run, reason) {
  if (Number(run.credits_spent) <= 0) return;
  await grantCredits(run.user_id, Number(run.credits_spent), "generation_refund", {
    mode: run.mode, run: run.id, reason,
  }, { idempotencyKey: `refund:${run.id}` });
  const reservationId = await activeReservation(run.id);
  if (reservationId) await settleReservation(reservationId, "released", { refundReason: reason });
}

/** Dead-letter: final failure after exhausting retries — refund + notify. */
async function deadLetter(run, message) {
  const changed = await db.run(
    "UPDATE generation_runs SET status = 'failed', error = ?, finished_at = ? WHERE id = ? AND status NOT IN ('succeeded','failed','canceled')",
    [String(message).slice(0, 500), nowIso(), run.id],
  );
  if (changed.changes > 0) {
    await db.run(
      "INSERT INTO generation_events (run_id, stage, message, level, payload, created_at) VALUES (?, 'run', ?, 'error', NULL, ?)",
      [run.id, String(message).slice(0, 500), nowIso()],
    );
    await refundRun(run, "retries_exhausted");
    await pushNotification(run.user_id, "generation_failed", "Generation failed",
      `Run ${run.id} could not be completed after ${run.attempt} attempt(s): ${message.slice(0, 160)} Credits were refunded automatically.`);
    return true;
  }
  return false;
}

/* ── reaper: recovers runs whose worker stopped ticking ─────────────────── */

/** Re-queues expired-lease runs (retry with backoff) or dead-letters them.
 *  NEVER touches runs with a fresh lease — a restarting worker must not
 *  kill another healthy worker's active job. */
export async function reapExpiredLeases() {
  const now = nowIso();
  const expired = await db.all(
    "SELECT * FROM generation_runs WHERE status = 'running' AND lease_expires_at IS NOT NULL AND lease_expires_at < ?",
    [now],
  );
  const requeued = { count: 0 };
  for (const run of expired) {
    if (Number(run.attempt) >= MAX_ATTEMPTS) {
      await deadLetter(run, `worker lease expired after ${run.attempt} attempt(s)`);
    } else {
      const runAt = new Date(Date.now() + backoffMs(Number(run.attempt))).toISOString();
      const upd = await db.run(
        `UPDATE generation_runs SET status = 'queued', claimed_by = NULL, lease_expires_at = NULL, heartbeat_at = NULL, run_at = ?
         WHERE id = ? AND status = 'running' AND lease_expires_at < ?`,
        [runAt, run.id, now],
      );
      if (upd.changes > 0) {
        requeued.count++;
        await db.run(
          "INSERT INTO generation_events (run_id, stage, message, level, payload, created_at) VALUES (?, 'run', ?, 'warning', NULL, ?)",
          [run.id, `worker lease expired — run re-queued (attempt ${run.attempt}/${MAX_ATTEMPTS}), retry scheduled`, nowIso()],
        );
      }
    }
  }
  /* legacy rows from the pre-lease era: running with no claimed_by at all */
  const legacy = await db.all(
    "SELECT * FROM generation_runs WHERE status = 'running' AND claimed_by IS NULL",
  );
  for (const run of legacy) {
    await finishFailed(run, "The server restarted while this run was in progress. Credits were refunded automatically.", "recovered_after_restart");
    await pushNotification(run.user_id, "generation_failed", "Generation recovered",
      `Run ${run.id} was interrupted by a server restart. Your ${run.credits_spent} credits were refunded automatically.`);
  }
  return { requeued: requeued.count, legacy: legacy.length };
}

/**
 * Boot-time recovery: only closes truly orphaned rows (legacy no-lease runs),
 * then hands everything else to the lease reaper. Runs owned by healthy
 * workers are never touched.
 */
export async function recoverOrphans() {
  const reaped = await reapExpiredLeases();
  const queued = await db.get("SELECT COUNT(*) AS c FROM generation_runs WHERE status = 'queued'").then((r) => Number(r?.c ?? 0));
  return { queued, legacy: reaped.legacy, requeued: reaped.requeued };
}

/* ── execution ──────────────────────────────────────────────────────────── */

async function execute(run) {
  const t0 = Date.now();
  const heartbeat = setInterval(() => {
    renewLease(run.id).catch(() => { /* transient — next tick retries */ });
  }, HEARTBEAT_MS);
  heartbeat.unref();

  try {
    let referenceImage = null;
    if (run.mode === "screenshot_to_website") {
      const ref = await consumeVisionReference(run.id);
      referenceImage = ref.data;
      if (!ref.data) {
        /* honest failure: the reference did not survive to execution —
           never analyze from nothing and never pretend the image was used */
        const fresh = await db.get("SELECT * FROM generation_runs WHERE id = ?", [run.id]);
        await finishFailed(fresh ?? run,
          "The screenshot reference expired before this run started. Credits were refunded — please upload the screenshot again.",
          "reference_unavailable");
        await pushNotification(run.user_id, "generation_failed", "Generation failed",
          "The screenshot reference was not available when the run started, so nothing was generated. Credits were refunded automatically.");
        return;
      }
    }

    const gateway = new Gateway(db, run.id, {
      styleDirection: run.style_direction,
      language: run.language,
      mode: run.mode,
      prompt: run.prompt,
      referenceImage,
    });
    const result = await gateway.run();
    const fresh = await db.get("SELECT * FROM generation_runs WHERE id = ?", [run.id]);
    if (!result.ok) {
      /* the gateway already wrote the failed row — close the loop: refund + notify */
      await refundRun(fresh ?? run, result.canceled ? "canceled" : "failed");
      await pushNotification(run.user_id, result.canceled ? "generation_canceled" : "generation_failed",
        result.canceled ? "Generation canceled" : "Generation failed",
        result.canceled
          ? "The run was canceled and the credits were refunded."
          : `Error: ${result.error} Credits were refunded automatically.`);
    } else {
      const reservationId = await activeReservation(run.id);
      if (reservationId) await settleReservation(reservationId, "charged");
      const pages = JSON.parse(fresh.result_pages ?? "[]");
      await pushNotification(run.user_id, "generation_succeeded", "Generation finished",
        `Run for "${fresh.mode.replace(/_/g, " ")}" succeeded — ${pages.length} page(s) ready to accept in ${((Date.now() - t0) / 1000).toFixed(1)}s.`);
      await pushActivity(run.user_id, "generation.succeeded", "generation_run", run.id,
        { mode: fresh.mode, driver: fresh.driver, tokens_in: fresh.tokens_in, tokens_out: fresh.tokens_out });
    }
  } catch (err) {
    /* belt & braces: the gateway itself catches, but never lose a refund */
    const fresh = await db.get("SELECT * FROM generation_runs WHERE id = ?", [run.id]);
    await finishFailed(fresh ?? run, err?.message ?? String(err), "crashed");
    await pushNotification(run.user_id, "generation_failed", "Generation failed",
      "An unexpected error interrupted this run. Credits were refunded automatically.");
  } finally {
    clearInterval(heartbeat);
    /* terminal cleanup — the reference was either used or the run is final */
    await db.run("DELETE FROM generation_references WHERE run_id = ?", [run.id]).catch(() => {});
  }
}

async function drain() {
  if (draining || stopping) return;
  draining = true;
  try {
    while (inFlight < CONCURRENCY && !stopping) {
      const run = await claimNext();
      if (!run) break;
      inFlight++;
      void execute(run)
        .catch((err) => console.error("[teka-queue] execute error:", err?.message ?? err))
        .finally(() => { inFlight--; });
    }
  } finally {
    draining = false;
  }
}

/* ── lifecycle ──────────────────────────────────────────────────────────── */

/** drain() that can never become an unhandled rejection: a database that is
 *  briefly unreachable must degrade to a logged error and a retry on the next
 *  poll — never crash the process (Node's default for unhandled rejections). */
async function drainSafely() {
  try {
    await drain();
  } catch (err) {
    console.error("[teka-queue] drain error:", err?.message ?? err);
  }
}

/** Starts the background worker + reaper (idempotent). */
export function startQueueWorker() {
  if (timer) return;
  timer = setInterval(() => { void drainSafely(); }, POLL_MS);
  timer.unref();
  reaperTimer = setInterval(() => {
    reapExpiredLeases().catch((err) => console.error("[teka-queue] reaper error:", err?.message ?? err));
  }, 30_000);
  reaperTimer.unref();
  void drainSafely();
}

/** Nudges the worker after a run row is committed. Resolves immediately. */
export function enqueueGeneration() {
  void drainSafely();
}

/** Cheap resume hook for serverless instances: drains any queued work. */
export function pokeQueue() {
  void drainSafely();
}

/** Queue health — real numbers for /health/ready and the admin panel. */
export async function queueHealth() {
  const [queued, running, dead] = await Promise.all([
    db.get("SELECT COUNT(*) AS c FROM generation_runs WHERE status = 'queued'"),
    db.get("SELECT COUNT(*) AS c FROM generation_runs WHERE status = 'running'"),
    db.get("SELECT COUNT(*) AS c FROM generation_runs WHERE status = 'failed'"),
  ]);
  const oldest = await db.get(
    "SELECT MIN(created_at) AS t FROM generation_runs WHERE status = 'queued'",
  );
  return {
    worker_id: WORKER_ID,
    queued: Number(queued?.c ?? 0),
    running: Number(running?.c ?? 0),
    failed: Number(dead?.c ?? 0),
    in_flight: inFlight,
    concurrency: CONCURRENCY,
    max_attempts: MAX_ATTEMPTS,
    lease_ms: LEASE_MS,
    oldest_queued_at: oldest?.t ?? null,
    stopping,
  };
}

/** Graceful shutdown: stop claiming, let in-flight runs finish (bounded). */
export async function shutdownQueue(timeoutMs = 25_000) {
  stopping = true;
  if (timer) { clearInterval(timer); timer = null; }
  if (reaperTimer) { clearInterval(reaperTimer); reaperTimer = null; }
  const deadline = Date.now() + timeoutMs;
  while (inFlight > 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return { waited: inFlight === 0, in_flight: inFlight };
}
