/**
 * TEKA UNIVERSE — personalization + dashboard data-correctness tests.
 *
 * Phase 5 (security hotfix): theme presets are validated against the REAL
 * registry (32 presets), unknown ids are rejected, partial ui_prefs updates
 * survive, and settings follow the user across sessions and devices.
 *
 * Phase 6: project pinning persists and orders, the 14-day chart reads real
 * database records with honest zeros, and the generation metric is an
 * "attempt" metric — every run counts, whatever its status — with an
 * auditable status_breakdown. No invented statistics anywhere.
 */

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { childDbEnv } from "./db-scope.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

/* in-process import for the registry sync test (no DB needed) */
const { THEME_PRESET_IDS, sanitizeStudioPrefs } = await import("../src/me.js");

/* ────────────────────────── HTTP surface ────────────────────────── */

function bootServer(extraEnv = {}) {
  const scratch = mkdtempSync(join(tmpdir(), "teka-persona-"));
  const PORT = 4700 + Math.floor(Math.random() * 300);
  const BASE = `http://127.0.0.1:${PORT}/api/v1`;
  const childEnv = { ...childDbEnv() };
  const server = spawn(process.execPath, [join(root, "src", "index.js")], {
    env: {
      ...process.env, ...childEnv,
      PORT: String(PORT), TEKA_DATA_DIR: scratch,
      TEKA_STATIC_DIR: join(root, "does-not-exist"),
      TEKA_STAR_FIXTURE: "starred",
      TEKA_LOCAL_ONLY: "1",
      ...extraEnv,
      ...(childEnv.DATABASE_URL ? { DATABASE_URL: childEnv.DATABASE_URL } : {}),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", (d) => process.stderr.write(`[persona] ${d}`));
  return {
    server, BASE, scratch,
    async wait() {
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline) {
        if (await fetch(`${BASE}/health`).then((r) => r.ok).catch(() => false)) return;
        await new Promise((r) => setTimeout(r, 150));
      }
      throw new Error("personalization server did not start");
    },
    stop() {
      server.kill("SIGTERM");
      setTimeout(() => rmSync(scratch, { recursive: true, force: true }), 300);
    },
  };
}

async function api(BASE, path, { method = "GET", token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  let json = null;
  try { json = await res.json(); } catch { /* html */ }
  return { status: res.status, body: json };
}

async function registerUnlocked(BASE, email, name = "Persona Tester") {
  const r = await api(BASE, "/auth/register", { method: "POST", body: { name, email, password: "supersecret1" } });
  assert.equal(r.status, 201);
  const token = r.body.token;
  const v = await api(BASE, "/me/github-star/verify", { method: "POST", token, body: { username: email.split("@")[0] } });
  assert.equal(v.status, 200);
  return token;
}

let s;
let token;
let email = "persona@test.teka";

before(async () => {
  s = bootServer();
  await s.wait();
  token = await registerUnlocked(s.BASE, email);
});

after(() => { s?.stop(); });

/* ───────────────── Phase 5: preset registry validation ───────────────── */

describe("theme preset validation", () => {
  test("the server registry mirrors the frontend registry exactly (32 presets)", () => {
    const source = readFileSync(join(root, "..", "frontend", "src", "design-system", "themes.ts"), "utf8");
    const frontendIds = [...source.matchAll(/id: "([a-z0-9-]+)"/g)].map((m) => m[1]);
    assert.equal(frontendIds.length, 32, `frontend registry holds 32 presets, found ${frontendIds.length}`);
    const serverIds = [...THEME_PRESET_IDS].sort();
    assert.deepEqual(serverIds, [...new Set(frontendIds)].sort(), "server and frontend preset registries must match 1:1");
    assert.equal(serverIds.length, 32);
  });

  test("every one of the 32 presets is accepted by PATCH /me", async () => {
    const ids = [...THEME_PRESET_IDS];
    for (const id of ids) {
      const r = await api(s.BASE, "/me", { method: "PATCH", token, body: { theme_preset: id } });
      assert.equal(r.status, 200, `preset ${id} must be accepted`);
      assert.equal(r.body.theme_preset, id);
    }
  });

  test("unknown preset ids are rejected with 422 and nothing is stored", async () => {
    for (const bad of ["totally-made-up", "NeBula", "nebula ", "../../etc", "", "velvet-wine-extra", "var(--x)"]) {
      const r = await api(s.BASE, "/me", { method: "PATCH", token, body: { theme_preset: bad } });
      assert.equal(r.status, 422, `unknown preset ${JSON.stringify(bad)} must be rejected`);
      assert.ok(r.body.errors.theme_preset);
    }
    const me = await api(s.BASE, "/me", { token });
    assert.equal(me.body.user.theme_preset, "frost-light", "the last valid preset is untouched by invalid attempts");
  });

  test("theme_preset: null resets the selection", async () => {
    const r = await api(s.BASE, "/me", { method: "PATCH", token, body: { theme_preset: null } });
    assert.equal(r.status, 200);
    assert.equal(r.body.theme_preset, null);
  });
});

describe("ui prefs validation + persistence", () => {
  test("all density values are accepted", async () => {
    for (const density of ["compact", "comfortable", "spacious"]) {
      const r = await api(s.BASE, "/me", { method: "PATCH", token, body: { ui_prefs: { density } } });
      assert.equal(r.status, 200, `density ${density} must be accepted`);
      assert.equal(r.body.ui_prefs.density, density);
    }
    const bad = await api(s.BASE, "/me", { method: "PATCH", token, body: { ui_prefs: { density: "cozy" } } });
    assert.equal(bad.status, 422);
  });

  test("font scale boundaries: 0.85 and 1.35 accepted, 0.84 and 1.36 rejected", async () => {
    for (const fs of [0.85, 0.9, 1, 1.1, 1.2, 1.35]) {
      const r = await api(s.BASE, "/me", { method: "PATCH", token, body: { ui_prefs: { font_scale: fs } } });
      assert.equal(r.status, 200, `font_scale ${fs} must be accepted`);
      assert.equal(r.body.ui_prefs.font_scale, fs);
    }
    for (const fs of [0.84, 1.36, "big", NaN]) {
      const r = await api(s.BASE, "/me", { method: "PATCH", token, body: { ui_prefs: { font_scale: fs } } });
      assert.equal(r.status, 422, `font_scale ${String(fs)} must be rejected`);
    }
  });

  test("all motion levels are accepted", async () => {
    for (const motion of ["vivid", "standard", "calm", "minimal"]) {
      const r = await api(s.BASE, "/me", { method: "PATCH", token, body: { ui_prefs: { motion } } });
      assert.equal(r.status, 200, `motion ${motion} must be accepted`);
      assert.equal(r.body.ui_prefs.motion, motion);
    }
    const bad = await api(s.BASE, "/me", { method: "PATCH", token, body: { ui_prefs: { motion: "hyperspeed" } } });
    assert.equal(bad.status, 422);
  });

  test("partial updates merge: setting density keeps font_scale and motion", async () => {
    await api(s.BASE, "/me", { method: "PATCH", token, body: { ui_prefs: { density: "spacious", font_scale: 1.2, motion: "calm" } } });
    const r = await api(s.BASE, "/me", { method: "PATCH", token, body: { ui_prefs: { density: "compact" } } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.ui_prefs, { density: "compact", font_scale: 1.2, motion: "calm" }, "partial patch must preserve untouched values");
  });

  test("an invalid field in a multi-field patch rejects the WHOLE patch (no half-apply)", async () => {
    const before = await api(s.BASE, "/me", { token });
    const prefsBefore = before.body.user.ui_prefs;
    const r = await api(s.BASE, "/me", { method: "PATCH", token, body: { ui_prefs: { density: "spacious", font_scale: 9.9 } } });
    assert.equal(r.status, 422);
    assert.ok(r.body.errors.ui_prefs.length >= 1);
    const after = await api(s.BASE, "/me", { token });
    assert.deepEqual(after.body.user.ui_prefs, prefsBefore, "failed patches must not half-apply");
  });

  test("unknown ui_prefs keys are rejected", async () => {
    const r = await api(s.BASE, "/me", { method: "PATCH", token, body: { ui_prefs: { hacker: true } } });
    assert.equal(r.status, 422);
    assert.ok(r.body.errors.ui_prefs[0].includes("hacker"));
  });

  test("dark, light and system modes are accepted; anything else is not", async () => {
    for (const theme of ["dark", "light", "system"]) {
      const r = await api(s.BASE, "/me", { method: "PATCH", token, body: { theme } });
      assert.equal(r.status, 200, `theme ${theme} must be accepted`);
      assert.equal(r.body.theme, theme);
    }
    const bad = await api(s.BASE, "/me", { method: "PATCH", token, body: { theme: "sepia" } });
    assert.equal(bad.status, 422);
  });

  test("settings survive a fresh login (another session, another device)", async () => {
    // set the full appearance, then authenticate from scratch with the password
    await api(s.BASE, "/me", { method: "PATCH", token, body: { theme: "light", theme_preset: "sunrise", ui_prefs: { density: "spacious", font_scale: 1.1, motion: "vivid" } } });
    const login = await api(s.BASE, "/auth/login", { method: "POST", body: { email, password: "supersecret1" } });
    assert.equal(login.status, 200);
    const me = await api(s.BASE, "/me", { token: login.body.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.theme, "light");
    assert.equal(me.body.user.theme_preset, "sunrise");
    assert.deepEqual(me.body.user.ui_prefs, { density: "spacious", font_scale: 1.1, motion: "vivid" });
  });
});

/* ───────────────── Phase 6: dashboard data correctness ───────────────── */

describe("dashboard data correctness", () => {
  test("project pinning persists and pins float to the top in order", async () => {
    const made = [];
    for (const name of ["Alpha", "Beta", "Gamma"]) {
      const r = await api(s.BASE, "/projects", { method: "POST", token, body: { name } });
      assert.equal(r.status, 201);
      made.push(r.body);
    }
    // newest first (updated_at DESC): Gamma, Beta, Alpha
    let list = (await api(s.BASE, "/projects", { token })).body.data;
    assert.deepEqual(list.slice(0, 3).map((p) => p.name), ["Gamma", "Beta", "Alpha"]);

    // pin Alpha → it floats above the unpinned ones
    let patch = await api(s.BASE, `/projects/${made[0].id}`, { method: "PATCH", token, body: { pinned: true } });
    assert.equal(patch.status, 200);
    assert.equal(patch.body.pinned, true, "pinning persists");
    list = (await api(s.BASE, "/projects", { token })).body.data;
    assert.equal(list[0].name, "Alpha", "the pinned project is first");
    assert.equal(list[1].name, "Gamma", "unpinned keep their recency order");

    // pin Beta too → pinned group still recency-ordered on top
    await api(s.BASE, `/projects/${made[1].id}`, { method: "PATCH", token, body: { pinned: true } });
    list = (await api(s.BASE, "/projects", { token })).body.data;
    assert.deepEqual(list.slice(0, 2).map((p) => p.name), ["Beta", "Alpha"]);

    // unpin Beta → back below the pinned Alpha
    await api(s.BASE, `/projects/${made[1].id}`, { method: "PATCH", token, body: { pinned: false } });
    list = (await api(s.BASE, "/projects", { token })).body.data;
    assert.equal(list[0].name, "Alpha");
    assert.equal(list.find((p) => p.id === made[1].id).pinned, false, "unpinning persists");
  });

  test("the 14-day chart reads real records: today counts, other days stay zero", async () => {
    const gen = async () => api(s.BASE, "/generations", {
      method: "POST",
      token,
      body: { mode: "prompt_to_website", prompt: "A tiny landing page for the chart test" },
    });
    const r1 = await gen();
    assert.equal(r1.status, 201, "run 1 created (credits available)");
    const r2 = await gen();
    assert.equal(r2.status, 201, "run 2 created");

    // cancel one — per the documented metric it STILL counts (an attempt)
    const cancel = await api(s.BASE, `/generations/${r1.body.id}/cancel`, { method: "POST", token });
    assert.ok([200, 409].includes(cancel.status), "cancel either succeeds or loses the race to the worker — both honest");

    const stats = (await api(s.BASE, "/me/stats", { token })).body.stats;
    const chart = stats.generations_last_14_days;
    assert.equal(chart.length, 14, "exactly 14 day buckets");
    // strictly increasing dates, ending today (UTC), no duplicates or gaps
    const dates = chart.map((d) => d.date);
    for (let i = 1; i < dates.length; i++) {
      const prev = new Date(`${dates[i - 1]}T00:00:00.000Z`).getTime();
      const curr = new Date(`${dates[i]}T00:00:00.000Z`).getTime();
      assert.equal(curr - prev, 86_400_000, `day buckets are contiguous (${dates[i - 1]} → ${dates[i]})`);
    }
    const todayIso = new Date().toISOString().slice(0, 10);
    assert.equal(dates[13], todayIso, "the last bucket is today");
    assert.equal(chart[13].count, 2, "today counts the two real runs");
    for (let i = 0; i < 13; i++) {
      assert.equal(chart[i].count, 0, `day ${dates[i]} is an honest zero (no runs created)`);
    }
    assert.equal(stats.generations_this_month, 2);
    // the "attempts" metric: every status sums up to the total, canceled included
    const sum = Object.values(stats.status_breakdown).reduce((a, b) => a + b, 0);
    assert.equal(sum, 2, "status_breakdown is an auditable partition of the attempts metric");
    assert.ok(stats.status_breakdown.canceled + stats.status_breakdown.failed + stats.status_breakdown.succeeded + stats.status_breakdown.queued + stats.status_breakdown.running === 2);
  });

  test("stats respond correctly for a brand-new account (all zeros, honest)", async () => {
    const fresh = await registerUnlocked(s.BASE, "fresh@persona.teka", "Fresh Tester");
    const stats = (await api(s.BASE, "/me/stats", { token: fresh })).body.stats;
    assert.equal(stats.projects_count, 0);
    assert.equal(stats.generations_this_month, 0);
    assert.equal(stats.credits_balance > 0, true, "unlocked wallet is real");
    assert.equal(stats.generations_last_14_days.length, 14);
    for (const d of stats.generations_last_14_days) assert.equal(d.count, 0, "no invented activity");
    assert.deepEqual(stats.status_breakdown, { queued: 0, running: 0, succeeded: 0, failed: 0, canceled: 0 });
  });

  test("stats require authentication", async () => {
    const r = await api(s.BASE, "/me/stats");
    assert.equal(r.status, 401);
  });
});

/* ─────────── Phase 9 (Studio v5): workspace preferences on the account ───────────
   ui_prefs.studio is validated field by field with the same domains as the
   frontend (studioPrefs.ts); a partial patch merges over the stored prefs. */
describe("ui_prefs.studio — TEKA Studio workspace", () => {
  test("accepts the full workspace object and merges over other prefs", async () => {
    const ok = await api(s.BASE, "/me", {
      method: "PATCH", token,
      body: { ui_prefs: { studio: { device: "tablet", zoom: 1.25, customWidth: 1200, showGrid: false, snap: true, hiddenPanels: ["bottom", "left"] } } },
    });
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.body.ui_prefs.studio, { device: "tablet", zoom: 1.25, customWidth: 1200, showGrid: false, snap: true, hiddenPanels: ["left", "bottom"] });
    // earlier prefs (density / font_scale / motion) are untouched by a studio-only patch
    assert.equal(typeof ok.body.ui_prefs.density, "string");
  });

  test("rejects every out-of-domain value with a precise message", async () => {
    const bad = await api(s.BASE, "/me", {
      method: "PATCH", token,
      body: { ui_prefs: { studio: { device: "watch", zoom: 9, customWidth: 10, showGrid: "yes", hiddenPanels: ["nope"] } } },
    });
    assert.equal(bad.status, 422);
    const msg = bad.body.errors.ui_prefs.join(" | ");
    assert.match(msg, /studio\.device/);
    assert.match(msg, /studio\.zoom/);
    assert.match(msg, /studio\.customWidth/);
    assert.match(msg, /studio\.showGrid/);
    assert.match(msg, /studio\.hiddenPanels/);
  });

  test("rejects unknown keys and non-object values, and writes nothing on failure", async () => {
    const before = await api(s.BASE, "/auth/me", { token });
    const badKey = await api(s.BASE, "/me", { method: "PATCH", token, body: { ui_prefs: { studio: { theme: "x" } } } });
    assert.equal(badKey.status, 422);
    const notObject = await api(s.BASE, "/me", { method: "PATCH", token, body: { ui_prefs: { studio: "dark" } } });
    assert.equal(notObject.status, 422);
    const after = await api(s.BASE, "/auth/me", { token });
    assert.deepEqual(after.body.user.ui_prefs, before.body.user.ui_prefs);
  });

  test("the sanitizer is exported for the cross-check and mirrors the frontend domains", async () => {
    assert.deepEqual(sanitizeStudioPrefs({ device: "custom", zoom: 2, hiddenPanels: ["inspector", "inspector"] }),
      { clean: { device: "custom", zoom: 2, hiddenPanels: ["inspector"] } });
    assert.ok(sanitizeStudioPrefs(null).errors.length === 1);
  });

  test("frontend and server agree on the Studio domains (cross-check)", async () => {
    const fe = readFileSync(join(root, "..", "frontend", "src", "features", "studio", "studioPrefs.ts"), "utf8");
    const num = (re) => { const m = fe.match(re); assert.ok(m, `missing ${re}`); return Number(m[1]); };
    assert.equal(sanitizeStudioPrefs({ zoom: num(/ZOOM_MIN = ([\d.]+);/) }).clean.zoom, num(/ZOOM_MIN = ([\d.]+);/));
    assert.equal(sanitizeStudioPrefs({ zoom: num(/ZOOM_MAX = ([\d.]+);/) }).clean.zoom, num(/ZOOM_MAX = ([\d.]+);/));
    assert.equal(sanitizeStudioPrefs({ customWidth: num(/CUSTOM_WIDTH_MIN = (\d+);/) }).clean.customWidth, num(/CUSTOM_WIDTH_MIN = (\d+);/));
    assert.equal(sanitizeStudioPrefs({ customWidth: num(/CUSTOM_WIDTH_MAX = (\d+);/) }).clean.customWidth, num(/CUSTOM_WIDTH_MAX = (\d+);/));
    assert.ok(sanitizeStudioPrefs({ zoom: num(/ZOOM_MAX = ([\d.]+);/) + 0.01 }).errors.length === 1);
    const panels = fe.match(/STUDIO_PANEL_IDS = \[([^\]]+)\]/)[1].match(/"\w+"/g).map((x) => x.replace(/"/g, ""));
    assert.deepEqual(sanitizeStudioPrefs({ hiddenPanels: panels }).clean.hiddenPanels, panels);
    const devices = fe.match(/DEVICES: readonly DeviceKind\[\] = \[([^\]]+)\]/)[1].match(/"\w+"/g).map((x) => x.replace(/"/g, ""));
    assert.deepEqual(sanitizeStudioPrefs({ device: devices[0] }).clean.device, devices[0]);
    assert.ok(sanitizeStudioPrefs({ device: "phone" }).errors.length === 1);
  });
});
