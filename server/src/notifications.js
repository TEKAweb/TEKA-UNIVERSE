/** Notifications — real events emitted by the server, read state persisted. */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { db } from "./db.js";
import { notificationShape, paginate } from "./resources.js";

export function notificationRoutes() {
  const r = Router();
  r.use(authenticate);

  r.get("/", rateLimit(), (req, res) => {
    const rows = db.prepare(
      "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC",
    ).all(req.user.id);
    const page = paginate(rows, req);
    res.json({ data: page.data.map(notificationShape), meta: page.meta });
  });

  r.post("/read-all", rateLimit(), (req, res) => {
    db.prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL").run(nowIso(), req.user.id);
    res.json({ message: "All notifications marked as read." });
  });

  r.post("/:id/read", rateLimit(), (req, res) => {
    const row = db.prepare("SELECT * FROM notifications WHERE id = ? AND user_id = ?").get(req.params.id, req.user.id);
    if (!row) return res.status(404).json({ message: "Notification not found.", code: "not_found" });
    if (!row.read_at) db.prepare("UPDATE notifications SET read_at = ? WHERE id = ?").run(nowIso(), row.id);
    res.json(notificationShape(db.prepare("SELECT * FROM notifications WHERE id = ?").get(row.id)));
  });

  return r;
}

import { nowIso } from "./util.js";
