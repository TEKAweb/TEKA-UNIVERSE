# TEKA UNIVERSE — System Architecture

Version 0.1.0 (bootstrap) · Tagline: *Imagine Anything. Build Everything.*

---

## 1. Product shape

TEKA UNIVERSE is an AI-powered website creation platform. Users describe a vision in natural language, the platform plans and generates a complete multi-page website, and users refine it through a professional visual studio, a motion laboratory and a source-code editor, then export the result.

The product is a **monorepo** with two deployable units and one shared contract:

```
TEKA-UNIVERSE/
├── frontend/            # React 18 + TypeScript + Vite SPA (the Universe client)
├── backend/             # Laravel 11 REST API (auth, projects, credits, AI orchestration)
├── docs/                # Engineering blueprints (this directory)
└── .github/workflows/   # CI: backend phpunit + frontend typecheck/test/build
```

## 2. Runtime architecture

```
┌──────────────────────────── Browser (SPA) ────────────────────────────┐
│  Landing · Auth · Universe Dashboard · Generate Wizard                │
│  Visual Studio (canvas/panels/Monaco) · Motion Lab · Command Palette  │
└───────────────▲───────────────────────────────────────┬───────────────┘
                │ JSON /api/v1 (Bearer token)           │ demo mode (offline)
┌───────────────┴───────────────────────────┐   ┌─────────▼──────────────┐
│           Laravel 11 API (backend/)       │   │  Local TS engine       │
│  Auth (Sanctum) · Policies · Throttling   │   │  identical generation  │
│  Projects · Versions · Credits ledger     │   │  contract, clearly     │
│  Plans/Quotas · Activity log              │   │  labelled demo data    │
│  ┌─────────────────────────────────────┐  │   └────────────────────────┘
│  │        AI Gateway (server-side)     │  │
│  │  Contract: AiDriver                 │  │
│  │  ├ LocalTemplateDriver (no keys)    │  │
│  │  ├ OpenAiCompatibleDriver (env)     │  │
│  │  └ AnthropicDriver (env)            │  │
│  │  Pipeline stages → generation_events│  │
│  └─────────────────────────────────────┘  │
│  Preview publisher: static HTML + CSP     │
└───────────────┬───────────────────────────┘
                │
        MySQL 8 (prod) / SQLite (dev/test)
```

**Key rule:** all AI orchestration, credit accounting and quota enforcement happen **server-side**. The frontend never sees provider keys and never computes billing state.

## 3. Directory architecture

### frontend/
```
src/
├── design-system/      # tokens.ts — colors, typography scale, spacing, radii, elevation, motion
├── styles/global.css   # CSS variables for dark/light themes, base styles, reduced-motion
├── components/ui/      # Button, Input, Card, Modal, DropdownMenu, Tabs, Toast, …
├── components/layout/  # AppShell (sidebar, topbar, command palette, demo-mode banner)
├── lib/
│   ├── types.ts        # API contracts (mirrors backend FormRequests/Resources)
│   ├── manifest.ts     # project manifest model (single source of truth for pages/blocks)
│   ├── manifestToHtml.ts # manifest → standalone HTML (canvas, preview, export, code view)
│   ├── engine/         # local deterministic generation engine (palettes, planner, composer)
│   ├── api.ts          # typed API client with live/demo repository switch
│   └── utils.ts        # cn(), formatters, ids
├── stores/             # zustand: auth, projects, editor (command stack), toast, ui
├── features/
│   ├── landing/        # cinematic marketing site (EN/FA, RTL-aware)
│   ├── auth/           # login / register
│   ├── dashboard/      # welcome, stats, credits, projects grid
│   ├── generate/       # prompt → pipeline → result wizard
│   ├── studio/         # 3-panel visual editor + code view + timeline
│   └── motion-lab/     # presets, parameter stage, NL instruction parser
└── test/               # vitest suites (engine, parser, renderer)
```

### backend/ (Laravel 11 standard layout, highlights)
```
app/
├── Http/Controllers/Api/v1/   # Auth, Me, Projects, Versions, Generations, Credits, Plans, Notifications
├── Http/Requests/             # validation per endpoint
├── Http/Resources/            # typed JSON output
├── Models/                    # User, Project, ProjectVersion, GenerationRun, …
├── Policies/                  # ProjectPolicy (ownership), GenerationRunPolicy
├── Services/Ai/               # Gateway + AiDriver contract + drivers + pipeline stages
├── Services/Projects/         # versioning, duplication, preview publishing
├── Jobs/                      # ProcessGeneration (queued), PublishPreview
└── Support/                   # audit logging, quota helpers
config/teka.php                # plans, quotas, credit costs, AI drivers, CSP policy
database/migrations/           # see docs/DATABASE.md
routes/api.php                 # /api/v1/* contract
tests/Feature/                 # auth, ownership, credits, generation flow, versioning
```

## 4. The project manifest — one representation everywhere

Visual editing, code editing, preview and export all operate on the same artifact: the **project manifest** stored as JSON on `projects.manifest`:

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

- `manifestToHtml()` renders any page to standalone HTML. The editor canvas runs it in a sandboxed iframe in `interactive` mode (hover/click/drag/inline-text-edit bridge via `postMessage`). The same function in `static` mode powers public preview and export. The code view shows exactly this HTML — **one representation**, no drift.
- Code edits round-trip back through the bridge markup (`data-teka-id` per block): accepted edits are re-imported onto manifest blocks; anything unparseable is stored as an explicit page override with a visible notice. No silent divergence.

## 5. AI orchestration architecture

`AiGateway::run(GenerationRequest)` executes a 10-stage pipeline; every stage appends to `generation_events` so the UI shows real progress (not theater):

1. `intent` — classify mode (website / component / section / redesign / bugfix / content), language, audience.
2. `requirements` — extract brand, industry, tone, required sections, RTL.
3. `page_plan` — choose pages + block order from Design Universe primitives.
4. `design_system` — select palette/typography/radius tokens (never arbitrary; always from the token registry).
5. `components` — map blocks to component templates with real copywriting.
6. `codegen` — compose final HTML/CSS per page.
7. `dependency_validation` — only allowlisted primitives; no external network calls in output.
8. `compile` — render all pages, validate structure (tags balanced, ids unique).
9. `error_detection` — re-parse output; stage failures produce actionable messages.
10. `refinement` — apply deterministic polish (spacing rhythm, contrast checks).

Drivers: `LocalTemplateDriver` (deterministic, always available), `OpenAiCompatibleDriver` and `AnthropicDriver` (activated by env keys). Selection order: configured default → health check → local fallback, with the actual driver recorded on `generation_runs.driver` and surfaced in the UI. Credit cost per mode is charged server-side before the run starts (reserved; refunded on hard failure).

## 6. Preview & isolation

- Generated output is written to `storage/app/previews/{token}/` and served read-only through `GET /api/v1/preview/{token}` (signed, expiring) with `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'unsafe-inline'` and `X-Content-Type-Options: nosniff`. PHP never executes generated files; generated files never execute server-side code.
- Roadmap Phase 4+ moves rendering to disposable containers (gVisor/Firecracker class isolation) — documented in `ROADMAP.md`, not claimed as done.

## 7. Frontend state & motion architecture

- **Motion is tokenized**: durations, easings and stagger curves live in `design-system/tokens.ts`; components consume them so the whole product animates coherently.
- Scroll reveals use a shared `useReveal` (IntersectionObserver) hook with automatic `prefers-reduced-motion` degradation to opacity-only fades.
- Landing hero uses a custom canvas particle field with cursor parallax (~2 KB, rAF-driven, paused when hidden) instead of a WebGL bundle — decision recorded in `PHASE-0-AUDIT.md §6`.
- Editor mutations flow through a command stack (`editor store`): every visual edit pushes an inverse command → real undo/redo, coalescing text edits.

## 8. Performance budget

| Metric | Budget | Technique |
| --- | --- | --- |
| Landing initial JS | < 180 KB gzip | canvas effects, no Three.js, route-level code splitting |
| Dashboard first paint | < 1.5 s on Fast 3G | skeleton transitions, memoized grids |
| Editor canvas | 60 fps interactions | iframe isolation, batched postMessage, rAF-driven drag |
| Build | `tsc` + `vitest` + `vite build` clean | enforced in CI |

## 9. API & data

Typed contract: `docs/API.md` · Schema: `docs/DATABASE.md` · AI detail: `docs/AI-ORCHESTRATION.md` · Threat model: `docs/SECURITY.md` · Phase gates: `docs/ROADMAP.md`.
