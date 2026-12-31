import { create } from "zustand";
import type { Block, BlockType, BlockStyles, Breakpoint, Manifest, Page } from "@/lib/manifest";
import { createBlock, findBlock, findPage } from "@/lib/manifest";
import { uid } from "@/lib/utils";
import {
  DEFAULT_STUDIO_PREFS, clearStudioLayout, readStudioPrefs, writeStudioPrefs,
  STUDIO_PANEL_IDS, type StudioPanelId, type StudioPrefs,
} from "@/features/studio/studioPrefs";
export { CUSTOM_WIDTH_MIN, CUSTOM_WIDTH_MAX } from "@/features/studio/studioPrefs";

/* Command stack — every mutation pushes an inverse command (real undo/redo). */
type Command =
  | { do: () => void; undo: () => void; label: string };

export type CanvasMessage =
  | { type: "select"; id: string | null; additive?: boolean }
  | { type: "ready" }
  | { type: "text-edit"; id: string; field: string; value: string }
  | { type: "reorder"; fromId: string; toId: string; position: "before" | "after" }
  | { type: "context"; id: string | null; x: number; y: number }
  | { type: "resize"; id: string; prop: "maxWidth" | "paddingY"; value: number }
  | { type: "resize-end"; id: string; prop: "maxWidth" | "paddingY"; value: number | null };

export type DeviceKind = "desktop" | "laptop" | "tablet" | "mobile" | "custom";
export type StudioTool = "select" | "hand";

/** Frame widths per device preset; `custom` reads `customWidth`. */
export const DEVICE_WIDTH: Record<Exclude<DeviceKind, "custom">, number> = { desktop: 1280, laptop: 1024, tablet: 768, mobile: 390 };

interface EditorState {
  projectId: string | null;
  projectName: string;
  manifest: Manifest | null;
  dirty: boolean;
  saving: boolean;
  /** Last autosave failure message (null when the canvas is safely persisted). */
  saveError: string | null;
  selectedId: string | null;
  /** Every selected block id; `selectedId` is the primary (last selected) one. */
  selectedIds: string[];
  activePageId: string | null;
  device: DeviceKind;
  customWidth: number;
  zoom: number;
  tool: StudioTool;
  showGrid: boolean;
  snap: boolean;
  /** Panels hidden through the workspace menu (never the canvas). */
  hiddenPanels: StudioPanelId[];
  /** Bumped when the saved panel layout is reset — remounts the panel group. */
  layoutEpoch: number;
  /** Incremented to ask the canvas to scroll a block into view. */
  revealRequest: { id: string; n: number } | null;
  past: Command[];
  future: Command[];
  lastSavedAt: string | null;

  open: (projectId: string, projectName: string, manifest: Manifest) => void;
  close: () => void;

  select: (id: string | null, opts?: { additive?: boolean }) => void;
  selectAll: () => void;
  setActivePage: (pageId: string) => void;
  setDevice: (d: DeviceKind) => void;
  setCustomWidth: (w: number) => void;
  setZoom: (z: number) => void;
  setTool: (t: StudioTool) => void;
  setPrefs: (patch: Partial<Pick<StudioPrefs, "showGrid" | "snap">>) => void;
  togglePanel: (id: StudioPanelId, visible: boolean) => void;
  /** Restores the default panel sizes for every visibility combination. */
  resetLayout: () => void;
  /** Default device, zoom, grid, snap, custom width and visible panels + default panel sizes. */
  resetWorkspace: () => void;
  /** Applies the workspace stored on the account (already sanitized by the caller). */
  applyStudioPrefs: (prefs: StudioPrefs) => void;
  revealBlock: (id: string) => void;
  setSaveError: (message: string | null) => void;

  addBlock: (type: BlockType, at?: number) => void;
  removeBlock: (id: string) => void;
  removeSelected: () => void;
  /** Locked blocks are skipped silently. */
  removeBlockIds: (ids: string[]) => void;
  duplicateBlock: (id: string) => void;
  duplicateSelected: () => void;
  duplicateBlockIds: (ids: string[]) => void;
  copySelected: () => Block[] | null;
  paste: () => void;
  moveBlock: (fromId: string, toId: string, position: "before" | "after") => void;
  reorderBlock: (id: string, toIndex: number) => void;
  nudgeBlock: (id: string, dir: -1 | 1) => void;
  updateProps: (id: string, patch: Record<string, unknown>) => void;
  /** Desktop styles when `bp` is omitted; otherwise only that breakpoint's override. */
  updateStyles: (id: string, patch: Partial<BlockStyles>, bp?: Breakpoint) => void;
  /** Removes every override of one breakpoint so the block falls back to desktop. */
  clearBreakpoint: (id: string, bp: Breakpoint) => void;
  setHiddenOn: (id: string, bp: Breakpoint, hidden: boolean) => void;
  setBlockMeta: (id: string, patch: { name?: string; hidden?: boolean; locked?: boolean }) => void;
  toggleHidden: (ids?: string[]) => void;
  toggleLocked: (ids?: string[]) => void;
  setBlockAnimation: (id: string, preset: string | undefined, params?: Record<string, number | string>) => void;
  replaceManifest: (next: Manifest, label: string) => void;
  addPage: (name: string) => void;
  renamePage: (pageId: string, name: string) => void;
  removePage: (pageId: string) => void;

  /* Gesture API — live drags (resize handles) must not flood the history:
     begin once, apply as many transient updates as needed, end with ONE command. */
  beginGesture: () => void;
  applyGesture: (mutate: (m: Manifest) => void) => void;
  endGesture: (label: string) => void;

  undo: () => void;
  redo: () => void;
  markSaved: (at: string) => void;
}

/** Canonical (registry) order for the hidden-panel list. */
function sanitizeHidden(ids: string[]): StudioPanelId[] {
  return STUDIO_PANEL_IDS.filter((id) => ids.includes(id));
}

function clone(m: Manifest): Manifest {
  return JSON.parse(JSON.stringify(m));
}

/** In-memory clipboard (never persisted): whole block objects with fresh ids on paste. */
let clipboard: Block[] | null = null;

export const useEditor = create<EditorState>((set, get) => {
  /** commit applies a mutation and records its inverse for undo/redo */
  function commit(label: string, mutate: (m: Manifest) => void) {
    const { manifest, past } = get();
    if (!manifest) return;
    const snapshot = clone(manifest);
    const next = clone(manifest);
    mutate(next);
    set({
      manifest: next,
      dirty: true,
      past: [...past.slice(-49), { label, do: () => set({ manifest: next, dirty: true }), undo: () => set({ manifest: snapshot, dirty: true }) }],
      future: [],
    });
  }

  /** Locked blocks never take part in destructive or structural operations. */
  const unlocked = (ids: string[]): string[] => {
    const { manifest } = get();
    if (!manifest) return [];
    return ids.filter((id) => !findBlock(manifest, id)?.block.locked);
  };

  let gestureSnapshot: Manifest | null = null;
  // the workspace remembers the last device + zoom across sessions
  const studioPrefs = readStudioPrefs();

  return {
    projectId: null,
    projectName: "",
    manifest: null,
    dirty: false,
    saving: false,
    saveError: null,
    selectedId: null,
    selectedIds: [],
    activePageId: null,
    device: studioPrefs.device,
    customWidth: studioPrefs.customWidth,
    zoom: studioPrefs.zoom,
    tool: "select",
    showGrid: studioPrefs.showGrid,
    snap: studioPrefs.snap,
    hiddenPanels: studioPrefs.hiddenPanels,
    layoutEpoch: 0,
    revealRequest: null,
    past: [],
    future: [],
    lastSavedAt: null,

    open: (projectId, projectName, manifest) =>
      set({ projectId, projectName, manifest, dirty: false, selectedId: null, selectedIds: [], activePageId: manifest.pages[0]?.id ?? null, past: [], future: [], lastSavedAt: null, saveError: null }),
    close: () => set({ projectId: null, projectName: "", manifest: null, dirty: false, selectedId: null, selectedIds: [] }),

    select: (id, opts) => {
      const { manifest } = get();
      if (id === null) { set({ selectedId: null, selectedIds: [] }); return; }
      if (!manifest || !findBlock(manifest, id)) return;
      if (opts?.additive) {
        const cur = get().selectedIds.includes(id) ? get().selectedIds.filter((x) => x !== id) : [...get().selectedIds, id];
        set({ selectedIds: cur, selectedId: cur[cur.length - 1] ?? null });
        return;
      }
      set({ selectedId: id, selectedIds: [id] });
    },
    selectAll: () => {
      const { manifest, activePageId } = get();
      const page = manifest && activePageId ? findPage(manifest, activePageId) : undefined;
      if (!page) return;
      const ids = page.blocks.map((b) => b.id);
      set({ selectedIds: ids, selectedId: ids[ids.length - 1] ?? null });
    },
    setActivePage: (pageId) => set({ activePageId: pageId, selectedId: null, selectedIds: [] }),
    setDevice: (device) => { writeStudioPrefs({ device }); set({ device }); },
    setCustomWidth: (customWidth) => { writeStudioPrefs({ customWidth }); set({ customWidth }); },
    setZoom: (zoom) => { writeStudioPrefs({ zoom }); set({ zoom }); },
    setTool: (tool) => set({ tool }),
    setPrefs: (patch) => { writeStudioPrefs(patch); set(patch); },
    togglePanel: (id, visible) => {
      const cur = get().hiddenPanels;
      const hiddenPanels = visible ? cur.filter((x) => x !== id) : cur.includes(id) ? cur : [...cur, id];
      writeStudioPrefs({ hiddenPanels });
      set({ hiddenPanels: sanitizeHidden(hiddenPanels) });
    },
    resetLayout: () => { clearStudioLayout(); set((st) => ({ layoutEpoch: st.layoutEpoch + 1 })); },
    resetWorkspace: () => {
      clearStudioLayout();
      writeStudioPrefs({ ...DEFAULT_STUDIO_PREFS, hiddenPanels: [] });
      set({
        device: DEFAULT_STUDIO_PREFS.device,
        zoom: DEFAULT_STUDIO_PREFS.zoom,
        customWidth: DEFAULT_STUDIO_PREFS.customWidth,
        showGrid: DEFAULT_STUDIO_PREFS.showGrid,
        snap: DEFAULT_STUDIO_PREFS.snap,
        hiddenPanels: [],
        layoutEpoch: get().layoutEpoch + 1,
      });
    },
    applyStudioPrefs: (prefs) => set({
      device: prefs.device,
      zoom: prefs.zoom,
      customWidth: prefs.customWidth,
      showGrid: prefs.showGrid,
      snap: prefs.snap,
      hiddenPanels: prefs.hiddenPanels,
    }),
    revealBlock: (id) => set((st) => ({ revealRequest: { id, n: (st.revealRequest?.n ?? 0) + 1 } })),
    setSaveError: (saveError) => set({ saveError }),

    addBlock: (type, at) => {
      const { activePageId, manifest } = get();
      if (!manifest || !activePageId) return;
      const page = findPage(manifest, activePageId);
      if (!page) return;
      // never insert a second nav/footer — and never record a no-op command
      if ((type === "nav" || type === "footer") && page.blocks.some((b) => b.type === type)) return;
      const block = createBlock(type);
      commit(
        `add ${type}`,
        (m) => {
          const p = findPage(m, activePageId)!;
          const footerIdx = p.blocks.findIndex((b) => b.type === "footer");
          p.blocks.splice(at ?? (footerIdx >= 0 ? footerIdx : p.blocks.length), 0, block);
        },
      );
      set({ selectedId: block.id, selectedIds: [block.id] });
    },

    removeBlock: (id) => get().removeBlockIds([id]),
    removeSelected: () => get().removeBlockIds(get().selectedIds),

    /** Shared by the single and multi-select paths; locked blocks are skipped. */
    removeBlockIds: (ids) => {
      const { manifest } = get();
      if (!manifest) return;
      const targets = new Set(unlocked(ids));
      if (!targets.size) return;
      commit(
        targets.size === 1 ? `delete ${findBlock(manifest, [...targets][0]!)?.block.type}` : `delete ${targets.size} blocks`,
        (m) => { for (const p of m.pages) p.blocks = p.blocks.filter((b) => !targets.has(b.id)); },
      );
      set({ selectedId: null, selectedIds: [] });
    },

    duplicateBlock: (id) => get().duplicateBlockIds([id]),
    duplicateSelected: () => get().duplicateBlockIds(get().selectedIds),

    duplicateBlockIds: (ids) => {
      const { manifest } = get();
      if (!manifest) return;
      const targets = unlocked(ids)
        .map((id) => findBlock(manifest, id))
        .filter((f): f is NonNullable<typeof f> => Boolean(f));
      if (!targets.length) return;
      const copies = targets.map(({ block }) => ({ ...JSON.parse(JSON.stringify(block)), id: uid("bl") } as Block));
      commit(
        targets.length === 1 ? `duplicate ${targets[0]!.block.type}` : `duplicate ${targets.length} blocks`,
        (m) => {
          // insert each copy right after its source, page by page, bottom-up so indexes stay valid
          const byPage = new Map<string, { index: number; copy: Block }[]>();
          targets.forEach((t, i) => { const arr = byPage.get(t.page.id) ?? []; arr.push({ index: t.index, copy: copies[i]! }); byPage.set(t.page.id, arr); });
          for (const [pageId, arr] of byPage) {
            const p = findPage(m, pageId)!;
            arr.sort((a, b) => b.index - a.index).forEach(({ index, copy }) => p.blocks.splice(index + 1, 0, copy));
          }
        },
      );
      set({ selectedIds: copies.map((c) => c.id), selectedId: copies[copies.length - 1]!.id });
    },

    copySelected: () => {
      const { manifest, selectedIds } = get();
      if (!manifest) return null;
      const blocks = selectedIds.map((id) => findBlock(manifest, id)?.block).filter((b): b is Block => Boolean(b));
      if (!blocks.length) return null;
      clipboard = JSON.parse(JSON.stringify(blocks));
      return clipboard;
    },

    paste: () => {
      const { manifest, activePageId } = get();
      if (!manifest || !activePageId || !clipboard?.length) return;
      const copies = clipboard.map((b) => ({ ...JSON.parse(JSON.stringify(b)), id: uid("bl") }));
      commit(
        copies.length === 1 ? `paste ${copies[0]!.type}` : `paste ${copies.length} blocks`,
        (m) => {
          const p = findPage(m, activePageId)!;
          const after = get().selectedId ? p.blocks.findIndex((b) => b.id === get().selectedId) : p.blocks.length - 1;
          const at = after >= 0 ? after + 1 : Math.max(0, p.blocks.length - 1);
          p.blocks.splice(at, 0, ...copies);
        },
      );
      set({ selectedIds: copies.map((c) => c.id), selectedId: copies[copies.length - 1]!.id });
    },

    moveBlock: (fromId, toId, position) => {
      const { activePageId, manifest } = get();
      if (!activePageId || !manifest) return;
      const page = findPage(manifest, activePageId);
      if (!page) return;
      const toIdx = page.blocks.findIndex((b) => b.id === toId);
      if (toIdx < 0) return;
      const target = position === "before" ? toIdx : toIdx + 1;
      get().reorderBlock(fromId, target > page.blocks.findIndex((b) => b.id === fromId) ? target - 1 : target);
    },

    reorderBlock: (id, toIndex) => {
      const { manifest, activePageId } = get();
      if (!manifest || !activePageId) return;
      const page = findPage(manifest, activePageId)!;
      const from = page.blocks.findIndex((b) => b.id === id);
      if (from < 0 || page.blocks[from]!.locked) return;
      const to = Math.max(0, Math.min(page.blocks.length - 1, toIndex));
      if (from === to) return;
      commit(
        "reorder",
        (m) => {
          const p = findPage(m, activePageId)!;
          const [moved] = p.blocks.splice(from, 1);
          p.blocks.splice(to, 0, moved!);
        },
      );
    },

    nudgeBlock: (id, dir) => {
      const { manifest, activePageId } = get();
      if (!manifest || !activePageId) return;
      const page = findPage(manifest, activePageId)!;
      const idx = page.blocks.findIndex((b) => b.id === id);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= page.blocks.length) return;
      get().reorderBlock(id, target);
    },

    updateProps: (id, patch) => {
      commit("edit props", (m) => { const b = findBlock(m, id)?.block; if (b) b.props = { ...b.props, ...patch }; });
    },

    updateStyles: (id, patch, bp) => {
      commit(
        bp ? `edit ${bp} styles` : "edit styles",
        (m) => {
          const b = findBlock(m, id)?.block;
          if (!b) return;
          if (!bp) { b.styles = { ...b.styles, ...patch } as BlockStyles; return; }
          // breakpoint edits only touch that breakpoint's override object — the
          // desktop (base) styles are never written from a narrower breakpoint
          const next: Partial<BlockStyles> = { ...(b.responsive?.[bp] ?? {}) };
          for (const [k, v] of Object.entries(patch)) { if (v === undefined || v === "") delete next[k]; else (next as Record<string, unknown>)[k] = v; }
          b.responsive = { ...b.responsive, [bp]: next };
          if (!Object.keys(next).length) delete b.responsive[bp];
          if (b.responsive && !Object.keys(b.responsive).length) delete b.responsive;
        },
      );
    },

    clearBreakpoint: (id, bp) => {
      commit(`clear ${bp} overrides`, (m) => {
        const b = findBlock(m, id)?.block;
        if (!b?.responsive) return;
        delete b.responsive[bp];
        if (!Object.keys(b.responsive).length) delete b.responsive;
        b.hiddenOn = b.hiddenOn?.filter((x) => x !== bp);
        if (b.hiddenOn && !b.hiddenOn.length) delete b.hiddenOn;
      });
    },

    setHiddenOn: (id, bp, hidden) => {
      commit(`${hidden ? "hide" : "show"} on ${bp}`, (m) => {
        const b = findBlock(m, id)?.block;
        if (!b) return;
        const setBp = new Set(b.hiddenOn ?? []);
        if (hidden) setBp.add(bp); else setBp.delete(bp);
        b.hiddenOn = setBp.size ? [...setBp] : undefined;
      });
    },

    setBlockMeta: (id, patch) => {
      commit(
        patch.name !== undefined ? "rename layer" : patch.hidden !== undefined ? (patch.hidden ? "hide block" : "show block") : (patch.locked ? "lock block" : "unlock block"),
        (m) => {
          const b = findBlock(m, id)?.block;
          if (!b) return;
          if (patch.name !== undefined) { if (patch.name.trim()) b.name = patch.name.trim().slice(0, 60); else delete b.name; }
          if (patch.hidden !== undefined) b.hidden = patch.hidden ? true : undefined;
          if (patch.locked !== undefined) b.locked = patch.locked ? true : undefined;
        },
      );
    },

    toggleHidden: (ids) => {
      const targets = ids ?? get().selectedIds;
      const { manifest } = get();
      if (!manifest) return;
      const anyVisible = targets.some((id) => !findBlock(manifest, id)?.block.hidden);
      targets.forEach((id) => get().setBlockMeta(id, { hidden: anyVisible }));
    },

    toggleLocked: (ids) => {
      const targets = ids ?? get().selectedIds;
      const { manifest } = get();
      if (!manifest) return;
      const anyUnlocked = targets.some((id) => !findBlock(manifest, id)?.block.locked);
      targets.forEach((id) => get().setBlockMeta(id, { locked: anyUnlocked }));
    },

    setBlockAnimation: (id, preset, params) => {
      commit(
        "assign motion",
        (m) => {
          const b = findBlock(m, id)?.block;
          if (!b) return;
          b.animation = preset;
          if (preset && params) {
            b.props = { ...b.props, _anim: { ...params } };
          } else {
            delete (b.props as { _anim?: unknown })._anim;
          }
        },
      );
    },

    /** Full-manifest replacement (AI Copilot apply) — undoable like every other command. */
    replaceManifest: (next, label) => {
      const { manifest, past } = get();
      if (!manifest) return;
      const snapshot = clone(manifest);
      const cloned = clone(next);
      set({
        manifest: cloned,
        dirty: true,
        selectedId: null,
        selectedIds: [],
        activePageId: cloned.pages[0]?.id ?? null,
        past: [...past.slice(-49), { label, do: () => set({ manifest: cloned, dirty: true }), undo: () => set({ manifest: snapshot, dirty: true }) }],
        future: [],
      });
    },

    beginGesture: () => { gestureSnapshot = clone(get().manifest!); },
    applyGesture: (mutate) => {
      const { manifest } = get();
      if (!manifest || !gestureSnapshot) return;
      const next = clone(manifest);
      mutate(next);
      set({ manifest: next, dirty: true, future: [] });
    },
    endGesture: (label) => {
      const { past } = get();
      const snapshot = gestureSnapshot;
      gestureSnapshot = null;
      if (!snapshot) return;
      const current = get().manifest;
      if (!current || JSON.stringify(current) === JSON.stringify(snapshot)) return; // nothing moved
      set({ past: [...past.slice(-49), { label, do: () => set({ manifest: current, dirty: true }), undo: () => set({ manifest: snapshot, dirty: true }) }] });
    },

    addPage: (name) => {
      const { manifest } = get();
      if (!manifest) return;
      const page: Page = { id: uid("pg"), name, path: `/${name.toLowerCase().replace(/\s+/g, "-")}`, blocks: [createBlock("nav"), createBlock("footer")] };
      commit(
        `add page ${name}`,
        (m) => { m.pages.push(page); },
      );
      set({ activePageId: page.id, selectedId: null, selectedIds: [] });
    },

    renamePage: (pageId, name) => {
      commit(
        "rename page",
        (m) => { const p = findPage(m, pageId); if (p) p.name = name; },
      );
    },

    removePage: (pageId) => {
      const { manifest } = get();
      if (!manifest || manifest.pages.length <= 1) return;
      const page = findPage(manifest, pageId)!;
      commit(
        `remove page ${page.name}`,
        (m) => { m.pages = m.pages.filter((p) => p.id !== pageId); },
      );
      set({ activePageId: get().manifest!.pages[0]!.id, selectedId: null, selectedIds: [] });
    },

    undo: () => {
      const { past, future } = get();
      const cmd = past[past.length - 1];
      if (!cmd) return;
      cmd.undo();
      set({ past: past.slice(0, -1), future: [...future, cmd], dirty: true, selectedId: null, selectedIds: [] });
    },
    redo: () => {
      const { past, future } = get();
      const cmd = future[future.length - 1];
      if (!cmd) return;
      cmd.do();
      set({ future: future.slice(0, -1), past: [...past, cmd], dirty: true, selectedId: null, selectedIds: [] });
    },
    markSaved: (at) => set({ dirty: false, saving: false, lastSavedAt: at, saveError: null }),
  };
});

export function selectedBlock(manifest: Manifest | null, selectedId: string | null): Block | undefined {
  if (!manifest || !selectedId) return undefined;
  return findBlock(manifest, selectedId)?.block;
}

/** Effective styles for a block at a breakpoint: desktop base overlaid by that
 *  breakpoint's explicit overrides (the same resolution the renderer applies). */
export function stylesAt(block: Block, bp?: Breakpoint): BlockStyles {
  if (!bp) return { ...block.styles };
  return { ...block.styles, ...(block.responsive?.[bp] ?? {}) };
}

/** True when a breakpoint has any override of its own (to show "inherited" state). */
export function hasOverride(block: Block, bp: Breakpoint, key: keyof BlockStyles): boolean {
  return (block.responsive?.[bp]?.[key] ?? undefined) !== undefined;
}
