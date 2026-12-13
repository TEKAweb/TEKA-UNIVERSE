/**
 * TEKA UNIVERSE — secretbox: at-rest encryption for server-only secrets.
 *
 * Currently protects: GitHub OAuth access tokens (users.github_access_token).
 *
 * Key management
 *  - TEKA_TOKEN_KEY is SERVER-SIDE env only — never committed, never sent to
 *    any client, never mirrored to the external database. Accepted values:
 *      · a 64-character hex string → used directly as the AES-256 key;
 *      · any other passphrase of >= 16 characters → scrypt-derived into a
 *        32-byte key with the fixed application salt below.
 *  - Rotation: run scripts/migrate-github-tokens.mjs with TEKA_TOKEN_KEY set
 *    to the NEW key and TEKA_TOKEN_KEY_OLD set to the previous one — every
 *    re-encryptable row is decrypted with the old key and re-encrypted with
 *    the new one. Connections are preserved; nothing is deleted.
 *  - Missing key → fail closed: new tokens are NOT persisted (the column
 *    stores NULL) and encrypted values cannot be read. The GitHub account
 *    LINK itself is unaffected — sign-in, unlink and identity storage keep
 *    working; only token-dependent features degrade honestly. Existing
 *    plaintext values are never silently destroyed.
 *
 * Ciphertext format (ASCII-safe for the TEXT column):
 *   v1.<iv>.<tag>.<ct>   — base64url components, 12-byte random IV per value,
 *   AES-256-GCM with its auth tag. The "v1." prefix also identifies encrypted
 *   values, so legacy plaintext rows can be detected and upgraded safely.
 */

import { createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const KEY_SALT = "teka-universe/github-token-encryption/v1";
const VERSION = "v1";
const MIN_PASSPHRASE_LENGTH = 16;

let cached = { raw: null, key: null }; // derive once per process per key value

/** The derived AES-256 key, or null when TEKA_TOKEN_KEY is unset/invalid. */
export function tokenEncryptionKey() {
  const raw = process.env.TEKA_TOKEN_KEY ?? "";
  if (!raw) return null;
  if (cached.raw === raw) return cached.key;
  let key = null;
  try {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      key = Buffer.from(raw, "hex");
    } else if (raw.length >= MIN_PASSPHRASE_LENGTH) {
      key = scryptSync(raw, KEY_SALT, 32);
    }
    if (key && key.length !== 32) key = null; // hex input decoded to the wrong size
  } catch {
    key = null;
  }
  cached = { raw, key };
  return key;
}

/** Capability truth for /status and startup logs — never a secret itself. */
export function tokenEncryptionEnabled() {
  return tokenEncryptionKey() !== null;
}

const VERSION_RE = /^v\d+\./;

/** True when the stored value carries the encryption version prefix. */
export function isEncryptedToken(value) {
  return typeof value === "string" && value.startsWith(`${VERSION}.`);
}

function b64url(buf) {
  return Buffer.from(buf).toString("base64url");
}

/** AES-256-GCM encrypt. Returns the v1 ciphertext string, or null when the
 *  deployment has no encryption key (callers must then store NULL instead). */
export function encryptToken(plaintext) {
  const key = tokenEncryptionKey();
  if (!key) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
  return [VERSION, b64url(iv), b64url(cipher.getAuthTag()), b64url(ct)].join(".");
}

/** Decrypts a stored value. Never throws — every outcome is explicit:
 *  - { plaintext, legacy: false, error: null }  → encrypted value decrypted
 *  - { plaintext, legacy: true,  error: null }  → pre-encryption plaintext
 *  - { plaintext: null, error }                 → unreadable (missing/wrong
 *    key, tampered tag, malformed input). Callers treat this as absent and
 *    log honestly; the stored value is never deleted by the read path. */
export function decryptToken(value) {
  if (value === null || value === undefined || value === "") {
    return { plaintext: null, legacy: false, error: null };
  }
  if (!isEncryptedToken(value)) {
    /* a versioned value we do not understand is NEVER passed through as a
       token — it would silently smuggle foreign ciphertext into use */
    if (VERSION_RE.test(String(value))) {
      return { plaintext: null, legacy: false, error: "unsupported_version" };
    }
    return { plaintext: String(value), legacy: true, error: null };
  }
  const key = tokenEncryptionKey();
  if (!key) return { plaintext: null, legacy: false, error: "key_missing" };
  const [version, ivB64, tagB64, ctB64] = String(value).split(".");
  if (version !== VERSION || !ivB64 || !tagB64 || !ctB64) {
    return { plaintext: null, legacy: false, error: "malformed" };
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64url"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const pt = Buffer.concat([decipher.update(Buffer.from(ctB64, "base64url")), decipher.final()]);
    return { plaintext: pt.toString("utf8"), legacy: false, error: null };
  } catch {
    return { plaintext: null, legacy: false, error: "decrypt_failed" };
  }
}

/** Decrypts with a candidate key WITHOUT touching process env — used by the
 *  migration script for key rotation (TEKA_TOKEN_KEY_OLD). Accepts a 32-byte
 *  buffer, a 64-char hex key or a passphrase (scrypt-derived, same salt). */
export function decryptTokenWithKey(value, keyMaterial) {
  if (!isEncryptedToken(value)) {
    if (VERSION_RE.test(String(value))) {
      return { plaintext: null, legacy: false, error: "unsupported_version" };
    }
    return { plaintext: String(value), legacy: true, error: null };
  }
  let key = keyMaterial;
  try {
    if (typeof key === "string") {
      key = /^[0-9a-fA-F]{64}$/.test(key)
        ? Buffer.from(key, "hex")
        : (key.length >= MIN_PASSPHRASE_LENGTH ? scryptSync(key, KEY_SALT, 32) : null);
    }
  } catch {
    key = null;
  }
  if (!Buffer.isBuffer(key) || key.length !== 32) return { plaintext: null, legacy: false, error: "key_missing" };
  const [version, ivB64, tagB64, ctB64] = String(value).split(".");
  if (version !== VERSION || !ivB64 || !tagB64 || !ctB64) {
    return { plaintext: null, legacy: false, error: "malformed" };
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64url"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const pt = Buffer.concat([decipher.update(Buffer.from(ctB64, "base64url")), decipher.final()]);
    return { plaintext: pt.toString("utf8"), legacy: false, error: null };
  } catch {
    return { plaintext: null, legacy: false, error: "decrypt_failed" };
  }
}

/** Constant-time comparison helper for the test suite. */
export function keysEqual(a, b) {
  const ba = typeof a === "string" ? Buffer.from(a) : a;
  const bb = typeof b === "string" ? Buffer.from(b) : b;
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
