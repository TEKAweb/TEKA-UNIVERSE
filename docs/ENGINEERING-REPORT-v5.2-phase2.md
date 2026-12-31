# Engineering report v5.2 — TEKA Studio document engine + authentication completion

Branch `feat/v4-persistence-persian-first` (on top of v4 and v5). Everything below was
verified by automated tests or by driving the real application; incomplete items are
listed in §7.

## 1. Architectural changes

### 1.1 Audit of the Phase 1 implementation (verified in the repository)
- The document was a flat list per page (`Page.blocks`); `findBlock`, selection, layers,
  inspector and the renderer all assumed depth 1. Responsive overrides existed for tablet
  and mobile only. There were no components, no design tokens, and `BlockStyles.fontSize`
  was a dead key (never rendered).
- `server/dist/shared.mjs` is built from the frontend libs (`npm run bundle:shared`), so
  every model change reaches validation, publishing and the AI routes in one place.
- Real bugs found and fixed during the audit: a project without pages rendered an empty
  pages panel (the first page could not be created from Studio); Monaco was laid out
  off-screen inside the RTL document.

### 1.2 Document tree (Stage A)
- **Model.** `Page.blocks` are the root nodes; every node may carry `children: Block[]`.
  This is a proper tree (parent–child, ordered children, unlimited reasonable depth —
  capped at 32 by validation, stable unique ids, explicit `type`) and it is **already the
  shape of every existing document** (a flat document is a tree of depth 1).
- **Migration.** `normalizeManifest()` is the migration: lossless and idempotent — ids,
  content, styles, page settings, responsive overrides and visibility are kept verbatim;
  missing shapes are repaired (`children`, `components`, `tokens`), duplicate/missing ids
  are re-issued (nodes are never dropped), empty override objects are pruned. It runs on
  the server before every write (`POST /projects`, `PATCH /projects/:id`, version save)
  and in the editor on open. Nothing is converted twice and nothing is discarded.
- **Validation** (`validateManifest`) is tree-aware: every nested node is checked like a
  root node (unique id across pages and components, known type, component refs resolve,
  token refs resolve, depth ≤ 32).
- **Operations** (`lib/tree.ts` + the store): locate, insert, remove, move (refuses
  moving a node into its own subtree, locked subtrees, instance nodes), clone with fresh
  ids, detach, instance helpers. All store operations (`addBlock`, remove, duplicate,
  copy/paste, reorder, nudge, keyboard moves, props/styles/meta/animation) resolve nodes
  anywhere in the tree and write overrides instead of the definition when the node
  belongs to an instance.
- **Renderer.** Children render inside their parent wrapper; `hidden` hides the whole
  subtree; a node's responsive rules, animation and selection markers work at any depth.
  New primitive node types: `container` (flex/grid), `heading`, `text`, `button`, `image`.

### 1.3 Reusable components (Stage B)
- `Manifest.components: ComponentDef[]` — `{ id, name, root, props?, variantProperty?, variants?, tokens? }`.
- Instances are nodes of type `component` with `ref`; the renderer renders the definition
  tree under the instance (ids `instance::definitionNode` on the canvas so nested nodes
  stay selectable). Edits inside an instance become **per-instance overrides**
  (`overrides[defNodeId] = { props, styles, responsive }`) and never touch the definition.
- `{{key}}` placeholders in definition text bind to per-instance property values.
- Variants: a named option set whose styles are the definition root's styles (load onto
  the root → edit with the inspector → save back); instances pick one option.
- Editing a definition happens in place (the canvas shows the definition as a one-node
  document; every instance updates live). Deleting a component detaches its instances
  first (content stays on the page). Detaching materializes the definition with the
  instance's overrides applied and fresh ids.

### 1.4 Design tokens (Stage C)
- `theme.tokens` with groups `color, font, fontSize, fontWeight, space, radius, shadow,
  container`; seeded from the theme palette/fonts/radius (so nothing changes until a
  token is edited). Node styles reference tokens as `$group.name`; the renderer resolves
  references at render time, so editing a token updates every referencing element (and
  the theme roles `--accent`, `--bg`, fonts and radius follow the tokens of the same role).
- Page-level overrides (`page.tokens`) and component-level overrides (`def.tokens`) merge
  over the global set for their scope.
- Rename rewrites every reference (pages, breakpoints, instances, components). Delete
  first replaces every reference by its resolved literal value, so nothing changes on the
  page. A dangling reference falls back to the inherited default and is reported by
  validation (it never breaks a render).
- Design System panel: scope (global / this page), add, rename, edit, delete, usage counts.

### 1.5 Responsive engine (Stage D)
- Breakpoints are now `laptop (≤1365px)`, `tablet (≤1023px)`, `mobile (≤767px)`, widest
  first. Inheritance is explicit: a breakpoint inherits everything it does not override
  from the wider ones (`stylesAt`, `inheritedFrom`), exactly as the media queries cascade.
- The inspector shows, per control and per breakpoint, whether the value is overridden
  there or inherited (and from where), with "inherit again" to drop one override.
- Editing on a breakpoint writes only that breakpoint's object — a tablet edit can never
  write laptop or desktop values (tested). Typography (font, size, weight, line height,
  letter spacing), spacing, layout (flex/grid), size and visibility are all overridable
  per breakpoint. Custom viewport widths (320–1920) are unchanged.

### 1.6 Visual interaction + layers (Stage E)
- Canvas: nested drop zones (middle band of a container = "into", edges = before/after;
  innermost node wins), alignment guides and spacing labels drawn by the bridge during a
  drag, breadcrumb of the selection (clickable), context-menu "move into / out of
  container", `Alt+↑↓` reorder and `Alt+←→` nest/unnest (mirrored in RTL, never while typing).
- Layers: recursive tree with indent, expand/collapse, child counts, drag to reorder and
  into containers, rename, hide/lock, multi-select, search, reveal. Selection is one
  source of truth (store) shared by canvas, layers and inspector.
- Every interaction goes through the same undoable store commands (one history entry per
  drag; failed or no-op moves record nothing).

### 1.7 Inspector (Stage F)
- Context-aware sections: layout (incl. flexbox/grid for containers), size, typography
  (text-bearing nodes), appearance, responsive. Token picker per control (`$` → link a
  token, click the chip to unlink), inheritance indicators, instance controls (edit
  definition, detach, properties, variant), breadcrumb header, structural buttons disabled
  for instance nodes and locked subtrees.

### 1.8 Code ↔ canvas (Stage F)
- Explicit workflow: "Apply code" parses the editor, validates and shows a plan — N text
  fields across M nodes, structural changes (added/removed elements) listed as **not
  imported** — then applies only on confirmation, as one undoable command. Unsynced edits
  are flagged, never overwritten by the canvas, and preserved when switching panels.

### 1.9 Authentication (the Persian instruction in the brief)
- **Password recovery**: `POST /auth/password/forgot` (same answer whether or not the
  account exists — no email probing) and `POST /auth/password/reset` (single-use token,
  30-minute TTL, revokes every session, signs the user in). Links use `TEKA_APP_URL`.
- **Change password**: `POST /me/password` (current password required; other sessions are
  revoked, the current one survives).
- **Email verification**: tokens issued on registration (when mail is configured),
  `POST /auth/email/resend`, `POST /auth/email/verify`; `TEKA_REQUIRE_EMAIL_VERIFICATION=1`
  gates sign-in until confirmed (off by default).
- **Hardening**: per-account brute-force guard (10 failures / 15 min → `429
  too_many_attempts`, even with the right password), constant-time path for unknown
  accounts, password length capped at 128 (bcrypt's 72-byte limit would otherwise truncate
  silently), async bcrypt (no event-loop blocking), a rejected session token now signs
  the user out everywhere in the SPA instead of leaving failing requests.
- **Mail delivery**: `TEKA_MAIL_WEBHOOK_URL` (+ optional bearer `TEKA_MAIL_WEBHOOK_TOKEN`)
  receives `{ to, subject, text, html }`; without a transport the server logs the mail
  (`[auth-mail]`) and the API says so — it never pretends an email was sent.

## 2. New and modified files
- **New (frontend)**: `lib/tree.ts`, `features/studio/ComponentsPanel.tsx`,
  `features/studio/DesignSystemPanel.tsx`, `features/auth/RecoveryPage.tsx`,
  `features/settings/SecuritySection.tsx`, tests `test/tree.test.ts`,
  `test/document-engine.test.ts`, `test/auth-session.test.ts`.
- **Modified (frontend)**: `lib/manifest.ts` (model, tokens, normalization, validation),
  `lib/manifestToHtml.ts` (tree renderer, instances, tokens, bridge), `stores/editor.ts`
  (tree-aware, components, tokens, keyboard moves, text-edit apply), `features/studio/`
  `LeftPanel` (tree layers, new tabs), `StyleControls`, `Inspector`, `CanvasStage`,
  `CodeView`, `StudioPage`, `TopBar`, `lib/api.ts`, `stores/auth.ts`, `lib/types.ts`,
  `features/auth/AuthPage.tsx`, `features/settings/SettingsPage.tsx`, `router.tsx`,
  `i18n/{fa,en}.ts`, `landing/i18n.ts`, `engine/coder.ts`.
- **New (server)**: `src/mail.js`, `test/document-engine.test.mjs`, `test/auth-recovery.test.mjs`.
- **Modified (server)**: `src/schema.js` (migrations 022), `src/auth.js`, `src/me.js`,
  `src/projects.js` (normalize on write), `src/capabilities.js`, `src/ai/edit.js`,
  `src/ratelimit.js` (`TEKA_RATE_LIMIT_MULTIPLIER`), `src/db.js` (`email_verified_at`).

## 3. Database / schema changes
- Migration `022_auth_action_tokens`: table `auth_action_tokens(id, user_id, kind,
  token_hash UNIQUE, expires_at, used_at, created_at)` — only SHA-256 of tokens is stored.
- Migration `022b_users_email_verified_at`: `users.email_verified_at TEXT` (nullable).
- Both are additive, guarded and run on SQLite and PostgreSQL.
- Manifest documents need **no schema change**: the tree, components and tokens live inside
  the existing `projects.manifest` / `project_versions.manifest` JSON columns and are
  normalized on write.

## 4. Tests executed (actual results)
| Suite | Result |
| --- | --- |
| frontend `tsc --noEmit` | 0 errors |
| frontend `vitest run` | 141 passed (tree 7, document engine 29, auth session 3, + all existing) |
| frontend `vite build` | OK |
| server `npm test` (SQLite) | 211 tests · 209 pass · 0 fail · 2 skipped (pre-existing) |
| server `npm run test:pg` (embedded PostgreSQL 17) | 212 tests · 210 pass · 0 fail · 2 skipped |
| Browser (headless Chromium, Persian account) | nested insert via library; breadcrumb; component create → 2 instances → edit definition updates both; design token edit re-themes the canvas; canvas drag reorders the document |

## 5. Security considerations
- Component instances, nested nodes and tokens are validated on the server with the same
  rules as root nodes; a client manifest is normalized **and** validated before any write
  or AI preview uses it.
- Reset/verification tokens are single-use, hashed at rest, TTL-bound, and a reset revokes
  every session; the forgot endpoint is rate-limited and reveals nothing about accounts.
- Links are built from `TEKA_APP_URL`, never from request headers.
- Mail webhooks are called server-side only; the bearer token never reaches the browser.

## 6. Deployment requirements
- `npm run build:all` rebuilds `server/dist/shared.mjs` (already part of the Vercel build).
- Set `TEKA_APP_URL` (public URL) so reset/confirmation links are correct.
- Optional: `TEKA_MAIL_WEBHOOK_URL` (+ `TEKA_MAIL_WEBHOOK_TOKEN`) for email delivery;
  `TEKA_REQUIRE_EMAIL_VERIFICATION=1` to gate sign-in on confirmation.
- Everything else unchanged from v4 (`DATABASE_URL` before merging).

## 7. Known limitations (honest list)
- Code ↔ canvas is text-only (structural code edits are reported, not imported) — full
  bidirectional sync is **not** claimed.
- Alignment guides are drawn from the pointer position against sibling edges during a
  drag; the dragged element itself is not previewed live on the canvas (HTML5 drag).
- Component variants store the definition root's styles only (not per-node overrides);
  per-node variant styling would need a deeper model.
- Free-form absolute positioning, columns/grid containers beyond `container.columns`, and
  multi-instance nesting deeper than one level of overrides are not modelled.
- Token undo/redo works through the command stack; concurrent edits of the same token on
  two devices are last-write-wins.
- Email delivery needs a webhook; without one, reset/confirmation mails are only logged.
- Admin panel and motion lab remain untranslated; Vazirmatn still loads from a CDN.
