/**
 * TEKA UNIVERSE — GitHub Star Gate (v1.3).
 *
 * The Free plan is unlocked by starring the public repository. Verification is
 * a real upstream call against api.github.com — nothing is simulated. One
 * request per verification; results are cached briefly so retries and shared
 * IPs do not burn the rate budget. `GITHUB_TOKEN` (server-side env only, never
 * exposed to clients) raises the api.github.com budget from 60/hr to 5000/hr.
 *
 * Honesty rules:
 *  - A failed upstream check is reported as such (502), never as "not starred".
 *  - Username-based verification cannot prove the star belongs to *this*
 *    account — the spoof-proof path is GitHub OAuth (github-oauth.js), which
 *    verifies through the user's authenticated session. The username-scan
 *    limitation is documented in SECURITY.md.
 *  - Tests inject a checker via __setStarChecker; production always hits GitHub.
 */

import { Router } from "express";
import rateLimit from "./ratelimit.js";
import { authenticate } from "./auth.js";
import { ah } from "./util.js";
import {
  isStarLocked, unlockFreePlan, userRow, userShape, walletShape,
  subscriptionShape, refreshAllowance, githubAccessTokenFor,
} from "./db.js";

export const STAR_REPO = process.env.TEKA_STAR_REPO ?? "TEKAweb/TEKA-UNIVERSE";
const STAR_REPO_URL = `https://github.com/${STAR_REPO}`;
const GITHUB_USER_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;
const CACHE_TTL_MS = 60_000;
const UPSTREAM_TIMEOUT_MS = 8000;
const MAX_STAR_PAGES = 15; // honest bound: 1,500 starred repos scanned before saying so

/* short-lived result cache — absorbs double-clicks and retry storms */
const cache = new Map(); // lowercased username → { starred, at }
let upstreamChecker = defaultChecker;

/** Production checker — scans the account's public starred list on
 *  api.github.com, newest first (fresh stars surface on page 1), matching the
 *  repository by case-insensitive full_name. Page count is bounded; beyond it
 *  the verdict is honest "exhausted", never a guessed not_starred.
 *
 *  Why not `GET /users/{u}/starred/{owner}/{repo}`? Verified 2026-12-12: that
 *  shortcut answers 404 even for stars GitHub itself lists (octocat's own
 *  Hello-World included) — a false-negative trap, so the listing scan is the
 *  source of truth.
 *
 *  TEKA_STAR_FIXTURE (starred | not_starred | unreachable | exhausted)
 *  replaces the upstream call with a canned verdict — a test-only seam;
 *  production never sets it, and the default path is always the real API. */
async function defaultChecker(username) {
  const fixture = process.env.TEKA_STAR_FIXTURE;
  if (fixture) return { verdict: fixture };
  const headers = {
    "Accept": "application/vnd.github.star+json",
    "User-Agent": "TEKA-UNIVERSE/star-gate",
    ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
  };
  const target = STAR_REPO.toLowerCase();
  for (let page = 1; page <= MAX_STAR_PAGES; page++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    let res;
    try {
      res = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}/starred?per_page=100&sort=created&direction=desc&page=${page}`, {
        method: "GET",
        signal: controller.signal,
        headers,
      });
    } catch {
      return { verdict: "unreachable" };
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      // 403 = rate limited / blocked, 5xx = GitHub trouble — honest upstream failure
      return { verdict: "unreachable", status: res.status };
    }
    const rows = await res.json().catch(() => null);
    if (!Array.isArray(rows)) return { verdict: "unreachable" };
    for (const row of rows) {
      /* star+json wraps each entry as { starred_at, repo:{...} }; plain
         github+json returns the repo object directly — accept both shapes */
      const name = row?.full_name ?? row?.repo?.full_name;
      if (name && name.toLowerCase() === target) {
        return { verdict: "starred", starred_at: row?.starred_at ?? null };
      }
    }
    if (rows.length < 100) return { verdict: "not_starred" }; // end of the list, repo not in it
  }
  return { verdict: "exhausted" };
}

/** Test seam only — never used in production paths. */
export function __setStarChecker(fn) {
  upstreamChecker = fn ?? defaultChecker;
}

/** OAuth-linked accounts verify through their own GitHub session:
 *  GET /user/starred/{owner}/{repo} answers 204 (starred) / 404 (not). The
 *  username-scan spoofing path does not exist here — the identity IS GitHub's.
 *  TEKA_STAR_FIXTURE applies here too (test-only seam, same convention). */
async function tokenChecker(accessToken) {
  const fixture = process.env.TEKA_STAR_FIXTURE;
  if (fixture) return { verdict: fixture };
  const headers = {
    "Accept": "application/vnd.github+json",
    "User-Agent": "TEKA-UNIVERSE/star-gate",
    "Authorization": `Bearer ${accessToken}`,
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`https://api.github.com/user/starred/${STAR_REPO}`, {
      method: "GET", signal: controller.signal, headers,
    });
  } catch {
    return { verdict: "unreachable" };
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 204) return { verdict: "starred" };
  if (res.status === 404) return { verdict: "not_starred" };
  return { verdict: "unreachable", status: res.status };
}

async function checkStar(username) {
  const key = username.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    return { verdict: hit.verdict, cached: true };
  }
  const out = await upstreamChecker(username);
  // terminal verdicts are cached briefly so retries don't rescan the list
  if (out.verdict === "starred" || out.verdict === "not_starred" || out.verdict === "exhausted") {
    cache.set(key, { verdict: out.verdict, at: Date.now() });
  }
  return out;
}

export function starGateRoutes() {
  const r = Router();
  r.use(authenticate);

  /** Current gate status — drives the dashboard banner and settings card. */
  r.get("/github-star", rateLimit("general"), ah(async (req, res) => {
    const user = await userRow(req.user.id);
    const locked = await isStarLocked(req.user.id);
    res.json({
      repo: STAR_REPO,
      repo_url: STAR_REPO_URL,
      required: locked,
      verified: !locked,
      username: user?.github_username ?? null,
      verified_at: user?.github_star_verified_at ?? null,
    });
  }));

  /** Verify a GitHub username against the repository's stargazers.
   *  OAuth-linked accounts verify via their authenticated session
   *  instead (spoof-proof); the username parameter is then informational. */
  r.post("/github-star/verify", rateLimit("star"), ah(async (req, res) => {
    /* the stored GitHub token is AES-256-GCM encrypted at rest — decrypted
     * server-side only, never serialized to any client (secretbox.js) */
    const linkedToken = await githubAccessTokenFor(req.user.id);
    const requested = String(req.body?.username ?? "").trim();
    let username = requested;

    if (!linkedToken && !GITHUB_USER_RE.test(username)) {
      return res.status(422).json({
        message: "That does not look like a GitHub username (letters, digits and single hyphens, max 39 characters).",
        code: "validation_failed",
        errors: { username: ["invalid github username"] },
      });
    }

    const user = await userRow(req.user.id);
    if (!(await isStarLocked(req.user.id))) {
      // already active — report state honestly, grant nothing twice
      return res.json({
        verified: true, newly_unlocked: false, already_unlocked: true,
        credits_granted: 0, username: user?.github_username ?? username,
        wallet: await walletShape(req.user.id), subscription: await subscriptionShape(req.user.id),
      });
    }

    const out = linkedToken
      ? await tokenChecker(linkedToken)
      : await checkStar(username);
    if (linkedToken) username = user?.github_username ?? username;
    if (out.verdict === "unreachable") {
      return res.status(502).json({
        message: "GitHub did not answer the star check (rate limit or outage) — nothing was decided. Try again in a minute.",
        code: "github_unreachable",
      });
    }
    if (out.verdict === "exhausted") {
      return res.status(502).json({
        message: `This account has more than 1,500 starred repositories — the scan stopped at the honest bound and could not see the whole list. Nothing was decided; try again or contact support.`,
        code: "star_check_exhausted",
      });
    }
    if (out.verdict !== "starred") {
      return res.status(403).json({
        message: `GitHub says the account “${username}” is not starring ${STAR_REPO} (yet). Star the repository, then verify again — the check runs against GitHub, nothing is simulated.`,
        code: "star_not_found",
      });
    }

    const result = await unlockFreePlan(req.user.id, { username });
    await refreshAllowance(req.user.id);
    res.json({
      verified: true,
      newly_unlocked: result.unlocked,
      already_unlocked: Boolean(result.already_unlocked),
      credits_granted: result.granted,
      username,
      wallet: await walletShape(req.user.id),
      subscription: await subscriptionShape(req.user.id),
      user: userShape(await userRow(req.user.id)),
    });
  }));

  return r;
}

/** Gate middleware — 403 with an actionable code when the account owes its star. */
export const requireUnlocked = ah(async (req, res, next) => {
  if (!(await isStarLocked(req.user.id))) return next();
  res.status(403).json({
    message: `Your Free plan is one star away: star ${STAR_REPO} on GitHub and verify to unlock AI generation and your credits.`,
    code: "star_gate_locked",
    unlock: { repo: STAR_REPO, repo_url: STAR_REPO_URL, endpoint: "/me/github-star/verify" },
  });
});
