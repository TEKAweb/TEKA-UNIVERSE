# TEKA UNIVERSE — System Architecture

Version 1.1 · Tagline: *Imagine Anything. Build Everything.*

---

## 1. Product shape

TEKA UNIVERSE is an AI-powered website creation platform. Users describe a vision in natural language (or attach a reference screenshot), the platform plans and generates a complete multi-page website, and users refine it through a professional visual studio, a design-intelligence critic, a multi-step agent, a motion laboratory and a source-code editor — then publish to TEKA Cloud or export the result.

The product is a **monorepo** with one primary runtime, one parity backend and one shared contract:

```
TEKA-UNIVERSE/
├── frontend/            # React 18 + TypeScript + Vite SPA (the Universe client)
├── server/              # Node 24 runtime — THE live product (Express + node:sqlite + z-ai-web-dev-sdk)
├── api/                 # Vercel serverless entry — bridges the same Express app
├── backend/             # Laravel 12 parity API — same contract for PHP self-hosters
├── docs/                # Engineering blueprints (this directory)
└── .github/workflows/   # CI: server (Node 24) + frontend (Node 24) + backend (PHP 8.3)
```

**The Node runtime is the product.** The Laravel backend mirrors the REST contract for PHP stacks; it is not a separate product path. All architecture docs describe the Node runtime first.

## 2. Runtime architecture

```
┌──────────────────────────── Browser (SPA) ────────────────────────────┐
│ Landing · Auth · Universe Dashboard · Generate Wizard                 │
│ Visual Studio (canvas/panels/Monaco/diff) · AI Builder panel          │
│ Motion Lab · Command Palette · Publish dialog                         │
└───────────────▲───────────────────────────────────────────────────────┘
                │ JSON /api/v1 (Bearer token)
┌───────────────┴───────────────────────────────────────────────────────┐
│                Node 24 API — server/src (Express)                     │
│ Auth (bcrypt + SHA-256 session tokens) · ownership-scoped queries     │
│ Projects · Versions + diff · Generations · Credits ledger             │
│ Plans/Quotas · Notifications · Activity log                           │
│                                                                       │
│ ┌─────────────────────────────────────────────────────────────────┐  │
│ │ Durable generation queue (SQLite-backed)                        │  │
│ │  queued → claimed → running → succeeded/failed                  │  │
│ │  boot recovery: orphaned runs close + refund automatically      │  │
│ └─────────────────────────────────────────────────────────────────┘  │
│ ┌─────────────────────────────────────────────────────────────────┐  │
│ │ AI Gateway (server-side)                                        │  │
│ │  primary: z-ai-web-dev-sdk GLM (chat + vision)                  │  │
│ │  fallback: teka-local-v1 deterministic engine                   │  │
│ │  modes: prompt_to_website · screenshot_to_website (vision)      │  │
│ │         ai_edit (natural-language ops patch) …                  │  │
│ │ AI Builder surface: /ai/projects/:id/edit · /critic · /agent    │  │
│ │ Figma import: /ai/import/figma (real REST, token per request)   │  │
│ └─────────────────────────────────────────────────────────────────┘  │
│ Preview + TEKA Cloud publisher: static HTML, script-src 'none' CSP   │
│ Shared rate limiter (SQLite store) · configurable trust proxy        │
└───────────────┬───────────────────────────────────────────────────────┘
                │
        SQLite (node:sqlite, WAL) — TEKA_DATA_DIR
        (Vercel: /tmp per instance; long-running: server/data)
```

**Key rule:** all AI orchestration, credit accounting and quota enforcement happen **server-side**. The frontend never sees provider keys and never computes billing state. `TEKA_LOCAL_ONLY=1` pins every engine to the deterministic local path (documented deployment option).

## 3. Directory architecture

### frontend/
```
src/
├── design-system/      # tokens.ts — colors, typography scale, spacing, radii, elevation, motion
├── styles/global.css   # CSS variables for dark/light themes, base styles, reduced-motion
├── components/ui/      # Button, Input, Card, Modal, DropdownMenu, Tabs, Toast, …
├── components/layout/  # AppShell (sidebar, topbar, command palette) · BootScreen (logo loader)
├── lib/
│   ├── types.ts        # API contracts (critic/agent/publish types included)
│   ├── manifest.ts     # project manifest model (single source of truth for pages/blocks)
│   ├── manifestToHtml.ts # manifest → standalone HTML (canvas, preview, export, code view)
│   ├── engine/         # local deterministic generation engine + teka-coder-v1 copilot
│   ├── api.ts          # typed API client (aiEdit, critic, agent, publish, figma, …)
│   └── utils.ts        # cn(), formatters, ids
├── stores/             # zustand: auth, projects, editor (command stack), toast, ui
├── features/
│   ├── landing/        # cinematic marketing site (EN/FA, RTL-aware)
│   ├── auth/           # login / register
│   ├── dashboard/      # welcome, stats, credits, projects grid, Figma import modal
│   ├── generate/       # prompt → pipeline → result wizard (screenshot mode included)
│   ├── studio/         # 3-panel editor + code view + AI Builder panel + publish + diff
│   └── motion-lab/     # presets, parameter stage, NL instruction parser
└── test/               # vitest suites (engine, parser, renderer)
```

### server/ (Node 24)
```
src/
├── index.js / app.js   # transport entries: long-running + shared app
├── auth.js me.js credits.js projects.js generations.js notifications.js
├── queue.js            # durable generation queue + boot recovery + refunds
├── ratelimit.js        # shared SQLite-backed rate limiter (+ memory fallback)
├── preview.js cloud.js # public preview + TEKA Cloud publish/rollback (/p/:token)
├── intelligence.js     # Design Intelligence: critic + mechanical fixes
├── agent.js            # TEKA Agent: audit → plan → approval → execute
├── figma.js            # Figma REST importer (frame → page mapping)
├── ai-routes.js        # /ai surface (edit, critic, agent, figma import)
├── db.js               # node:sqlite schema, migrations, credits ledger
└── ai/
    ├── gateway.js      # 10-stage pipeline; GLM chat + vision drivers
    ├── local.js        # teka-local-v1 deterministic engine (same 10 stages)
    └── edit.js         # natural-language edit engine (LLM ops + local grammar)
```

## 4. The project manifest — one representation everywhere

Visual editing, code editing, preview, publish and export all operate on the same artifact: the **project manifest** stored as JSON on `projects.manifest`:

```jsonc
{
  "version": 1,
  "theme": { "direction": "futuristic", "palette": {...}, "fonts": {...}, "radius": 16, "mode": "dark" },
  "pages": [
    { "id": "pg_home", "name": "Home", "path": "/", "blocks": [
        { "id": "bl_1", "type": "hero", "props": {...}, "styles": { "paddingY": 96 }, "animation": "revealUp" }
    ]}
  ],
  "assets": []
}
```

- `manifestToHtml()` renders any page to standalone HTML. The editor canvas runs it in a sandboxed iframe in `interactive` mode (hover/click/drag/inline-text-edit bridge via `postMessage`). The same function in `static` mode powers public preview, TEKA Cloud publishing and export. The code view shows exactly this HTML — **one representation**, no drift.
- Code edits round-trip back through the bridge markup (`data-teka-id` per block): accepted edits are re-imported onto manifest blocks; anything unparseable is stored as an explicit page override with a visible notice. No silent divergence.

## 5. AI orchestration architecture

See [AI-ORCHESTRATION.md](AI-ORCHESTRATION.md) for the full pipeline. Summary:

1. Generation runs are **queued durably** (SQLite) and executed by a bounded worker — a restart closes orphaned runs honestly and refunds credits automatically.
2. The gateway executes 10 real stages (intent → requirements → page_plan → design_system → components → codegen → dependency_validation → compile → error_detection → refinement), appending every stage to `generation_events`.
3. **Natural-language editing** (`POST /ai/projects/:id/edit`) turns one sentence into validated ops (insert/update/delete/restyle/move) applied server-side, versioned, structure-preserving.
4. **Design Intelligence** (`/critic`) computes real findings (WCAG contrast, placeholder copy, broken nav links, hierarchy, rhythm, RTL) with one-click mechanical fixes.
5. **TEKA Agent** (`/agent`) audits, proposes a risk-rated plan, and executes only approved steps as a versioned diff.
6. **Screenshot-to-website** runs a real vision model on the attached image; without a reachable vision provider the run fails honestly and refunds (never pretends).

## 6. Preview & isolation

- Generated output is served read-only from `GET /preview/:token` and published sites from `GET /p/:token` with `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; script-src 'none'; object-src 'none'; form-action 'none'; connect-src 'none'; frame-ancestors 'self'; base-uri 'none'` — **scripts are outright banned** (static renders carry zero `<script>`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`. Nothing executes server-side; nothing executes in the viewer's browser.
- Roadmap Phase 4+ moves rendering to disposable containers (gVisor/Firecracker class isolation) — documented in `ROADMAP.md`, not claimed as done.

## 7. Frontend state & motion architecture

- **Motion is tokenized**: durations, easings and stagger curves live in `design-system/tokens.ts`; components consume them so the whole product animates coherently.
- Scroll reveals use a shared `useReveal` (IntersectionObserver) hook with automatic `prefers-reduced-motion` degradation to opacity-only fades.
- Landing hero uses a custom canvas particle field with cursor parallax (~2 KB, rAF-driven, paused when hidden) instead of a WebGL bundle — decision recorded in `PHASE-0-AUDIT.md §6`.
- Editor mutations flow through a command stack (`editor store`): every visual edit pushes an inverse command → real undo/redo, coalescing text edits. AI edits and agent executions land through the same `replaceManifest` command — undoable like everything else.
- Version history compares stored versions against the canvas in a Monaco diff editor over the real rendered HTML.

## 8. Performance budget

| Metric | Budget | Technique |
| --- | --- | --- |
| Landing initial JS | < 180 KB gzip | canvas effects, no Three.js, route-level code splitting |
| Dashboard first paint | < 1.5 s on Fast 3G | skeleton transitions, memoized grids |
| Editor canvas | 60 fps interactions | iframe isolation, batched postMessage, rAF-driven drag |
| Build | `tsc` + `vitest` + `vite build` clean | enforced in CI |

## 9. API & data

Typed contract: `docs/API.md` · Schema: `docs/DATABASE.md` · AI detail: `docs/AI-ORCHESTRATION.md` · Threat model: `docs/SECURITY.md` · Phase gates: `docs/ROADMAP.md`.
