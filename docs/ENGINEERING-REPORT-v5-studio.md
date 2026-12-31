# Engineering report v5 — TEKA Studio: from mockup to a real editor

Branch `feat/v4-persistence-persian-first` (on top of the v4 persistence + Persian-first work in
`ENGINEERING-REPORT-v4.md`). Every claim below was verified either by an automated test or by
driving the real application in a browser; the incomplete items are listed in §4.

## 1. What was implemented

### 1.1 A style engine where every inspector control has an effect
- `BlockStyles` grew real layout and appearance properties: `maxWidth, paddingY, paddingX, minHeight,
  marginTop, marginBottom, textAlign, background, textColor, radius, border, shadow, opacity`.
- `manifestToHtml` emits each block's styles as CSS custom properties consumed by one `[data-teka-id]`
  rule, so the same values drive the canvas, the published page and the static export.
- The inspector (`StyleControls`) renders only controls that map to those keys; nothing decorative.

### 1.2 Responsive overrides that never leak across breakpoints
- `Block.responsive = { tablet?, mobile? }` holds per-breakpoint overrides. The renderer emits
  `@media (max-width: 1023px / 767px)` blocks that override **only** the variables set on that
  breakpoint. A mobile edit therefore cannot overwrite the desktop value.
- `hiddenOn` hides a block per breakpoint (`display:none` in the matching media query).
- Editing on a narrow device writes into that breakpoint's object only (`updateStyles(id, patch, bp)`);
  "Clear {device} overrides" removes the whole object and the block falls back to desktop.
- Verified by `studio-editor.test.ts` ("a mobile edit writes only the mobile override — desktop styles
  are untouched", "the renderer emits breakpoint media queries that only override variables").

### 1.3 Canvas interactions (iframe bridge)
- Select (click, Shift-click multi-select), context menu (duplicate, copy, bring forward, send backward,
  lock/unlock, hide/show, delete), inline text editing, resize handles (east = width, south = padding)
  with one history entry per drag (gesture API), hand tool for panning, zoom (25 % – 200 %) and
  fit-to-screen, canvas grid, devices: desktop / laptop / tablet / mobile / custom (320–1920 px).

### 1.4 Layers panel
- Search, Shift multi-select, drag to reorder, inline rename, hide/show, lock/unlock, reveal on canvas,
  duplicate, delete. Lock and hide are document state (`Block.locked / hidden`), not UI state: locked
  blocks refuse destructive operations; hidden blocks are omitted from the published page.

### 1.5 History, autosave and save states
- Command-stack undo/redo (50 entries), one entry per drag. Autosave is debounced (1.5 s) and goes
  through the server's project persistence (`PATCH /projects/:id` with `autosave: true`, which does not
  create a version row). The toolbar pill shows: saving / saved / save failed; a failed save keeps the
  canvas dirty and surfaces the error.
- Manual save (`Ctrl+S`) creates a version row (restorable from the History popover).

### 1.6 Keyboard shortcuts (never while typing)
- `Ctrl+Z / Ctrl+Shift+Z / Ctrl+S / Ctrl+D / Ctrl+C / Ctrl+V / Ctrl+A / Delete / Esc / Ctrl+I / Ctrl+K`,
  all guarded by an `isTyping()` check, with a discoverable reference in the top bar (localized).

### 1.7 AI copilot that never silently overwrites
- `POST /projects/:id/edit` with `preview: true` patches the **client's** canvas manifest (validated,
  falling back to the stored one), charges 15 credits under an idempotency key and saves nothing.
- The panel shows the proposed operations; **Apply** commits them as one undoable command,
  **Reject** calls `POST /projects/:id/edit/reject`, which refunds exactly once (and only for the owner).
- Covered by `server/test/ai-preview.test.mjs` (4 tests, SQLite + PostgreSQL).

### 1.8 Code view without data loss
- Previously any manifest change (including the code view's own 250 ms flush) reset the editor, so
  typed code vanished. Now the editor is only reseeded when it holds the previous render verbatim;
  unsynced text is kept, flagged ("unsynced edits"), and when the canvas changes underneath it a
  banner offers **Reload from canvas** (explicit discard) instead of clobbering.
- The canvas and the code view stay mounted together (only one is visible): switching views neither
  reloads the iframe nor drops the code. Closing the tab with unsynced code triggers the browser's
  `beforeunload` guard.
- Scope (unchanged, stated in the UI): round-trip sync imports **text** edits inside `[data-teka-text]`;
  structural code edits are kept in the editor and exported but not re-imported into the visual canvas.
- Fixed while testing: the Monaco editor was laid out off-screen inside the RTL document — its host is
  now `dir="ltr"` (same for the version-compare diff editor).

### 1.9 Workspace customization, persisted per user
- Workspace menu: show/hide the pages-layers panel, the inspector and the history-console panel;
  "Reset panel sizes"; "Reset workspace" (device, zoom, grid, snap, custom width, visible panels, sizes).
- Panel sizes are stored by `react-resizable-panels` per visible-panel combination
  (`react-resizable-panels:teka-studio-layout:<ids>`); hidden panels are not rendered at all.
- Preferences live in `localStorage` (`teka.studio`, validated on read) **and** are mirrored to the
  account (`ui_prefs.studio`, validated field by field on the server — `sanitizeStudioPrefs` in
  `server/src/me.js`) so the workspace follows the user across devices; a signed-out visitor never
  touches the network, and a failed mirror never blocks the local write.

### 1.10 Persian-first, RTL, centralized translations
- Every Studio surface now reads from `frontend/src/i18n` (`fa` default, `en` complete; the
  dictionaries are typed so a missing key fails the build): top bar, workspace menu, device labels,
  layers, block library, inspector fields, Telegram channel section, AI Builder (edit / critic /
  agent), copilot, publish dialog, version compare, save states, errors.
- Screenshots: `fa-studio-canvas.png`, `fa-studio-code.png`, `fa-ai-panel.png`, `fa-workspace-menu.png`.

### 1.11 Fixed along the way
- A fresh project (skeleton manifest with zero pages) rendered an empty pages panel — the first page
  could not be created from Studio. The pages tab and the canvas now offer "New page" for such projects.

## 2. Verification

| Suite | Result |
| --- | --- |
| `frontend`: `tsc --noEmit` | 0 errors |
| `frontend`: `vitest run` | 10 files, 102 tests passed (12 editor, 17 prefs/mirror, 4 code-view, i18n parity, …) |
| `frontend`: `vite build` | OK |
| `server`: `npm test` (SQLite) | 200 tests, 198 pass, 0 fail, 2 skipped (pre-existing) |
| `server`: `npm run test:pg` (embedded PostgreSQL 17) | 201 tests, 199 pass, 0 fail, 2 skipped (pre-existing) |
| Browser (headless Chromium, Persian account) | workspace menu hide/show + reset; layout persistence per combination; code view: dirty badge, stale banner, reload; Monaco rendering; AI panel Persian |

## 3. Deployment
Unchanged from v4 (`ENGINEERING-REPORT-v4.md` §4): set `DATABASE_URL` (PostgreSQL) in Vercel before
merging; the API refuses ephemeral stores in production by design.

## 4. Remaining limitations (honest list)
- **No true nesting / components / variants.** Blocks are a flat list per page; "components" means the
  block library, not reusable instances. Multi-select works, parent–child selection does not exist.
- **Laptop and custom viewports have no own override layer**; only tablet (≤1023 px) and mobile (≤767 px).
- **Structural code edits are not re-imported** into the visual canvas (text edits are).
- **Layout is a vertical stack.** Blocks reorder by dragging on the canvas (drop before/after) and in
  the layers panel; there is no free-form absolute positioning, no columns/grid containers yet.
- **AI critic / agent** apply their results as versions without a preview step (the *edit* tab is
  preview-first; critic "one-click fixes" and the agent's approved plan are not previewed as diffs).
- **Console log lines** (`BottomPanel`) are English developer logs, by design.
- **Vazirmatn** is loaded from Google Fonts; no self-hosted copy is bundled yet.
- **Password reset / email verification** are still absent (unchanged from v4).
- **Admin panel and motion lab** are not localized yet (unchanged from v4).
- **Workspace prefs mirror** is write-through to `ui_prefs.studio`; the server does not yet merge
  concurrent edits from two devices (last write wins per field set).
