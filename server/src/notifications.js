/** Notifications — real events emitted by the server, read state persisted. */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { db } from "./db.js";
import { ah, nowIso } from "./util.js";
import { notificationShape, paginate } from "./resources.js";

export function notificationRoutes() {
  const r = Router();
  r.use(authenticate);

  r.get("/", rateLimit(), ah(async (req, res) => {
    const rows = await db.all(
      "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC",
      [req.user.id],
    );
    const page = paginate(rows, req);
    res.json({ data: page.data.map(notificationShape), meta: page.meta });
  }));

  r.post("/read-all", rateLimit(), ah(async (req, res) => {
    await db.run("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL", [nowIso(), req.user.id]);
    res.json({ message: "All notifications marked as read." });
  }));

  r.post("/:id/read", rateLimit(), ah(async (req, res) => {
    const row = await db.get("SELECT * FROM notifications WHERE id = ? AND user_id = ?", [req.params.id, req.user.id]);
    if (!row) return res.status(404).json({ message: "Notification not found.", code: "not_found" });
    if (!row.read_at) await db.run("UPDATE notifications SET read_at = ? WHERE id = ?", [nowIso(), row.id]);
    res.json(notificationShape(await db.get("SELECT * FROM notifications WHERE id = ?", [row.id])));
  }));

  return r;
}
