/**
 * TEKA Studio — document tree operations (v5).
 *
 * Pure functions over the page tree (`Page.blocks` roots + `Block.children`).
 * The editor store calls these inside its undoable `commit()`; nothing here
 * touches React state. Every mutation refuses operations that would break the
 * tree (moving a node into its own subtree, editing nodes that belong to a
 * component instance, …) and reports that with a boolean instead of throwing.
 */

import { uid } from "./id";
import { PRIMITIVE_TYPES, type Block, type Breakpoint, type BlockStyles, type BlockProps, type ComponentDef, type Manifest, type Page } from "./manifest";
import { findBlock } from "./manifest";
import { instanceNodeId, parseInstanceId } from "./manifestToHtml";

/* ─────────────────────────── traversal ─────────────────────────── */

export function childrenOf(node: Block | null | undefined): Block[] {
  return Array.isArray(node?.children) ? node.children! : [];
}

/** Pre-order walk of a subtree (the node itself first). */
export function walkSubtree(root: Block, visit: (node: Block, parent: Block | null, depth: number) => void): void {
  const rec = (node: Block, parent: Block | null, depth: number) => {
    visit(node, parent, depth);
    for (const child of childrenOf(node)) rec(child, node, depth + 1);
  };
  rec(root, null, 0);
}

export function subtreeIds(root: Block): string[] {
  const ids: string[] = [];
  walkSubtree(root, (n) => { ids.push(n.id); });
  return ids;
}

export function subtreeSize(root: Block): number { return subtreeIds(root).length; }

export function depthOf(root: Block): number {
  let max = 1;
  walkSubtree(root, (_n, _p, d) => { if (d + 1 > max) max = d + 1; });
  return max;
}

/* ─────────────────────────── node references ─────────────────────────── */

export type NodeRef =
  | { kind: "node"; page: Page; node: Block; parent: Block | null; siblings: Block[]; index: number; ancestors: Block[] }
  /** A definition node rendered inside an instance; edits become instance overrides. */
  | { kind: "instance-node"; page: Page; instance: Block; def: ComponentDef; defNode: Block; defParent: Block | null; defAncestors: Block[] };

/** Resolves a canvas id — plain or `instance::definitionNode` — to what it addresses. */
export function resolveNodeRef(manifest: Manifest, id: string): NodeRef | undefined {
  const inst = parseInstanceId(id);
  if (!inst) {
    const hit = findBlock(manifest, id);
    return hit ? { kind: "node", page: hit.page, node: hit.block, parent: hit.parent, siblings: hit.siblings, index: hit.index, ancestors: hit.ancestors } : undefined;
  }
  const outer = findBlock(manifest, inst.instanceId);
  if (!outer || outer.block.type !== "component") return undefined;
  const def = manifest.components?.find((c) => c.id === outer.block.ref);
  if (!def) return undefined;
  if (def.root.id === inst.defNodeId) return { kind: "instance-node", page: outer.page, instance: outer.block, def, defNode: def.root, defParent: null, defAncestors: [] };
  let found: { node: Block; parent: Block; ancestors: Block[] } | undefined;
  walkSubtree(def.root, (n, parent, _d) => {
    if (found || n.id !== inst.defNodeId || !parent) return;
    const ancestors: Block[] = [];
    let p: Block | null = parent;
    while (p) { ancestors.unshift(p); p = findParent(def.root, p.id); }
    found = { node: n, parent, ancestors };
  });
  return found ? { kind: "instance-node", page: outer.page, instance: outer.block, def, defNode: found.node, defParent: found.parent, defAncestors: found.ancestors } : undefined;
}

function findParent(root: Block, id: string): Block | null {
  let result: Block | null = null;
  walkSubtree(root, (n) => { if (!result && childrenOf(n).some((c) => c.id === id)) result = n; });
  return result;
}

/** True for nodes that cannot be structurally edited (locked, inside a locked subtree, or part of an instance). */
export function isStructurallyLocked(manifest: Manifest, id: string): boolean {
  const ref = resolveNodeRef(manifest, id);
  if (!ref) return true;
  if (ref.kind === "instance-node") return true;
  return [ref.node, ...ref.ancestors].some((n) => n.locked);
}

/* ─────────────────────────── cloning ─────────────────────────── */

export function cloneSubtree(node: Block, opts: { newIds?: boolean; keep?: boolean } = {}): Block {
  const copy = JSON.parse(JSON.stringify(node)) as Block;
  if (opts.newIds === false) return copy;
  remapIds(copy);
  return copy;
}

/** Fresh ids for every node of the subtree (copy/paste, duplicate, detach). */
export function remapIds(root: Block): Block {
  walkSubtree(root, (n) => { n.id = uid("bl"); });
  return root;
}

/* ─────────────────────────── structural operations ─────────────────────────── */

export interface MoveTarget {
  parentId: string | null; // null = page roots
  pageId?: string;
  /** Insert index inside the target's child list (clamped). */
  index: number;
}

/**
 * Moves a node (with its subtree) to a new parent/index. Refuses:
 * moving a locked node or a node under a locked ancestor, dropping into the
 * node's own subtree, and cross-page moves into a locked target.
 */
export function moveNode(manifest: Manifest, id: string, target: MoveTarget): boolean {
  const from = findBlock(manifest, id);
  if (!from || !canEdit(from)) return false;
  const targetPage = target.pageId ? manifest.pages.find((p) => p.id === target.pageId) : from.page;
  if (!targetPage) return false;
  let targetList: Block[];
  if (target.parentId === null) {
    targetList = targetPage.blocks;
  } else {
    const parent = findBlock(manifest, target.parentId);
    if (!parent || !canEdit(parent)) return false;
    // a node can never become a descendant of itself
    if (parent.block.id === id || subtreeIds(from.block).includes(parent.block.id)) return false;
    if (!Array.isArray(parent.block.children)) parent.block.children = [];
    targetList = parent.block.children;
  }
  // the from-index is only valid for the list we read before any splice
  const [moved] = from.siblings.splice(from.index, 1);
  if (!moved) return false;
  if (from.parent && from.siblings.length === 0) delete from.parent.children; // keep manifests compact
  targetList.splice(Math.max(0, Math.min(targetList.length, target.index)), 0, moved);
  return true;
}

/** Removes a node (with its subtree). Locked nodes are never removed. Returns the removed subtree. */
export function removeNode(manifest: Manifest, id: string): Block | null {
  const hit = findBlock(manifest, id);
  if (!hit || !canEdit(hit)) return null;
  const [removed] = hit.siblings.splice(hit.index, 1);
  return removed ?? null;
}

export function canEdit(loc: { block: Block; ancestors: Block[] }): boolean {
  return !loc.block.locked && loc.ancestors.every((a) => !a.locked);
}

/** Inserts a node at a target (see MoveTarget). The node is cloned only if `clone` is set. */
export function insertNode(manifest: Manifest, node: Block, target: MoveTarget, clone = false): string | null {
  const page = target.pageId ? manifest.pages.find((p) => p.id === target.pageId) : manifest.pages[0];
  if (!page) return null;
  let list: Block[];
  if (target.parentId === null) list = page.blocks;
  else {
    const parent = findBlock(manifest, target.parentId);
    if (!parent || !canEdit(parent)) return null;
    if (!Array.isArray(parent.block.children)) parent.block.children = [];
    list = parent.block.children;
  }
  const inserted = clone ? cloneSubtree(node) : node;
  list.splice(Math.max(0, Math.min(list.length, target.index)), 0, inserted);
  return inserted.id;
}

/* ─────────────────────────── instance helpers ─────────────────────────── */

export function instanceCount(manifest: Manifest, componentId: string): number {
  let n = 0;
  for (const page of manifest.pages) walkSubtreeList(page.blocks, (node) => { if (node.type === "component" && node.ref === componentId) n += 1; });
  return n;
}

export function walkSubtreeList(list: Block[], visit: (node: Block, parent: Block | null, list: Block[], index: number) => void): void {
  for (let i = 0; i < list.length; i += 1) {
    const node = list[i]!;
    visit(node, null, list, i);
    const kids = childrenOf(node);
    for (let j = 0; j < kids.length; j += 1) visitChild(kids[j]!, node, kids, j, visit);
  }
}
function visitChild(node: Block, parent: Block, list: Block[], index: number, visit: (node: Block, parent: Block | null, list: Block[], index: number) => void) {
  visit(node, parent, list, index);
  const kids = childrenOf(node);
  for (let j = 0; j < kids.length; j += 1) visitChild(kids[j]!, node, kids, j, visit);
}

/** Materializes an instance: a detached copy of the definition tree with the instance's overrides applied. */
export function detachInstance(manifest: Manifest, instanceId: string): Block | null {
  const hit = findBlock(manifest, instanceId);
  if (!hit || hit.block.type !== "component") return null;
  const inst = hit.block;
  const def = manifest.components?.find((c) => c.id === inst.ref);
  // overrides are keyed by definition node ids → apply them before the ids are renewed
  const base = def ? cloneSubtree(def.root, { newIds: false }) : createStandalone("container");
  const apply = (node: Block) => {
    const ov = inst.overrides?.[node.id];
    if (ov) {
      node.props = { ...node.props, ...(ov.props ?? {}) };
      node.styles = { ...node.styles, ...(ov.styles ?? {}) };
      if (ov.responsive) node.responsive = mergeInto(node.responsive, ov.responsive);
    }
    const variantRoot = node.id === def?.root.id && inst.variant ? def?.variants?.find((v) => v.name === inst.variant)?.styles : undefined;
    const variantStyles = variantRoot ? variantRoot : undefined;
    if (variantStyles) node.styles = { ...node.styles, ...variantStyles };
    const bound = bindInstanceProps(node, inst, def);
    node.props = { ...node.props, ...bound };
    for (const c of childrenOf(node)) apply(c);
  };
  apply(base);
  // the detached root inherits the instance wrapper's own styles
  const root = { ...base, styles: { ...base.styles, ...inst.styles }, responsive: mergeInto(base.responsive, inst.responsive), hiddenOn: [...new Set([...(base.hiddenOn ?? []), ...(inst.hiddenOn ?? [])])], name: inst.name && inst.name !== def?.name ? inst.name : undefined, hidden: inst.hidden || base.hidden };
  const result: Block = { ...root, ref: undefined, overrides: undefined, variant: undefined } as Block;
  delete result.ref; delete result.overrides; delete result.variant;
  remapIds(result);
  hit.siblings.splice(hit.index, 1, result);
  return result;
}

function mergeInto(base: Block["responsive"] | undefined, extra: Block["responsive"] | undefined): Block["responsive"] {
  const out: Record<string, BlockStyles> = { ...(base ?? {}) };
  for (const bp of BREAKPOINT_LIST) { const e = extra?.[bp]; if (e) out[bp] = { ...(out[bp] ?? {}), ...e }; }
  return Object.keys(out).length ? out : undefined;
}

function bindInstanceProps(node: Block, inst: Block, def: ComponentDef | undefined): BlockProps {
  const values: Record<string, string> = {};
  for (const p of def?.props ?? []) values[p.key] = String(inst.props?.[p.key] ?? p.defaultValue ?? "");
  const out: BlockProps = {};
  for (const [k, v] of Object.entries(node.props)) {
    if (typeof v === "string") out[k] = v.replace(/\{\{(\w+)\}\}/g, (m, key: string) => (key in values ? values[key]! : m));
  }
  return out;
}

export const BREAKPOINT_LIST = ["laptop", "tablet", "mobile"] as const;

function createStandalone(type: Block["type"]): Block {
  return { id: uid("bl"), type, props: {}, styles: type === "container" ? { direction: "column", gap: 16 } : {} };
}

/** Where a node can be dropped relative to a target on the canvas / layers panel. */
export function canDropInto(target: Block | null | undefined): boolean {
  return !!target && (target.type === "container" || (Array.isArray(target.children) && target.children.length > 0));
}

export { PRIMITIVE_TYPES };
