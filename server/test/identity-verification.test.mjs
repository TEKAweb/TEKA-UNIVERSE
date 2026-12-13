/**
 * TEKA UNIVERSE — identity verification + secretbox unit tests.
 * Pure-function coverage for the security hotfix: only GitHub's VERIFIED
 * email records may drive account resolution, and tokens never travel
 * unencrypted at rest.
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

const { selectVerifiedEmail } = await import("../src/github-oauth.js");
const {
  encryptToken, decryptToken, decryptTokenWithKey, isEncryptedToken,
  tokenEncryptionKey, tokenEncryptionEnabled,
} = await import("../src/secretbox.js");

const KEY = "ab".repeat(32); // 64 hex chars → direct AES-256 key

describe("selectVerifiedEmail — verified records only", () => {
  test("primary verified email wins", () => {
    const chosen = selectVerifiedEmail(
      { email: "public@example.com" },
      [
        { email: "secondary@example.com", primary: false, verified: true },
        { email: "primary@example.com", primary: true, verified: true },
      ],
    );
    assert.equal(chosen, "primary@example.com");
  });

  test("any verified email is the fallback when no primary exists", () => {
    const chosen = selectVerifiedEmail(
      { email: null },
      [
        { email: "one@example.com", primary: false, verified: true },
        { email: "two@example.com", primary: false, verified: true },
      ],
    );
    assert.ok(chosen === "one@example.com" || chosen === "two@example.com");
  });

  test("the public profile email is trusted ONLY when the verified records confirm it", () => {
    // public email present and confirmed by the verified list → usable
    const confirmed = selectVerifiedEmail(
      { email: "public@example.com" },
      [{ email: "public@example.com", primary: false, verified: true }],
    );
    assert.equal(confirmed, "public@example.com");

    // public email present but NOT in the verified list → never trusted
    const unconfirmed = selectVerifiedEmail(
      { email: "public@example.com" },
      [],
    );
    assert.equal(unconfirmed, null, "unverified data must never decide account ownership");
  });

  test("an unverified email list yields null even when it looks primary", () => {
    const chosen = selectVerifiedEmail(
      { email: "unverified@example.com" },
      [
        { email: "unverified@example.com", primary: true, verified: false },
        { email: "still-unverified@example.com", primary: false, verified: false },
      ],
    );
    assert.equal(chosen, null);
  });

  test("private-visibility emails are used when verified (the user:email scope)", () => {
    const chosen = selectVerifiedEmail(
      { email: null },
      [{ email: "hidden@example.com", primary: true, verified: true, visibility: "private" }],
    );
    assert.equal(chosen, "hidden@example.com");
  });

  test("malformed inputs degrade honestly to null", () => {
    assert.equal(selectVerifiedEmail(null, null), null);
    assert.equal(selectVerifiedEmail({}, []), null);
    assert.equal(selectVerifiedEmail({ email: "x@example.com" }, [{ email: "" , primary: true, verified: true }]), null);
    assert.equal(selectVerifiedEmail({ email: "x@example.com" }, "not-an-array"), null);
    assert.equal(selectVerifiedEmail({ email: 42 }, [{ email: 42, verified: true }]), null);
  });
});

describe("secretbox — AES-256-GCM at-rest protection", () => {
  test("roundtrip with a hex key", () => {
    process.env.TEKA_TOKEN_KEY = KEY;
    assert.equal(tokenEncryptionEnabled(), true);
    const ct = encryptToken("gho_secret_value");
    assert.ok(ct.startsWith("v1."), "ciphertext carries the version prefix");
    assert.equal(ct.includes("gho_secret_value"), false);
    const out = decryptToken(ct);
    assert.equal(out.error, null);
    assert.equal(out.legacy, false);
    assert.equal(out.plaintext, "gho_secret_value");
  });

  test("roundtrip with a passphrase key (scrypt-derived)", () => {
    process.env.TEKA_TOKEN_KEY = "correct horse battery staple 42";
    const ct = encryptToken("second-secret");
    const out = decryptToken(ct);
    assert.equal(out.plaintext, "second-secret");
    // the hex-key ciphertext must NOT decrypt under the passphrase key
    const hexCiphertext = (() => {
      process.env.TEKA_TOKEN_KEY = KEY;
      const c = encryptToken("hex-keyed-secret");
      process.env.TEKA_TOKEN_KEY = "correct horse battery staple 42";
      return c;
    })();
    assert.equal(decryptToken(hexCiphertext).error, "decrypt_failed", "a wrong key never yields plaintext");
    process.env.TEKA_TOKEN_KEY = KEY;
  });

  test("unique IVs per encryption — same plaintext, different ciphertext", () => {
    process.env.TEKA_TOKEN_KEY = KEY;
    const a = encryptToken("same-input");
    const b = encryptToken("same-input");
    assert.notEqual(a, b);
    assert.equal(decryptToken(a).plaintext, decryptToken(b).plaintext);
  });

  test("legacy plaintext values are detected, never destroyed", () => {
    const out = decryptToken("gho_legacy_plaintext");
    assert.equal(out.legacy, true);
    assert.equal(out.plaintext, "gho_legacy_plaintext");
    assert.equal(out.error, null);
    assert.equal(isEncryptedToken("gho_legacy_plaintext"), false);
    assert.equal(decryptToken(null).plaintext, null);
    assert.equal(decryptToken("").plaintext, null);
    assert.equal(decryptToken(undefined).plaintext, null);
  });

  test("tampered ciphertext fails closed with an explicit error", () => {
    const ct = encryptToken("tamper-check");
    const parts = ct.split(".");
    const ct2 = [parts[0], parts[1], parts[2], Buffer.from("tampered payload").toString("base64url")].join(".");
    const out = decryptToken(ct2);
    assert.equal(out.plaintext, null);
    assert.equal(out.error, "decrypt_failed");

    const malformed = decryptToken("v1.garbage");
    assert.equal(malformed.error, "malformed");
    assert.equal(decryptToken("v2.aa.bb.cc").error, "unsupported_version", "a future version is never passed through as a token");
  });

  test("missing or invalid key fails closed on encrypt, explicit error on decrypt", () => {
    delete process.env.TEKA_TOKEN_KEY;
    assert.equal(tokenEncryptionKey(), null);
    assert.equal(tokenEncryptionEnabled(), false);
    assert.equal(encryptToken("no-key"), null, "never persists an unprotectable secret");
    // an encrypted value with no key answers honestly instead of throwing
    process.env.TEKA_TOKEN_KEY = KEY;
    const ct = encryptToken("later");
    delete process.env.TEKA_TOKEN_KEY;
    const out = decryptToken(ct);
    assert.equal(out.plaintext, null);
    assert.equal(out.error, "key_missing");
    process.env.TEKA_TOKEN_KEY = KEY;
  });

  test("short passphrases are rejected — no weak keys", () => {
    process.env.TEKA_TOKEN_KEY = "short";
    assert.equal(tokenEncryptionKey(), null);
    process.env.TEKA_TOKEN_KEY = KEY;
  });

  test("rotation helper decrypts with the old passphrase key", () => {
    const OLD = "the-old-key-passphrase-01";
    const NEW = "the-new-key-passphrase-02";
    process.env.TEKA_TOKEN_KEY = OLD;
    const ct = encryptToken("rotate-me");
    const out = decryptTokenWithKey(ct, NEW);
    assert.equal(out.error, "decrypt_failed", "the new key alone cannot read the old value");
    const rotated = decryptTokenWithKey(ct, OLD);
    assert.equal(rotated.plaintext, "rotate-me");
    process.env.TEKA_TOKEN_KEY = NEW;
    assert.equal(decryptToken(ct).error, "decrypt_failed");
    process.env.TEKA_TOKEN_KEY = OLD;
    delete process.env.TEKA_TOKEN_KEY;
  });
});
