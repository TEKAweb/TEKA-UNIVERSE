<div align="center">

# ✦ TEKA UNIVERSE

### Imagine Anything. Build Everything.

**Type one sentence — or drop a screenshot — and watch a universe build, refine and publish your website. Real AI, real code, real motion.**

![status](https://img.shields.io/badge/status-live%20on%20Vercel-8657FF?style=flat-square)
![AI](https://img.shields.io/badge/AI-GLM%20vision%20%C2%B7%20no%20mocks-4B9DFF?style=flat-square)
![tests](https://img.shields.io/badge/tests-52%20server%20%C2%B7%2027%20frontend-2ECC8F?style=flat-square)
![stack](https://img.shields.io/badge/Node%2024%20%C2%B7%20React%2018%20%C2%B7%20TypeScript-F5F5FA?style=flat-square&labelColor=101321)
![license](https://img.shields.io/badge/license-MIT-A7A2BC?style=flat-square)

<br>

<table><tr><td align="center" bgcolor="#08090F">
<code>#08090F</code>&nbsp;<code>#101321</code>&nbsp;<code style="color:#8657FF">#8657FF</code>&nbsp;<code style="color:#4B9DFF">#4B9DFF</code>&nbsp;<code style="color:#F5F5FA">#F5F5FA</code>&nbsp;<code style="color:#A7A2BC">#A7A2BC</code><br>
<i>Deep Obsidian · Midnight · Electric Violet · Cyber Blue · Soft White · Muted Lavender</i>
</td></tr></table>

</div>

---

> *One brief. Ten stages. Zero fakery.*

## ✦ The experience

**1 · Describe** — A single sentence: *"A luxury restaurant called Ramine, dark and elegant, with online reservations."* Or drop a screenshot of a site you love — the vision model reads its layout, palette and mood.

**2 · Watch** — A 10-stage pipeline runs live on a durable queue — intent → requirements → page plan → design system → components → codegen → validation → compile → error detection → refinement. Every stage is logged, timed and token-counted. You see exactly what the machine thinks.

**3 · Refine** — The Visual Studio opens: canvas, layers, inspector, console, **Monaco** with the real source, and version-vs-canvas diffs. Then talk to it: **AI Builder** turns one sentence into a structure-preserving, versioned change ("add a pricing section", "make it luxury") — the **Critic** scores the design and fixes what it finds — the **Agent** audits the whole project and executes only the steps you approve. **TEKA Copilot** (`teka-coder-v1`, fully local) explains code, applies real repairs and rewrites copy.

**4 · Move** — The Motion Laboratory assigns cinematic presets (`cinematic`, `blurReveal`, `parallaxDrift`…) with per-parameter control — EN and FA, RTL-aware.

**5 · Ship** — **TEKA Cloud**: one click publishes the current canvas to a public URL, keeps a published-version history, rolls back in one tap. Export standalone HTML, share a CSP-hardened preview, import from Figma.

<br>

<p align="center">
<img src="docs/screenshots/studio.png" alt="TEKA UNIVERSE — Visual Studio" width="820">
</p>

## ✦ Nothing here is simulated

This project has one non-negotiable rule: **every success is verifiable, every failure is honest.**

| Guarantee | Reality |
| --- | --- |
| AI generation | Real GLM calls through a server-side gateway; model, tokens and stage timings recorded per run. No gateway? The deterministic `teka-local-v1` engine runs the same ten stages — labeled as such, never dressed up |
| Screenshot mode | Real vision model on your image; without a reachable gateway the run fails honestly and refunds — it never pretends to see |
| AI edits & Agent | Every change is a server-validated ops patch applied to the real manifest, saved as a version, undoable on the canvas |
| Credits | Charged server-side, refunded automatically on failure, cancel **or** a server restart — the durable queue closes orphaned runs and pays back exactly once |
| Preview & publish | `script-src 'none'` — generated sites carry zero scripts and cannot execute injected code |
| Data | One real SQLite database. No seed scripts pretending to be projects, no localStorage stand-ins |
| Payments & domains | `501 payments_pending_integration` / `501 domains_pending_integration` — explicit gates instead of fake success |
| Quotas & auth | Enforced server-side (plan limits, ownership-scoped queries, bcrypt, SHA-256 session tokens) |

## ✦ Inside the box

| Layer | Stack | Role |
| --- | --- | --- |
| `frontend/` | React 18 · TypeScript · Vite · Tailwind · Zustand · Monaco | Landing (EN/FA · RTL), dashboard, generation wizard (prompt + screenshot modes), Visual Studio, AI Builder, Motion Lab, Figma import |
| `server/` | Node 24 · Express · `node:sqlite` · z-ai-web-dev-sdk | The live runtime: full `/api/v1` REST contract, AI gateway + vision, durable queue, design intelligence, agent, TEKA Cloud |
| `backend/` | Laravel 12 · PHP 8.2 | Parity API for PHP self-hosters — same contract, migrations and PHPUnit suites |
| `docs/` | — | The binding blueprints: [architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [database](docs/DATABASE.md) · [AI](docs/AI-ORCHESTRATION.md) · [security](docs/SECURITY.md) · [roadmap](docs/ROADMAP.md) |

## ✦ Quick start

```bash
# 1 — frontend
cd frontend && npm install && npm run build

# 2 — runtime server (bundles the shared design/manifest libs first)
cd ../server && npm install && npm run bundle:shared

# 3 — launch everything on one port
npm start        # → http://localhost:3000
```

```bash
npm test                    # 52 server + 27 frontend tests, no AI cost
RUN_AI_TESTS=1 npm test     # + one real end-to-end AI run (spends 25 credits)
```

Free plan: **3 projects · 200 monthly credits + 150 signup bonus.**

Deployment options: `TEKA_LOCAL_ONLY=1` pins every engine to the deterministic local path (fully offline, honestly labeled). `TEKA_DATA_DIR` points the SQLite file at a persistent volume. `TEKA_TRUST_PROXY` tunes proxy trust — never blindly enabled.

## ✦ One-click production (Vercel)

```bash
vercel link --yes --project teka-universe
vercel --prod --yes
```

One repo, one app: the SPA ships as static assets, `/api/*`, `/preview/*` and `/p/*` bridge to the same Express app on Node 24 serverless. Without model credentials the gateway hands runs to the local engine automatically — the deployment is alive out of the box. On serverless the SQLite file lives in `/tmp` for the instance's lifetime; point `TEKA_DATA_DIR` at a persistent volume for durable storage.

## ✦ Design language

Cinematic by construction — one token registry drives the platform *and* every generated site:
`Deep Obsidian #08090F` stage · `Midnight #101321` panels · `Electric Violet #8657FF` action ·
`Cyber Blue #4B9DFF` signal · `Soft White #F5F5FA` ink · `Muted Lavender #A7A2BC` whisper.

Twelve design directions — *minimal, luxury, editorial, brutalist, futuristic, glassmorphism,
neobrutalism, corporate, creative, experimental, 3D immersive, retro-future* — each locked to
curated palettes, font pairs and radii. Persian output switches to **Vazirmatn + RTL** automatically.

Released under the [MIT license](LICENSE).

---

<div align="center">

<sub>Built under a Deep Obsidian sky. <a href="#-teka-universe">Back to the top</a></sub>

</div>
