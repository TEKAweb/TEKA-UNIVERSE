<div align="center">

# ✦ TEKA UNIVERSE

### Imagine Anything. Build Everything.

**Type one sentence. Watch a universe build your website — real AI, real code, real motion.**

![status](https://img.shields.io/badge/status-live-8657FF?style=flat-square)
![AI](https://img.shields.io/badge/AI-real%20LLM%20%C2%B7%20no%20mocks-4B9DFF?style=flat-square)
![tests](https://img.shields.io/badge/tests-24%2F24-2ECC8F?style=flat-square)
![stack](https://img.shields.io/badge/React%20%C2%B7%20TypeScript%20%C2%B7%20Node-F5F5FA?style=flat-square&labelColor=101321)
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

**1 · Describe** — A single sentence: *"A luxury restaurant called Ramine, dark and elegant, with online reservations."*

**2 · Watch** — A 10-stage pipeline runs live — intent → requirements → page plan → design system → components → codegen → validation → compile → error detection → refinement. Every stage is logged, timed and token-counted. You see exactly what the machine thinks.

**3 · Refine** — The Visual Studio opens: canvas, layers, inspector, console — and **Monaco** with the real source code underneath. Select a block, edit its text, save the code, replay the motion.

**4 · Move** — The Motion Laboratory assigns cinematic presets (`cinematic`, `blurReveal`, `parallaxDrift`…) with per-parameter control — EN and FA, RTL-aware.

**5 · Talk to it** — **TEKA Copilot** (`teka-coder-v1`) lives inside the Visual Studio: explain the code, scan for issues, apply real auto-repairs, refactor, add a section from one sentence ("add a pricing section"), rewrite copy, restyle the design system — every action computed from your real project and applied as an undoable step. Fully local, works offline, EN + FA.

**6 · Ship** — Export standalone HTML, share a CSP-hardened public preview, keep versioning server-side.

<br>

<p align="center">
<img src="docs/screenshots/studio.png" alt="TEKA UNIVERSE — Visual Studio" width="820">
</p>

## ✦ Nothing here is simulated

This project has one non-negotiable rule: **every success is verifiable, every failure is honest.**

| Guarantee | Reality |
| --- | --- |
| AI generation | Real LLM calls through a server-side gateway. Model, tokens and stage timings are recorded per run |
| No LLM configured? | The deterministic local engine (`teka-local-v1`) runs the same ten stages for real — labeled as such, never dressed up as a model |
| Copilot | Every answer is computed from the project's actual manifest; every apply is a real diff you can undo |
| Credits | Charged server-side, refunded automatically on failure or cancel — the ledger is the source of truth |
| Data | One real database. No seed scripts pretending to be projects, no localStorage stand-ins |
| Payments | `501 payments_pending_integration` — pricing waits for a real provider instead of pretending |
| Quotas & auth | Enforced server-side (plan limits, ownership policies, bcrypt, SHA-256 session tokens) |

## ✦ Inside the box

| Layer | Stack | Role |
| --- | --- | --- |
| `frontend/` | React 18 · TypeScript · Vite · Tailwind · Zustand · Monaco | Landing (EN/FA · RTL), dashboard, generation wizard, Visual Studio, Motion Lab, settings |
| `server/` | Node 24 · Express · `node:sqlite` · z-ai-web-dev-sdk | The live runtime: full `/api/v1` REST contract, AI gateway, credits, preview runtime |
| `backend/` | Laravel 12 · PHP 8.2 | Self-host parity API — same contract, migrations, policies and PHPUnit suites for PHP stacks |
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
npm test                    # 27 contract tests, no AI cost
RUN_AI_TESTS=1 npm test     # + one real end-to-end AI run (spends 25 credits)
```

Free plan: **3 projects · 200 monthly credits + 150 signup bonus.**

## ✦ One-click production (Vercel)

```bash
vercel link --yes --project teka-universe
vercel --prod --yes
```

One repo, one app: the SPA ships as static assets, `/api/*` and `/preview/*`
bridge to the same Express app on Node 24 serverless. Without model
credentials the gateway hands runs to the local engine automatically — the
deployment is alive out of the box. On serverless the SQLite file lives in
`/tmp` for the instance's lifetime; point `TEKA_DATA_DIR` at a persistent
volume for durable storage.

## ✦ Design language

Cinematic by construction — one token registry drives the platform *and* every generated site:
`Deep Obsidian #08090F` stage · `Midnight #101321` panels · `Electric Violet #8657FF` action ·
`Cyber Blue #4B9DFF` signal · `Soft White #F5F5FA` ink · `Muted Lavender #A7A2BC` whisper.

Twelve design directions — *minimal, luxury, editorial, brutalist, futuristic, glassmorphism,
neobrutalism, corporate, creative, experimental, 3D immersive, retro-future* — each locked to
curated palettes, font pairs and radii. Persian output switches to **Vazirmatn + RTL** automatically.

---

<div align="center">

<sub>Built under a Deep Obsidian sky. <a href="#-teka-universe">Back to the top</a></sub>

</div>
