#!/usr/bin/env node
/**
 * TEKA UNIVERSE — GitHub token encryption migration (data-preserving).
 *
 * Encrypts every legacy plaintext GitHub access token in `users` with the
 * server-only TEKA_TOKEN_KEY (AES-256-GCM, see src/secretbox.js). Already
 * encrypted rows are never rewritten; nothing is deleted and no account
 * connection is removed — the migration can be re-run safely at any time.
 *
 * Key rotation: set TEKA_TOKEN_KEY to the NEW key and TEKA_TOKEN_KEY_OLD to
 * the previous one. Rows encrypted with the old key are decrypted with it
 * and re-encrypted with the new key. (TEKA_TOKEN_KEY_OLD is read ONLY by
 * this script — the running server never sees it.)
 *
 * Usage:
 *   TEKA_TOKEN_KEY=<key> node scripts/migrate-github-tokens.mjs
 *   TEKA_TOKEN_KEY=<new> TEKA_TOKEN_KEY_OLD=<old> node scripts/migrate-github-tokens.mjs [--dry-run]
 *
 * Exit codes: 0 = nothing to do / success, 1 = configuration error or
 * unreadable rows, 2 = dry-run with pending work (CI-friendly).
 */

import { initDb, db, closeStore } from "../src/db.js";
import { migrate } from "../src/store.js";
import {
  tokenEncryptionKey, decryptToken, decryptTokenWithKey, encryptToken, isEncryptedToken,
} from "../src/secretbox.js";

const DRY_RUN = process.argv.includes("--dry-run");
const NEW_KEY = tokenEncryptionKey();

if (!NEW_KEY) {
  console.error(
    "TEKA_TOKEN_KEY is not set (or invalid: needs 64 hex chars or a >= 16 char passphrase).\n" +
    "Nothing was changed. Generate one with: openssl rand -hex 32",
  );
  process.exit(1);
}

const OLD_KEY_RAW = process.env.TEKA_TOKEN_KEY_OLD ?? "";

await initDb();
await migrate();

const rows = await db.all("SELECT id, github_access_token FROM users WHERE github_access_token IS NOT NULL");
let toEncrypt = 0, toRotate = 0, already = 0, unreadable = 0;
const plan = [];

for (const row of rows) {
  const stored = row.github_access_token;
  if (!stored) continue;
  if (!isEncryptedToken(stored)) {
    toEncrypt++;
    plan.push({ id: row.id, action: "encrypt-plaintext" });
    continue;
  }
  const withNew = decryptToken(stored);
  if (withNew.error === null) {
    already++;
    continue;
  }
  if (OLD_KEY_RAW) {
    const withOld = decryptTokenWithKey(stored, OLD_KEY_RAW);
    if (withOld.error === null) {
      toRotate++;
      plan.push({ id: row.id, action: "rotate-old-key" });
      continue;
    }
  }
  unreadable++;
  plan.push({ id: row.id, action: "unreadable", error: withNew.error });
}

console.log(`scan complete: ${rows.length} token(s) — ${already} already encrypted, ${toEncrypt} plaintext, ${toRotate} to rotate, ${unreadable} unreadable`);

if (DRY_RUN) {
  for (const p of plan) console.log(`  [dry-run] ${p.action} — user ${p.id}${p.error ? ` (${p.error})` : ""}`);
  process.exit(toEncrypt + toRotate > 0 ? 2 : unreadable > 0 ? 1 : 0);
}

if (unreadable > 0) {
  console.error(
    `${unreadable} row(s) could not be decrypted with the current key${OLD_KEY_RAW ? " or TEKA_TOKEN_KEY_OLD" : ""} ` +
    "(wrong or lost key). Those rows were LEFT UNTOUCHED — no data destroyed. " +
    "Restore the original key or have the affected users re-link GitHub.",
  );
}

let applied = 0, failed = 0;
for (const p of plan) {
  if (p.action === "unreadable") continue;
  const row = await db.get("SELECT github_access_token FROM users WHERE id = ?", [p.id]);
  const source = p.action === "rotate-old-key"
    ? decryptTokenWithKey(row.github_access_token, OLD_KEY_RAW)
    : decryptToken(row.github_access_token);
  const reEncrypted = source.error === null ? encryptToken(source.plaintext) : null;
  if (!reEncrypted) {
    failed++;
    console.error(`  FAILED — user ${p.id}: re-encryption produced nothing (unexpected)`);
    continue;
  }
  await db.run("UPDATE users SET github_access_token = ? WHERE id = ?", [reEncrypted, p.id]);
  applied++;
}

console.log(`migration complete: ${applied} row(s) written, ${failed} failure(s). Existing connections preserved.`);
await closeStore();
process.exit(unreadable > 0 || failed > 0 ? 1 : 0);
