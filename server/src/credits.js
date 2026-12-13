/** Public plans + authenticated credits ledger (real, append-only history). */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { allPlans, walletShape, refreshAllowance, db, reconcileWallet } from "./db.js";
import { ah } from "./util.js";
import { transactionShape, paginate } from "./resources.js";

export function planRoutes() {
  const r = Router();
  r.get("/", rateLimit(), ah(async (_req, res) => {
    res.json({ plans: await allPlans() });
  }));
  return r;
}

export function creditRoutes() {
  const r = Router();
  r.use(authenticate);

  r.get("/", rateLimit(), ah(async (req, res) => {
    await refreshAllowance(req.user.id);
    res.json(await walletShape(req.user.id));
  }));

  r.get("/transactions", rateLimit(), ah(async (req, res) => {
    await refreshAllowance(req.user.id);
    const rows = await db.all(
      "SELECT * FROM credit_transactions WHERE user_id = ? ORDER BY id DESC",
      [req.user.id],
    );
    const page = paginate(rows, req);
    res.json({ data: page.data.map(transactionShape), meta: page.meta });
  }));

  /* Reconciliation view — the ledger is append-only; this endpoint proves
     wallet === SUM(ledger) for the caller. Never repairs, only reports. */
  r.get("/reconcile", rateLimit(), ah(async (req, res) => {
    await refreshAllowance(req.user.id);
    res.json(await reconcileWallet(req.user.id));
  }));

  return r;
}
