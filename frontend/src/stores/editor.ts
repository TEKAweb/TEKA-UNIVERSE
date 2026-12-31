import { create } from "zustand";
import type { Block, BlockType, BlockStyles, Breakpoint, ComponentDef, DesignTokens, Manifest, Page, TokenGroup } from "@/lib/manifest";
import { createBlock, findBlock, findPage, normalizeManifest, parseTokenRef, type BlockLocation } from "@/lib/manifest";
import { uid } from "@/lib/utils";
import {
  childrenOf, cloneSubtree, detachInstance, insertNode, instanceCount, isStructurallyLocked, moveNode, resolveNodeRef,
  subtreeIds, walkSubtreeList,
} from "@/lib/tree";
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
  | { type: "reorder"; fromId: string; toId: string; position: "before" | "after" | "into" }
  | { type: "context"; id: string | null; x: number; y: number }
  | { type: "resize"; id: string; prop: "maxWidth" | "paddingY"; value: number }
  | { type: "resize-end"; id: string; prop: "maxWidth" | "paddingY"; value: number | null };

export type StudioTool = "select" | "hand";
/** Preview devices; `custom` reads `customWidth`. */
export type DeviceKind = "desktop" | "laptop" | "tablet" | "mobile" | "custom";

/** Frame widths per device preset; `custom` reads `customWidth`. */
export const DEVICE_WIDTH: Record<Exclude<DeviceKind, "custom">, number> = { desktop: 1280, laptop: 1024, tablet: 768, mobile: 390 };

export interface MoveTarget { parentId: string | null; index: number; pageId?: string }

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
  /** v5 · when set, the canvas/layers/inspector edit this component's definition instead of a page. */
  editingComponentId: string | null;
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

  addBlock: (type: BlockType, at?: number, parentId?: string | null) => void;
  removeBlock: (id: string) => void;
  removeSelected: () => void;
  /** Locked blocks are skipped silently. */
  removeBlockIds: (ids: string[]) => void;
  duplicateBlock: (id: string) => void;
  duplicateSelected: () => void;
  duplicateBlockIds: (ids: string[]) => void;
  copySelected: () => Block[] | null;
  paste: () => void;
  pasteInto: (parentId: string | null, index?: number) => void;
  moveBlock: (fromId: string, toId: string, position: "before" | "after" | "into") => void;
  /** v5 · moves a node (with its subtree) to any parent/index (page roots when parentId is null). */
  moveNodeTo: (id: string, target: MoveTarget) => boolean;
  reorderBlock: (id: string, toIndex: number) => void;
  nudgeBlock: (id: string, dir: -1 | 1) => void;
  /** v5 · keyboard moves: Alt+↑/↓ reorder among siblings, Alt+→ into the previous sibling, Alt+← out after the parent. */
  keyboardMove: (id: string, key: "ArrowUp" | "ArrowDown" | "ArrowRight" | "ArrowLeft") => void;
  updateProps: (id: string, patch: Record<string, unknown>) => void;
  /** v5 · several text edits (code view apply) as ONE undoable command; instance nodes get overrides. */
  applyTextEdits: (edits: { id: string; patch: Record<string, unknown> }[]) => number;
  /** Desktop styles when `bp` is omitted; otherwise only that breakpoint's override. */
  updateStyles: (id: string, patch: Partial<BlockStyles>, bp?: Breakpoint) => void;
  /** Removes one key from a breakpoint so it inherits from the wider breakpoint again. */
  clearStyleOverride: (id: string, bp: Breakpoint, key: keyof BlockStyles) => void;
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

  /* ── v5 · components ── */
  createComponentFromSelection: (name: string) => string | null;
  insertComponentInstance: (componentId: string, parentId?: string | null) => string | null;
  detachInstance: (id: string) => boolean;
  deleteComponent: (componentId: string) => boolean;
  renameComponent: (componentId: string, name: string) => void;
  setComponentProp: (componentId: string, key: string, patch: Partial<{ key: string; label: string; defaultValue: string }>) => void;
  removeComponentProp: (componentId: string, key: string) => void;
  addComponentVariant: (componentId: string, name: string) => void;
  removeComponentVariant: (componentId: string, name: string) => void;
  setComponentVariantProperty: (componentId: string, propKey: string | undefined) => void;
  /** Copies a variant's saved styles onto the definition root (so they can be edited with the inspector). */
  loadComponentVariantStyles: (componentId: string, name: string) => void;
  /** Stores the definition root's current styles as the variant's styles. */
  saveComponentVariantStyles: (componentId: string, name: string) => void;
  setEditingComponent: (componentId: string | null) => void;
  /** Instance-level: sets one exposed property value (`{{key}}` placeholders update everywhere in the instance). */
  setInstanceProp: (id: string, key: string, value: string) => void;
  setInstanceVariant: (id: string, variant: string | undefined) => void;

  /* ── v5 · design tokens ── */
  setToken: (group: TokenGroup, name: string, value: string | number, pageLevel?: boolean) => void;
  renameToken: (group: TokenGroup, oldName: string, newName: string) => boolean;
  /** Deletes a token; references are first replaced by their resolved literal values so nothing renders differently. */
  deleteToken: (group: TokenGroup, name: string, pageLevel?: boolean) => number;
  tokenUsage: (group: TokenGroup, name: string) => number;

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

/** In-memory clipboard (never persisted): whole subtrees with fresh ids on paste. */
let clipboard: Block[] | null = null;

/** Where new nodes go by default: inside the selected container, else after the selection. */
function defaultInsertTarget(manifest: Manifest, selectedId: string | null): MoveTarget {
  if (!selectedId) return { parentId: null, index: activeList(manifest, null).length };
  const ref = resolveNodeRef(manifest, selectedId);
  if (!ref) return { parentId: null, index: activeList(manifest, null).length };
  if (ref.kind === "instance-node") return { parentId: ref.instance.id, index: 0 };
  const node = ref.node;
  if (node.type === "container") return { parentId: node.id, index: childrenOf(node).length };
  return { parentId: ref.parent?.id ?? null, index: ref.index + 1 };
}

/** The list the "add / paste" operations write into: the edited page roots, or the edited component's root children. */
export function activeList(m: Manifest, editingComponentId: string | null): Block[] {
  if (editingComponentId) {
    const def = m.components?.find((c) => c.id === editingComponentId);
    if (def) {
      if (!Array.isArray(def.root.children)) def.root.children = [];
      return def.root.children;
    }
  }
  const page = m.pages[0];
  return page ? page.blocks : [];
}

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

  /** Nodes that may be deleted / duplicated / moved: unlocked, not under a locked ancestor, not inside an instance. */
  const unlocked = (ids: string[]): string[] => {
    const { manifest, editingComponentId } = get();
    if (!manifest) return [];
    return ids.filter((id) => {
      if (isStructurallyLocked(manifest, id)) return false;
      // the edited component's root is the frame itself — never a target
      if (editingComponentId && id === manifest.components?.find((c) => c.id === editingComponentId)?.root.id) return false;
      return true;
    });
  };

  /** Applies `write` to the node a canvas id addresses: plain nodes are edited in
     place; nodes inside a component instance write an override on the instance. */
  function editNode(m: Manifest, id: string, write: (node: Block) => void, writeOverride?: (ov: NonNullable<Block["overrides"]>[string]) => void): void {
    const ref = resolveNodeRef(m, id);
    if (!ref) return;
    if (ref.kind === "node") { write(ref.node); return; }
    if (!writeOverride) return;
    const inst = ref.instance;
    if (!inst.overrides) inst.overrides = {};
    const ov = (inst.overrides[ref.defNode.id] ??= {});
    writeOverride(ov);
    if (!Object.keys(ov).length) delete inst.overrides[ref.defNode.id];
    if (!Object.keys(inst.overrides).length) delete inst.overrides;
  }

  /** Rewrites every token reference `$group.old` → `$group.new` across pages, breakpoints, instances and components. */
  function renameTokenRefs(m: Manifest, group: TokenGroup, oldName: string, newName: string): number {
    let count = 0;
    const rewrite = (styles: Partial<BlockStyles> | undefined) => {
      if (!styles) return;
      for (const key of Object.keys(styles)) {
        const r = parseTokenRef(styles[key]);
        if (r && r.group === group && r.name === oldName) { (styles as Record<string, unknown>)[key] = `$${group}.${newName}`; count += 1; }
      }
    };
    const visit = (node: Block) => {
      rewrite(node.styles);
      for (const o of Object.values(node.responsive ?? {})) rewrite(o);
      for (const o of Object.values(node.overrides ?? {})) { rewrite(o.styles); for (const r of Object.values(o.responsive ?? {})) rewrite(r); }
    };
    for (const page of m.pages) walkSubtreeList(page.blocks, visit);
    for (const comp of m.components ?? []) if (comp.root) walkSubtreeList([comp.root], visit);
    return count;
  }

  /** Replaces references to a token by their resolved literal value (used before deleting a token). */
  function unlinkTokenRefs(m: Manifest, group: TokenGroup, name: string): number {
    let count = 0;
    const value = m.theme.tokens?.[group]?.[name] ?? m.pages.find((p) => p.tokens?.[group]?.[name] !== undefined)?.tokens?.[group]?.[name];
    if (value === undefined) return 0;
    const rewrite = (styles: Partial<BlockStyles> | undefined) => {
      if (!styles) return;
      for (const key of Object.keys(styles)) {
        const r = parseTokenRef(styles[key]);
        if (r && r.group === group && r.name === name) { (styles as Record<string, unknown>)[key] = value; count += 1; }
      }
    };
    const visit = (node: Block) => {
      rewrite(node.styles);
      for (const o of Object.values(node.responsive ?? {})) rewrite(o);
      for (const o of Object.values(node.overrides ?? {})) { rewrite(o.styles); for (const r of Object.values(o.responsive ?? {})) rewrite(r); }
    };
    for (const page of m.pages) walkSubtreeList(page.blocks, visit);
    for (const comp of m.components ?? []) if (comp.root) walkSubtreeList([comp.root], visit);
    return count;
  }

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
    editingComponentId: null,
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
      set({ projectId, projectName, manifest: normalizeManifest(clone(manifest)), dirty: false, selectedId: null, selectedIds: [], activePageId: manifest.pages[0]?.id ?? null, editingComponentId: null, past: [], future: [], lastSavedAt: null, saveError: null }),
    close: () => set({ projectId: null, projectName: "", manifest: null, dirty: false, selectedId: null, selectedIds: [], editingComponentId: null }),

    select: (id, opts) => {
      const { manifest } = get();
      if (id === null) { set({ selectedId: null, selectedIds: [] }); return; }
      if (!manifest || !resolveNodeRef(manifest, id)) return;
      if (opts?.additive) {
        const cur = get().selectedIds.includes(id) ? get().selectedIds.filter((x) => x !== id) : [...get().selectedIds, id];
        set({ selectedIds: cur, selectedId: cur[cur.length - 1] ?? null });
        return;
      }
      set({ selectedId: id, selectedIds: [id] });
    },
    selectAll: () => {
      const { manifest, activePageId, editingComponentId } = get();
      const ids: string[] = [];
      if (!manifest) return;
      if (editingComponentId) {
        const def = manifest.components?.find((c) => c.id === editingComponentId);
        if (def?.root) walkSubtreeList(childrenOf(def.root), (n) => { ids.push(n.id); });
      } else {
        const page = activePageId ? findPage(manifest, activePageId) : undefined;
        if (page) walkSubtreeList(page.blocks, (n) => { ids.push(n.id); });
      }
      set({ selectedIds: ids, selectedId: ids[ids.length - 1] ?? null });
    },
    setActivePage: (pageId) => set({ activePageId: pageId, selectedId: null, selectedIds: [], editingComponentId: null }),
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

    addBlock: (type, at, parentId) => {
      const { activePageId, manifest, editingComponentId, selectedId } = get();
      if (!manifest || !activePageId) return;
      const block = createBlock(type);
      const target: MoveTarget = parentId !== undefined ? { parentId, index: at ?? 0 } : defaultInsertTarget(manifest, selectedId);
      commit(
        `add ${type}`,
        (m) => {
          if (!editingComponentId && target.parentId === null && at === undefined) {
            // page-level rhythm: a nav/footer is never duplicated and a new section lands before the footer
            const list = activeList(m, null);
            if ((type === "nav" || type === "footer") && list.some((b) => b.type === type)) return;
            const footerIdx = list.findIndex((b) => b.type === "footer");
            if (footerIdx >= 0) { list.splice(footerIdx, 0, block); return; }
          }
          const id = insertNode(m, block, { ...target, pageId: activePageId });
          if (!id) activeList(m, editingComponentId).push(block);
        },
      );
      set({ selectedId: block.id, selectedIds: [block.id] });
    },

    removeBlock: (id) => get().removeBlockIds([id]),
    removeSelected: () => get().removeBlockIds(get().selectedIds),

    /** Shared by the single and multi-select paths; locked blocks and nodes inside instances are skipped. */
    removeBlockIds: (ids) => {
      const { manifest } = get();
      if (!manifest) return;
      const targets = new Set(unlocked(ids));
      if (!targets.size) return;
      // drop nodes whose ancestor is also removed (the subtree goes with it)
      const roots = [...targets].filter((id) => {
        const hit = findBlock(manifest, id);
        return hit && !hit.ancestors.some((a) => targets.has(a.id));
      });
      commit(
        roots.length === 1 ? `delete ${findBlock(manifest, roots[0]!)?.block.type}` : `delete ${roots.length} nodes`,
        (m) => {
          for (const id of roots) {
            const hit = findBlock(m, id);
            if (!hit) continue;
            hit.siblings.splice(hit.index, 1);
            if (hit.parent && hit.siblings.length === 0) delete hit.parent.children;
          }
        },
      );
      set({ selectedId: null, selectedIds: [] });
    },

    duplicateBlock: (id) => get().duplicateBlockIds([id]),
    duplicateSelected: () => get().duplicateBlockIds(get().selectedIds),

    duplicateBlockIds: (ids) => {
      const { manifest } = get();
      if (!manifest) return;
      const targets = unlocked(ids)
        .map((id) => ({ id, hit: findBlock(manifest, id) }))
        .filter((t): t is { id: string; hit: NonNullable<typeof t.hit> } => Boolean(t.hit));
      if (!targets.length) return;
      // one copy per top-most target (a selected child of a selected parent is copied with it)
      const top = targets.filter((t) => !t.hit.ancestors.some((a) => targets.some((x) => x.id === a.id)));
      const copies = top.map((t) => cloneSubtree(t.hit.block));
      commit(
        top.length === 1 ? `duplicate ${top[0]!.hit.block.type}` : `duplicate ${top.length} nodes`,
        (m) => {
          // insert each copy right after its source, list by list, bottom-up so indexes stay valid
          const byList = new Map<Block[], { index: number; copy: Block }[]>();
          top.forEach((t, i) => {
            const hit = findBlock(m, t.id);
            if (!hit) return;
            const arr = byList.get(hit.siblings) ?? [];
            arr.push({ index: hit.index, copy: copies[i]! });
            byList.set(hit.siblings, arr);
          });
          for (const [list, arr] of byList) arr.sort((a, b) => b.index - a.index).forEach(({ index, copy }) => list.splice(index + 1, 0, copy));
        },
      );
      set({ selectedIds: copies.map((c) => c.id), selectedId: copies[copies.length - 1]!.id });
    },

    copySelected: () => {
      const { manifest, selectedIds } = get();
      if (!manifest) return null;
      const blocks = selectedIds.map((id) => findBlock(manifest, id)?.block).filter((b): b is Block => Boolean(b));
      if (!blocks.length) return null;
      clipboard = blocks.map((b) => cloneSubtree(b));
      return clipboard;
    },

    paste: () => {
      const { manifest, selectedId, editingComponentId } = get();
      if (!manifest || !clipboard?.length) return;
      const target = defaultInsertTarget(manifest, selectedId);
      get().pasteInto(target.parentId, target.index);
    },
    pasteInto: (parentId, index) => {
      const { manifest, editingComponentId } = get();
      if (!manifest || !clipboard?.length) return;
      const copies = clipboard.map((b) => cloneSubtree(b));
      commit(
        copies.length === 1 ? `paste ${copies[0]!.type}` : `paste ${copies.length} nodes`,
        (m) => {
          const inserted = copies.map((c) => insertNode(m, c, { parentId, index: (index ?? 0) + copies.indexOf(c), pageId: get().activePageId ?? undefined }));
          if (inserted.some((x) => x === null)) activeList(m, editingComponentId).push(...copies);
        },
      );
      set({ selectedIds: copies.map((c) => c.id), selectedId: copies[copies.length - 1]!.id });
    },

    moveBlock: (fromId, toId, position) => {
      const { manifest } = get();
      if (!manifest) return;
      const to = resolveNodeRef(manifest, toId);
      if (!to || to.kind === "instance-node") return;
      if (position === "into") { get().moveNodeTo(fromId, { parentId: to.node.id, index: childrenOf(to.node).length }); return; }
      get().moveNodeTo(fromId, { parentId: to.parent?.id ?? null, index: to.index + (position === "after" ? 1 : 0) });
    },

    moveNodeTo: (id, target) => {
      const { manifest, activePageId } = get();
      if (!manifest) return false;
      // a target index measured on the destination list must account for the removed node when moving inside the same list
      const from = findBlock(manifest, id);
      if (!from || isStructurallyLocked(manifest, id)) return false;
      let adjusted = target.index;
      const dest = target.parentId === null ? findPage(manifest, target.pageId ?? activePageId ?? "")?.blocks : childrenOf(findBlock(manifest, target.parentId)?.block);
      if (dest && dest === from.siblings && from.index < target.index) adjusted = target.index - 1;
      let ok = false;
      commit(
        "move node",
        (m) => { ok = moveNode(m, id, { ...target, index: adjusted, pageId: target.pageId ?? activePageId ?? undefined }); },
      );
      if (!ok) { void get().undo(); return false; }
      return true;
    },

    reorderBlock: (id, toIndex) => {
      const { manifest } = get();
      const hit = manifest ? findBlock(manifest, id) : undefined;
      if (!hit || hit.block.locked || hit.ancestors.some((a) => a.locked)) return;
      const to = Math.max(0, Math.min(hit.siblings.length - 1, toIndex));
      if (hit.index === to) return;
      commit(
        "reorder",
        (m) => {
          const h = findBlock(m, id);
          if (!h) return;
          const [moved] = h.siblings.splice(h.index, 1);
          h.siblings.splice(to, 0, moved!);
        },
      );
    },

    nudgeBlock: (id, dir) => {
      const { manifest } = get();
      const hit = manifest ? findBlock(manifest, id) : undefined;
      if (!hit) return;
      const target = hit.index + dir;
      if (target < 0 || target >= hit.siblings.length) return;
      get().reorderBlock(id, target);
    },

    keyboardMove: (id, key) => {
      const { manifest } = get();
      if (!manifest) return;
      const hit = findBlock(manifest, id);
      if (!hit || isStructurallyLocked(manifest, id)) return;
      if (key === "ArrowUp" || key === "ArrowDown") { get().nudgeBlock(id, key === "ArrowUp" ? -1 : 1); return; }
      // "inward" follows the reading direction: ArrowLeft enters a container in LTR, ArrowRight in RTL
      const rtl = manifest?.theme.dir === "rtl";
      const inwardKey = rtl ? "ArrowRight" : "ArrowLeft";
      if (key === inwardKey) {
        const prev = hit.siblings[hit.index - 1];
        if (prev) get().moveNodeTo(id, { parentId: prev.id, index: childrenOf(prev).length });
        return;
      }
      if (hit.parent) {
        const p = findBlock(manifest, hit.parent.id);
        if (p) get().moveNodeTo(id, { parentId: p.parent?.id ?? null, index: p.index + 1 });
      }
    },

    updateProps: (id, patch) => {
      commit("edit props", (m) => {
        editNode(m, id, (node) => { node.props = { ...node.props, ...patch }; }, (ov) => { ov.props = { ...(ov.props ?? {}), ...patch }; });
      });
    },

    applyTextEdits: (edits) => {
      if (!edits.length) return 0;
      let applied = 0;
      commit(`apply ${edits.length} text edit(s) from code`, (m) => {
        for (const e of edits) {
          const before = JSON.stringify(resolveNodeRef(m, e.id));
          editNode(m, e.id, (node) => { node.props = { ...node.props, ...e.patch }; }, (ov) => { ov.props = { ...(ov.props ?? {}), ...e.patch }; });
          if (JSON.stringify(resolveNodeRef(m, e.id)) !== before || Object.keys(e.patch).length) applied += Object.keys(e.patch).length;
        }
      });
      return applied;
    },

    updateStyles: (id, patch, bp) => {
      commit(
        bp ? `edit ${bp} styles` : "edit styles",
        (m) => {
          const apply = (styles: Partial<BlockStyles>) => {
            const next: Partial<BlockStyles> = { ...styles };
            for (const [k, v] of Object.entries(patch)) { if (v === undefined || v === "") delete next[k]; else (next as Record<string, unknown>)[k] = v; }
            return next;
          };
          editNode(
            m, id,
            (node) => {
              if (!bp) { node.styles = apply(node.styles) as BlockStyles; return; }
              // breakpoint edits only touch that breakpoint's override object — the
              // desktop (base) styles are never written from a narrower breakpoint
              const next = apply(node.responsive?.[bp] ?? {});
              node.responsive = { ...node.responsive, [bp]: next };
              if (!Object.keys(next).length) delete node.responsive[bp];
              if (node.responsive && !Object.keys(node.responsive).length) delete node.responsive;
            },
            (ov) => {
              if (!bp) { ov.styles = apply(ov.styles ?? {}) as BlockStyles; return; }
              const next = apply(ov.responsive?.[bp] ?? {});
              ov.responsive = { ...ov.responsive, [bp]: next };
              if (!Object.keys(next).length) delete ov.responsive[bp];
              if (ov.responsive && !Object.keys(ov.responsive).length) delete ov.responsive;
            },
          );
        },
      );
    },

    clearStyleOverride: (id, bp, key) => {
      commit(`inherit ${key} on ${bp}`, (m) => {
        editNode(m, id, (node) => {
          const o = node.responsive?.[bp];
          if (!o) return;
          delete (o as Record<string, unknown>)[key];
          if (!Object.keys(o).length) { delete node.responsive![bp]; if (!Object.keys(node.responsive!).length) delete node.responsive; }
        }, (ov) => {
          const o = ov.responsive?.[bp];
          if (!o) return;
          delete (o as Record<string, unknown>)[key];
          if (!Object.keys(o).length) { delete ov.responsive![bp]; if (!Object.keys(ov.responsive!).length) delete ov.responsive; }
        });
      });
    },

    clearBreakpoint: (id, bp) => {
      commit(`clear ${bp} overrides`, (m) => {
        editNode(m, id, (node) => {
          if (!node.responsive) return;
          delete node.responsive[bp];
          if (!Object.keys(node.responsive).length) delete node.responsive;
          node.hiddenOn = node.hiddenOn?.filter((x) => x !== bp);
          if (node.hiddenOn && !node.hiddenOn.length) delete node.hiddenOn;
        }, (ov) => { if (ov.responsive) delete ov.responsive[bp]; });
      });
    },

    setHiddenOn: (id, bp, hidden) => {
      commit(`${hidden ? "hide" : "show"} on ${bp}`, (m) => {
        editNode(m, id, (node) => {
          const setBp = new Set(node.hiddenOn ?? []);
          if (hidden) setBp.add(bp); else setBp.delete(bp);
          node.hiddenOn = setBp.size ? [...setBp] : undefined;
        });
      });
    },

    setBlockMeta: (id, patch) => {
      commit(
        patch.name !== undefined ? "rename layer" : patch.hidden !== undefined ? (patch.hidden ? "hide block" : "show block") : (patch.locked ? "lock block" : "unlock block"),
        (m) => {
          editNode(m, id, (node) => {
            if (patch.name !== undefined) { if (patch.name.trim()) node.name = patch.name.trim().slice(0, 60); else delete node.name; }
            if (patch.hidden !== undefined) node.hidden = patch.hidden ? true : undefined;
            if (patch.locked !== undefined) node.locked = patch.locked ? true : undefined;
          }, (ov) => { if (patch.hidden !== undefined) ov.props = { ...(ov.props ?? {}), _hidden: patch.hidden }; });
        },
      );
    },

    toggleHidden: (ids) => {
      const targets = ids ?? get().selectedIds;
      const { manifest } = get();
      if (!manifest) return;
      const anyVisible = targets.some((id) => !effectiveNode(manifest, id)?.hidden);
      targets.forEach((id) => get().setBlockMeta(id, { hidden: anyVisible }));
    },

    toggleLocked: (ids) => {
      const targets = ids ?? get().selectedIds;
      const { manifest } = get();
      if (!manifest) return;
      const anyUnlocked = targets.some((id) => !effectiveNode(manifest, id)?.locked);
      targets.forEach((id) => get().setBlockMeta(id, { locked: anyUnlocked }));
    },

    setBlockAnimation: (id, preset, params) => {
      commit(
        "assign motion",
        (m) => {
          editNode(m, id, (node) => {
            node.animation = preset;
            if (preset && params) {
              node.props = { ...node.props, _anim: { ...params } };
            } else {
              delete (node.props as { _anim?: unknown })._anim;
            }
          });
        },
      );
    },

    /** Full-manifest replacement (AI Copilot apply) — undoable like every other command. */
    replaceManifest: (next, label) => {
      const { manifest, past } = get();
      if (!manifest) return;
      const snapshot = clone(manifest);
      const cloned = normalizeManifest(clone(next));
      set({
        manifest: cloned,
        dirty: true,
        selectedId: null,
        selectedIds: [],
        activePageId: cloned.pages[0]?.id ?? null,
        editingComponentId: null,
        past: [...past.slice(-49), { label, do: () => set({ manifest: cloned, dirty: true }), undo: () => set({ manifest: snapshot, dirty: true }) }],
        future: [],
      });
    },

    addPage: (name) => {
      const { manifest } = get();
      if (!manifest) return;
      const page: Page = { id: uid("pg"), name, path: `/${name.toLowerCase().replace(/\s+/g, "-")}`, blocks: [createBlock("nav"), createBlock("footer")] };
      commit(
        `add page ${name}`,
        (m) => { m.pages.push(page); },
      );
      set({ activePageId: page.id, selectedId: null, selectedIds: [], editingComponentId: null });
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
      set({ activePageId: get().manifest!.pages[0]!.id, selectedId: null, selectedIds: [], editingComponentId: null });
    },

    /* ── v5 · components ─────────────────────────────────────────────────── */

    createComponentFromSelection: (name) => {
      const { manifest, selectedIds } = get();
      if (!manifest || !selectedIds.length) return null;
      const editable = unlocked(selectedIds).map((id) => findBlock(manifest, id)).filter((h): h is BlockLocation => Boolean(h));
      // top-most selected nodes only (a selected child moves with its selected parent)
      const top = editable.filter((h) => !h.ancestors.some((a) => editable.some((x) => x.block.id === a.id)));
      if (!top.length) return null;
      const first = top[0]!;
      const defId = uid("cmp");
      const instance: Block = { id: uid("bl"), type: "component", ref: defId, props: {}, styles: {} };
      const def: ComponentDef = { id: defId, name: name.trim().slice(0, 60) || "Component", root: { id: uid("bl"), type: "container", props: {}, styles: { direction: "column", gap: 16 } } };
      const single = top.length === 1 ? top[0]!.block : null;
      const root: Block = single && single.type === "container" ? single : def.root;
      let created: string | null = null;
      commit(
        `create component ${def.name}`,
        (m) => {
          const nodes = top.map((h) => findBlock(m, h.block.id)?.block).filter((b): b is Block => Boolean(b));
          if (!nodes.length) return;
          const anchor = first.parent ? findBlock(m, first.parent.id) : null;
          const list = anchor ? childrenOf(anchor.block) : findPage(m, first.page.id)?.blocks ?? m.pages[0]!.blocks;
          if (anchor && !anchor.block.children) anchor.block.children = list;
          for (const n of nodes) { const hit = findBlock(m, n.id); if (hit) hit.siblings.splice(hit.index, 1); }
          // a lone container becomes the component root itself (its id, styles and children are kept)
          if (root !== def.root) { def.root = root; }
          else { def.root.children = nodes; }
          if (!m.components) m.components = [];
          m.components.push(def);
          list.splice(Math.min(first.index, list.length), 0, instance);
          created = def.id;
        },
      );
      if (!created) { void get().undo(); return null; }
      set({ selectedId: instance.id, selectedIds: [instance.id] });
      return created;
    },

    insertComponentInstance: (componentId, parentId) => {
      const { manifest, selectedId, activePageId } = get();
      const def = manifest?.components?.find((c) => c.id === componentId);
      if (!manifest || !def) return null;
      const target: MoveTarget = parentId !== undefined
        ? { parentId, index: parentId ? childrenOf(findBlock(manifest, parentId)?.block).length : findPage(manifest, activePageId ?? "")?.blocks.length ?? 0 }
        : defaultInsertTarget(manifest, selectedId);
      const instance: Block = { id: uid("bl"), type: "component", ref: componentId, props: {}, styles: {} };
      let inserted: string | null = null;
      commit(`insert ${def.name}`, (m) => {
        inserted = insertNode(m, instance, { ...target, pageId: activePageId ?? undefined });
      });
      if (!inserted) { void get().undo(); return null; }
      set({ selectedId: instance.id, selectedIds: [instance.id] });
      return inserted;
    },

    detachInstance: (id) => {
      const { manifest } = get();
      if (!manifest || findBlock(manifest, id)?.block.type !== "component") return false;
      let ok = false;
      commit("detach instance", (m) => { ok = !!detachInstance(m, id); });
      if (!ok) { void get().undo(); return false; }
      const hit = findBlock(get().manifest!, id);
      set({ selectedId: hit?.block.id ?? null, selectedIds: hit ? [hit.block.id] : [] });
      return true;
    },

    deleteComponent: (componentId) => {
      const { manifest } = get();
      if (!manifest || !manifest.components?.some((c) => c.id === componentId)) return false;
      // never lose content: every instance is detached (materialized) first
      commit(`delete component ${componentId}`, (m) => {
        for (const page of m.pages) walkSubtreeList(page.blocks, (n, parent, list, index) => {
          if (n.type === "component" && n.ref === componentId) detachInstance(m, n.id);
        });
        m.components = m.components?.filter((c) => c.id !== componentId);
      });
      if (get().editingComponentId === componentId) set({ editingComponentId: null, selectedId: null, selectedIds: [] });
      return true;
    },

    renameComponent: (componentId, name) => {
      commit("rename component", (m) => { const c = m.components?.find((x) => x.id === componentId); if (c && name.trim()) c.name = name.trim().slice(0, 60); });
    },

    setComponentProp: (componentId, key, patch) => {
      commit("edit component property", (m) => {
        const c = m.components?.find((x) => x.id === componentId);
        if (!c) return;
        c.props = c.props ?? [];
        const existing = c.props.find((p) => p.key === key);
        if (existing) Object.assign(existing, patch);
        else c.props.push({ key: patch.key ?? key, label: patch.label ?? key, defaultValue: patch.defaultValue });
      });
    },

    removeComponentProp: (componentId, key) => {
      commit("remove component property", (m) => {
        const c = m.components?.find((x) => x.id === componentId);
        if (!c?.props) return;
        c.props = c.props.filter((p) => p.key !== key);
        if (!c.props.length) delete c.props;
      });
    },

    addComponentVariant: (componentId, name) => {
      commit("add component variant", (m) => {
        const c = m.components?.find((x) => x.id === componentId);
        if (!c || !name.trim()) return;
        c.variants = c.variants ?? [];
        if (!c.variants.some((v) => v.name === name.trim())) c.variants.push({ name: name.trim() });
        if (!c.variantProperty) c.variantProperty = c.props?.[0]?.key ?? "variant";
      });
    },

    removeComponentVariant: (componentId, name) => {
      commit("remove component variant", (m) => {
        const c = m.components?.find((x) => x.id === componentId);
        if (!c?.variants) return;
        c.variants = c.variants.filter((v) => v.name !== name);
        if (!c.variants.length) delete c.variants;
        // instances that picked the removed variant fall back to the base look
        for (const page of m.pages) walkSubtreeList(page.blocks, (n) => { if (n.type === "component" && n.ref === componentId && n.variant === name) delete n.variant; });
      });
    },

    setComponentVariantProperty: (componentId, propKey) => {
      commit("set variant property", (m) => {
        const c = m.components?.find((x) => x.id === componentId);
        if (!c) return;
        if (propKey) c.variantProperty = propKey; else delete c.variantProperty;
      });
    },

    loadComponentVariantStyles: (componentId, name) => {
      commit(`load variant ${name}`, (m) => {
        const c = m.components?.find((x) => x.id === componentId);
        const v = c?.variants?.find((x) => x.name === name);
        if (c && v) c.root.styles = { ...(v.styles ?? {}) };
      });
    },

    saveComponentVariantStyles: (componentId, name) => {
      commit(`save variant ${name}`, (m) => {
        const c = m.components?.find((x) => x.id === componentId);
        if (!c?.variants?.some((v) => v.name === name)) return;
        c.variants.find((v) => v.name === name)!.styles = { ...c.root.styles };
      });
    },

    setEditingComponent: (componentId) => set({ editingComponentId: componentId, selectedId: null, selectedIds: [] }),

    setInstanceProp: (id, key, value) => {
      const { manifest } = get();
      if (manifest?.components && findBlock(manifest, id)?.block.type === "component") get().updateProps(id, { [key]: value });
    },

    setInstanceVariant: (id, variant) => {
      commit("set variant", (m) => {
        const b = findBlock(m, id)?.block;
        if (!b || b.type !== "component") return;
        if (variant) b.variant = variant; else delete b.variant;
      });
    },

    /* ── v5 · design tokens ──────────────────────────────────────────────── */

    setToken: (group, name, value, pageLevel) => {
      commit(`${pageLevel ? "page " : ""}token ${group}.${name}`, (m) => {
        const holder = pageLevel ? findPage(m, get().activePageId ?? "") : m.theme;
        if (!holder) return;
        if (pageLevel && !(holder as Page).tokens) (holder as Page).tokens = {};
        const tokens = pageLevel ? (holder as Page).tokens! : ensureTokens(m);
        tokens[group] = { ...(tokens[group] ?? {}), [name]: value };
      });
    },

    renameToken: (group, oldName, newName) => {
      const clean = newName.trim().replace(/[^\w-]/g, "_");
      const { manifest } = get();
      if (!manifest || !clean || clean === oldName || manifest.theme.tokens?.[group]?.[clean] !== undefined) return false;
      let renamed = false;
      commit(`rename token ${group}.${oldName}`, (m) => {
        const tokens = ensureTokens(m);
        if (!tokens[group] || !(oldName in tokens[group]!)) return;
        const entries = tokens[group]!;
        const out: Record<string, string | number> = {};
        for (const [k, v] of Object.entries(entries)) out[k === oldName ? clean : k] = v;
        tokens[group] = out;
        renameTokenRefs(m, group, oldName, clean);
        renamed = true;
      });
      if (!renamed) { void get().undo(); return false; }
      return true;
    },

    deleteToken: (group, name, pageLevel) => {
      let unlinked = 0;
      commit(`${pageLevel ? "page " : ""}delete token ${group}.${name}`, (m) => {
        unlinked = unlinkTokenRefs(m, group, name);
        if (pageLevel) { const p = findPage(m, get().activePageId ?? ""); if (p?.tokens?.[group]) { delete p.tokens[group]![name]; if (!Object.keys(p.tokens[group]!).length) delete p.tokens[group]; } }
        else { const tokens = ensureTokens(m); if (tokens[group]) { delete tokens[group]![name]; if (!Object.keys(tokens[group]!).length) delete tokens[group]; } }
      });
      return unlinked;
    },

    tokenUsage: (group, name) => {
      const { manifest } = get();
      if (!manifest) return 0;
      const ref = `$${group}.${name}`;
      let count = 0;
      const scan = (styles: Partial<BlockStyles> | undefined) => { for (const v of Object.values(styles ?? {})) if (v === ref) count += 1; };
      const visit = (node: Block) => {
        scan(node.styles);
        for (const o of Object.values(node.responsive ?? {})) scan(o);
        for (const o of Object.values(node.overrides ?? {})) { scan(o.styles); for (const r of Object.values(o.responsive ?? {})) scan(r); }
      };
      for (const page of manifest.pages) walkSubtreeList(page.blocks, visit);
      for (const comp of manifest.components ?? []) if (comp.root) walkSubtreeList([comp.root], visit);
      return count;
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

/** The node an inspector should show: plain nodes as they are, instance nodes with the instance's overrides applied. */
export function effectiveNode(manifest: Manifest | null, id: string | null): Block | undefined {
  if (!manifest || !id) return undefined;
  const ref = resolveNodeRef(manifest, id);
  if (!ref) return undefined;
  if (ref.kind === "node") return ref.node;
  const inst = ref.instance;
  const ov = inst.overrides?.[ref.defNode.id];
  const def = ref.def;
  const variantStyles = ref.defNode.id === def.root.id && inst.variant ? def.variants?.find((v) => v.name === inst.variant)?.styles : undefined;
  return {
    ...ref.defNode,
    props: { ...ref.defNode.props, ...(ov?.props ?? {}) },
    name: ref.defNode.id === def.root.id ? (inst.name ?? def.name) : ref.defNode.name,
    locked: ref.defNode.id === def.root.id ? inst.locked : ref.defNode.locked,
    styles: { ...ref.defNode.styles, ...(variantStyles ?? {}), ...(ov?.styles ?? {}) },
    responsive: ov?.responsive ? { ...ref.defNode.responsive, ...ov.responsive } : ref.defNode.responsive,
    hidden: ref.defNode.hidden || inst.hidden,
    // instance nodes are never structurally editable from an instance
    // instance nodes are never structurally editable from an instance
    ref,
  } as unknown as Block;
}

/** Every node of the active document (page or edited component) in document order. */
export function activeNodes(manifest: Manifest, activePageId: string | null, editingComponentId: string | null): Block[] {
  const list = editingComponentId ? childrenOf(manifest.components?.find((c) => c.id === editingComponentId)?.root) : findPage(manifest, activePageId ?? "")?.blocks ?? [];
  const out: Block[] = [];
  walkSubtreeList(list, (n) => { out.push(n); });
  return out;
}

export function selectedBlock(manifest: Manifest | null, selectedId: string | null): Block | undefined {
  return effectiveNode(manifest, selectedId);
}

/** Effective styles for a block at a breakpoint: wider breakpoints overlaid by explicit overrides. */
const BP_ORDER = ["laptop", "tablet", "mobile"] as const;
export function stylesAt(block: Block, bp?: Breakpoint): BlockStyles {
  // the same cascade the renderer applies: desktop ← laptop ← tablet ← mobile
  const chain = bp ? BP_ORDER.slice(0, BP_ORDER.indexOf(bp) + 1) : [];
  return { ...block.styles, ...Object.assign({}, ...chain.map((b) => block.responsive?.[b] ?? {})) };
}

/** True when a breakpoint has an override of its own (to show "inherited" state). */
export function hasOverride(block: Block, bp: Breakpoint, key: keyof BlockStyles): boolean {
  return (block.responsive?.[bp]?.[key] ?? undefined) !== undefined;
}

/** The widest source a value comes from at a breakpoint: the breakpoint itself when overridden there, otherwise the nearest wider breakpoint that sets it, otherwise "desktop". */
export function inheritedFrom(block: Block, bp: Breakpoint, key: keyof BlockStyles): "desktop" | Breakpoint {
  for (let i = BP_ORDER.indexOf(bp); i >= 0; i -= 1) if ((block.responsive?.[BP_ORDER[i]!]?.[key] ?? undefined) !== undefined) return BP_ORDER[i]!;
  return "desktop";
}

function ensureTokens(m: Manifest): DesignTokens {
  if (!m.theme) m.theme = { direction: "futuristic", palette: { bg: "#000", surface: "#111", text: "#fff", muted: "#888", accent: "#8657FF", accent2: "#4B9DFF", mode: "dark" }, fonts: { display: "Inter", body: "Inter" }, radius: 16, mode: "dark" } as Manifest["theme"];
  if (!m.theme.tokens || typeof m.theme.tokens !== "object") m.theme.tokens = {};
  return m.theme.tokens;
}

function m_hasComponent(m: Manifest, def: ComponentDef): boolean { return !!m.components?.some((c) => c.id === def.id); }
