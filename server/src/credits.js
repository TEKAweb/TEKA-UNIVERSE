/** Public plans + authenticated credits ledger. */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { allPlans, walletShape, refreshAllowance, db } from "./db.js";
import { transactionShape, paginate } from "./resources.js";

export function planRoutes() {
  const r = Router();
  r.get("/", rateLimit(), (_req, res) => {
    res.json({ plans: allPlans() });
  });
  return r;
}

export function creditRoutes() {
  const r = Router();
  r.use(authenticate);

  r.get("/", rateLimit(), (req, res) => {
    refreshAllowance(req.user.id);
    res.json(walletShape(req.user.id));
  });

  r.get("/transactions", rateLimit(), (req, res) => {
    refreshAllowance(req.user.id);
    const rows = db.prepare(
      "SELECT * FROM credit_transactions WHERE user_id = ? ORDER BY id DESC",
    ).all(req.user.id);
    const page = paginate(rows, req);
    res.json({ data: page.data.map(transactionShape), meta: page.meta });
  });

  return r;
}
