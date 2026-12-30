import { create } from "zustand";
import type { Block, BlockType, BlockStyles, Manifest, Page } from "@/lib/manifest";
import { createBlock, findBlock, findPage } from "@/lib/manifest";
import { uid } from "@/lib/utils";
import { readStudioPrefs, writeStudioPrefs } from "@/features/studio/studioPrefs";

/* Command stack — every mutation pushes an inverse command (real undo/redo). */
type Command =
  | { do: () => void; undo: () => void; label: string };

export type CanvasMessage =
  | { type: "select"; id: string | null }
  | { type: "ready" }
  | { type: "text-edit"; id: string; field: string; value: string }
  | { type: "reorder"; fromId: string; toId: string; position: "before" | "after" };

export type DeviceKind = "desktop" | "tablet" | "mobile";

interface EditorState {
  projectId: string | null;
  projectName: string;
  manifest: Manifest | null;
  dirty: boolean;
  saving: boolean;
  selectedId: string | null;
  activePageId: string | null;
  device: DeviceKind;
  zoom: number;
  past: Command[];
  future: Command[];
  lastSavedAt: string | null;

  open: (projectId: string, projectName: string, manifest: Manifest) => void;
  close: () => void;

  select: (id: string | null) => void;
  setActivePage: (pageId: string) => void;
  setDevice: (d: DeviceKind) => void;
  setZoom: (z: number) => void;

  addBlock: (type: BlockType, at?: number) => void;
  removeBlock: (id: string) => void;
  duplicateBlock: (id: string) => void;
  moveBlock: (fromId: string, toId: string, position: "before" | "after") => void;
  nudgeBlock: (id: string, dir: -1 | 1) => void;
  updateProps: (id: string, patch: Record<string, unknown>) => void;
  updateStyles: (id: string, patch: Record<string, unknown>) => void;
  setBlockAnimation: (id: string, preset: string | undefined, params?: Record<string, number | string>) => void;
  replaceManifest: (next: Manifest, label: string) => void;
  addPage: (name: string) => void;
  renamePage: (pageId: string, name: string) => void;
  removePage: (pageId: string) => void;

  undo: () => void;
  redo: () => void;
  markSaved: (at: string) => void;
}

function clone(m: Manifest): Manifest {
  return JSON.parse(JSON.stringify(m));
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

  // the workspace remembers the last device + zoom across sessions
  const studioPrefs = readStudioPrefs();

  return {
    projectId: null,
    projectName: "",
    manifest: null,
    dirty: false,
    saving: false,
    selectedId: null,
    activePageId: null,
    device: studioPrefs.device,
    zoom: studioPrefs.zoom,
    past: [],
    future: [],
    lastSavedAt: null,

    open: (projectId, projectName, manifest) =>
      set({ projectId, projectName, manifest, dirty: false, selectedId: null, activePageId: manifest.pages[0]?.id ?? null, past: [], future: [], lastSavedAt: null }),
    close: () => set({ projectId: null, projectName: "", manifest: null, dirty: false }),

    select: (id) => set({ selectedId: id }),
    setActivePage: (pageId) => set({ activePageId: pageId, selectedId: null }),
    setDevice: (device) => { writeStudioPrefs({ device }); set({ device }); },
    setZoom: (zoom) => { writeStudioPrefs({ zoom }); set({ zoom }); },

    addBlock: (type, at) => {
      const { activePageId, manifest } = get();
      if (!manifest || !activePageId) return;
      const block = createBlock(type);
      commit(
        `add ${type}`,
        (m) => {
          const page = findPage(m, activePageId)!;
          // never insert a second nav/footer in the middle
          if ((type === "nav" || type === "footer") && page.blocks.some((b) => b.type === type)) return;
          const footerIdx = page.blocks.findIndex((b) => b.type === "footer");
          const insertAt = at ?? (footerIdx >= 0 ? footerIdx : page.blocks.length);
          page.blocks.splice(insertAt, 0, block);
        },
      );
      set({ selectedId: block.id });
    },

    removeBlock: (id) => {
      const { manifest } = get();
      if (!manifest) return;
      const found = findBlock(manifest, id);
      if (!found) return;
      const { index, page } = found;
      const removed = found.block;
      commit(
        `delete ${removed.type}`,
        (m) => { findPage(m, page.id)!.blocks = findPage(m, page.id)!.blocks.filter((b) => b.id !== id); },
      );
      set({ selectedId: null });
    },

    duplicateBlock: (id) => {
      const { manifest, activePageId } = get();
      if (!manifest || !activePageId) return;
      const found = findBlock(manifest, id);
      if (!found) return;
      const copy: Block = JSON.parse(JSON.stringify(found.block));
      copy.id = uid("bl");
      commit(
        `duplicate ${found.block.type}`,
        (m) => {
          const page = findPage(m, activePageId)!;
          page.blocks.splice(found.index + 1, 0, copy);
        },
      );
      set({ selectedId: copy.id });
    },

    moveBlock: (fromId, toId, position) => {
      const { manifest, activePageId } = get();
      if (!manifest || !activePageId) return;
      const snapshot = clone(manifest);
      commit(
        "reorder",
        (m) => {
          const page = findPage(m, activePageId)!;
          const fromIdx = page.blocks.findIndex((b) => b.id === fromId);
          if (fromIdx < 0) return;
          const [moved] = page.blocks.splice(fromIdx, 1);
          let toIdx = page.blocks.findIndex((b) => b.id === toId);
          if (toIdx < 0) toIdx = page.blocks.length - 1;
          page.blocks.splice(position === "before" ? toIdx : toIdx + 1, 0, moved!);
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
      const snapshot = clone(manifest);
      commit(
        "move block",
        (m) => {
          const p = findPage(m, activePageId)!;
          const [moved] = p.blocks.splice(idx, 1);
          p.blocks.splice(target, 0, moved!);
        },
      );
    },

    updateProps: (id, patch) => {
      const { manifest } = get();
      if (!manifest) return;
      const found = findBlock(manifest, id);
      if (!found) return;
      const before = JSON.parse(JSON.stringify(found.block.props));
      commit(
        "edit props",
        (m) => { const b = findBlock(m, id)!.block; b.props = { ...b.props, ...patch }; },
      );
    },

    updateStyles: (id, patch) => {
      const { manifest } = get();
      if (!manifest) return;
      const found = findBlock(manifest, id);
      if (!found) return;
      const before = JSON.parse(JSON.stringify(found.block.styles));
      commit(
        "edit styles",
        (m) => { const b = findBlock(m, id)!.block; b.styles = { ...b.styles, ...patch } as BlockStyles; },
      );
    },

    setBlockAnimation: (id, preset, params) => {
      const { manifest } = get();
      if (!manifest) return;
      const found = findBlock(manifest, id);
      if (!found) return;
      const before = found.block.animation;
      const beforeProps = JSON.parse(JSON.stringify(found.block.props));
      commit(
        "assign motion",
        (m) => {
          const b = findBlock(m, id)!.block;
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
        activePageId: cloned.pages[0]?.id ?? null,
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
      set({ activePageId: page.id, selectedId: null });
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
      set({ activePageId: get().manifest!.pages[0]!.id, selectedId: null });
    },

    undo: () => {
      const { past, future } = get();
      const cmd = past[past.length - 1];
      if (!cmd) return;
      cmd.undo();
      set({ past: past.slice(0, -1), future: [...future, cmd], dirty: true });
    },
    redo: () => {
      const { past, future } = get();
      const cmd = future[future.length - 1];
      if (!cmd) return;
      cmd.do();
      set({ future: future.slice(0, -1), past: [...past, cmd], dirty: true });
    },
    markSaved: (at) => set({ dirty: false, saving: false, lastSavedAt: at }),
  };
});

export function selectedBlock(manifest: Manifest | null, selectedId: string | null): Block | undefined {
  if (!manifest || !selectedId) return undefined;
  return findBlock(manifest, selectedId)?.block;
}
