/**
 * TEKA UNIVERSE — system leases (distributed coordination without new deps).
 *
 * Periodic work (external DB sync, maintenance sweeps, queue reaping) must
 * run on exactly ONE instance at a time even when the API scales out.
 * `acquireOrRenewLease` is an atomic test-and-set on a database row:
 * the first instance to claim becomes the leader until the lease expires;
 * every other instance gets `false` and skips the work this tick.
 *
 * Liveness: each renewal extends the expiry; a dead leader's lease expires
 * within one TTL and any other instance takes over automatically.
 */

import { db, withTransaction, IS_PG } from "./db.js";
import { nowIso } from "./util.js";
import { randomBytes } from "node:crypto";

const PROCESS_HOLDER = `${process.pid.toString(36)}-${randomBytes(4).toString("hex")}`;

export function currentHolder() {
  return PROCESS_HOLDER;
}

/**
 * Tries to acquire or renew the named lease for this process.
 * Resolves true when THIS process holds the lease after the call.
 */
export async function acquireOrRenewLease(name, ttlMs = 60_000) {
  const now = nowIso();
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  return withTransaction(async () => {
    const row = await db.get(`SELECT * FROM system_leases WHERE name = ?${IS_PG ? " FOR UPDATE" : ""}`, [name]);
    if (!row) {
      await db.run(
        "INSERT INTO system_leases (name, holder, expires_at, renewed_at) VALUES (?, ?, ?, ?)",
        [name, PROCESS_HOLDER, expiresAt, now],
      );
      return true;
    }
    if (row.holder === PROCESS_HOLDER || row.expires_at <= now) {
      await db.run(
        "UPDATE system_leases SET holder = ?, expires_at = ?, renewed_at = ? WHERE name = ?",
        [PROCESS_HOLDER, expiresAt, now, name],
      );
      return true;
    }
    return false; // another healthy instance leads
  });
}
