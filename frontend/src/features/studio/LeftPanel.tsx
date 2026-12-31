import { useState, type ReactNode } from "react";
import {
  ChevronDown, ChevronLeft, ChevronUp, Copy, FileText, Image as ImageIcon, MoreVertical,
  Pencil, Plus, Trash2, Search, EyeOff, Lock, Unlock, Crosshair,} from "lucide-react";
import { BLOCK_LIBRARY, blockMeta, findPage, flattenPage, type Block, type BlockType } from "@/lib/manifest";
import { canDropInto, childrenOf, isStructurallyLocked } from "@/lib/tree";
import { ComponentsPanel } from "./ComponentsPanel";
import { DesignSystemPanel } from "./DesignSystemPanel";
import { useT, useLocale, t as translate } from "@/i18n";
import { useEditor } from "@/stores/editor";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { DropdownMenu } from "@/components/ui/DropdownMenu";
import { Tabs } from "@/components/ui/Tabs";
import { cn } from "@/lib/utils";
import { shortId, type PushLog } from "./shared";

type PanelTab = "pages" | "layers" | "blocks" | "components" | "design" | "assets";

const STRUCTURE_TYPES: BlockType[] = ["nav", "footer"];

function RowAction({
  icon, label, onClick, disabled, danger,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={cn(
        "grid size-6 place-items-center rounded text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink",
        danger && "hover:text-danger",
        disabled && "pointer-events-none opacity-30",
      )}
    >
      {icon}
    </button>
  );
}

/** Layer label: the author's name, else the localized block type label. */
/** Recursive layer tree: indent, expand/collapse, drop zones (before / into / after). */
function LayerRows({ list, parentId, depth, layerQuery, selectedIds, renamingId, draftName, dragId, dragOverId, setDraftName, setRenamingId, setDragId, setDragOverId, expanded, setExpanded }: {
  list: Block[]; parentId: string | null; depth: number; layerQuery: string; selectedIds: string[]; renamingId: string | null; draftName: string;
  dragId: string | null; dragOverId: string | null; setDraftName: (v: string) => void; setRenamingId: (v: string | null) => void;
  setDragId: (v: string | null) => void; setDragOverId: (v: string | null | ((prev: string | null) => string | null)) => void; expanded: Set<string>; setExpanded: (up: (prev: Set<string>) => Set<string>) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const matches = (b: Block) => !layerQuery || layerLabel(b, locale).toLowerCase().includes(layerQuery.toLowerCase()) || b.type.includes(layerQuery.toLowerCase());
  const toggle = (id: string) => setExpanded((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <>
      {list.map((b, idx) => {
        if (!matches(b) && !childrenOf(b).some(matches)) return null;
        const kids = childrenOf(b);
        const open = expanded.has(b.id) || !!layerQuery;
        const selected = selectedIds.includes(b.id);
        const zoneOf = (e: React.DragEvent): "before" | "into" | "after" => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const y = e.clientY - r.top;
          if ((kids.length > 0 || canDropInto(b)) && y > r.height * 0.25 && y < r.height * 0.75) return "into";
          return y < r.height / 2 ? "before" : "after";
        };
        const store = useEditor.getState();
        return (
          <div key={b.id}>
            <div
              role="button"
              tabIndex={0}
              aria-selected={selected}
              aria-expanded={kids.length ? open : undefined}
              draggable={!b.locked}
              onDragStart={(e) => { e.dataTransfer.setData("text/plain", b.id); e.dataTransfer.effectAllowed = "move"; setDragId(b.id); }}
              onDragOver={(e) => {
                if (!dragId || dragId === b.id || isStructurallyLocked(store.manifest!, dragId)) return;
                e.preventDefault(); e.dataTransfer.dropEffect = "move";
                setDragOverId(`${b.id}:${zoneOf(e)}`);
              }}
              onDragLeave={() => setDragOverId((v) => (v?.startsWith(`${b.id}:`) ? null : v))}
              onDrop={(e) => {
                e.preventDefault();
                const from = e.dataTransfer.getData("text/plain") || dragId;
                const zone = zoneOf(e);
                setDragId(null); setDragOverId(null);
                if (!from || from === b.id) return;
                if (zone === "into") store.moveNodeTo(from, { parentId: b.id, index: childrenOf(b).length });
                else store.moveNodeTo(from, { parentId, index: zone === "before" ? idx : idx + 1 });
              }}
              onDragEnd={() => { setDragId(null); setDragOverId(null); }}
              onClick={(e) => { store.select(b.id, { additive: e.shiftKey }); if (kids.length && e.altKey) toggle(b.id); }}
              onKeyDown={(e) => {
                if (e.key === "Enter") store.select(b.id);
                if (e.key === "ArrowRight" && kids.length) setExpanded((prev) => new Set(prev).add(b.id));
                if (e.key === "ArrowLeft" && kids.length) setExpanded((prev) => { const n = new Set(prev); n.delete(b.id); return n; });
              }}
              onDoubleClick={() => { if (!b.locked) { setRenamingId(b.id); setDraftName(b.name ?? ""); } }}
              style={{ paddingInlineStart: `${8 + depth * 12}px` }}
              className={cn(
                "group flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2 transition-colors",
                selected ? "bg-surface-2 text-ink outline outline-1 outline-violet" : "text-ink-muted hover:bg-surface-2/60 hover:text-ink",
                b.hidden && "opacity-60",
                dragOverId === `${b.id}:before` && "border-t-2 border-t-violet",
                dragOverId === `${b.id}:after` && "border-b-2 border-b-violet",
                dragOverId === `${b.id}:into` && "ring-1 ring-violet/60",
              )}
            >
              {kids.length ? (
                <button type="button" aria-label={open ? t("studio.collapsePanel") : t("studio.expandPanel")} onClick={(e) => { e.stopPropagation(); toggle(b.id); }} className="grid size-4 shrink-0 place-items-center rounded text-ink-muted hover:text-ink">
                  {open ? <ChevronDown className="size-3" /> : <ChevronLeft className="size-3" />}
                </button>
              ) : <span className="w-4 shrink-0" />}
              <span className="w-4 text-2xs font-mono text-ink-muted/60" dir="ltr">{idx + 1}</span>
              {renamingId === b.id ? (
                <input
                  autoFocus
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={() => { store.setBlockMeta(b.id, { name: draftName }); setRenamingId(null); }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { store.setBlockMeta(b.id, { name: draftName }); setRenamingId(null); }
                    if (e.key === "Escape") setRenamingId(null);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  aria-label={t("studio.renameLayer")}
                  className="h-6 min-w-0 flex-1 rounded border border-violet/50 bg-bg px-1.5 text-xs text-ink outline-none"
                />
              ) : (
                <span className={cn("min-w-0 flex-1 truncate text-xs", !b.name && "opacity-80")} title={t("studio.doubleClickRename")}>{layerLabel(b, locale)}</span>
              )}
              {b.type === "component" ? <Badge tone="violet">{t("studio.tab.components")}</Badge> : null}
              {kids.length ? <span className="rounded bg-surface-2 px-1 font-mono text-2xs text-ink-muted" dir="ltr">{kids.length}</span> : null}
              <div className={cn("flex items-center", (b.locked || b.hidden || selected) ? "" : "hidden group-hover:flex")}>
                <RowAction icon={<EyeOff className="size-3.5" />} label={b.hidden ? t("studio.show") : t("studio.hide")} onClick={() => store.setBlockMeta(b.id, { hidden: !b.hidden })} />
                <RowAction icon={b.locked ? <Lock className="size-3.5" /> : <Unlock className="size-3.5" />} label={b.locked ? t("studio.unlock") : t("studio.lock")} onClick={() => store.setBlockMeta(b.id, { locked: !b.locked })} />
                <RowAction icon={<Crosshair className="size-3.5" />} label={t("studio.revealOnCanvas")} onClick={() => store.revealBlock(b.id)} />
                <RowAction icon={<Copy className="size-3.5" />} label={t("project.duplicate")} disabled={b.locked} onClick={() => store.duplicateBlock(b.id)} />
                <RowAction icon={<Trash2 className="size-3.5" />} label={t("project.delete")} danger disabled={b.locked} onClick={() => store.removeBlock(b.id)} />
              </div>
            </div>
            {kids.length && open ? (
              <LayerRows list={kids} parentId={b.id} depth={depth + 1} layerQuery={layerQuery} selectedIds={selectedIds} renamingId={renamingId} draftName={draftName} dragId={dragId} dragOverId={dragOverId} setDraftName={setDraftName} setRenamingId={setRenamingId} setDragId={setDragId} setDragOverId={setDragOverId} expanded={expanded} setExpanded={setExpanded} />
            ) : null}
          </div>
        );
      })}
    </>
  );
}

function layerLabel(b: Block, locale: string): string {
  if (b.name) return b.name;
  if (b.type === "component") {
    const def = useEditor.getState().manifest?.components?.find((c) => c.id === b.ref);
    return def?.name ?? translate("studio.tab.components");
  }
  const meta = blockMeta(b.type);
  return meta ? (locale === "fa" ? meta.labelFa : meta.label) : b.type;
}

export default function LeftPanel({ onLog }: { onLog: PushLog }) {
  const t = useT();
  const locale = useLocale();
  const manifest = useEditor((s) => s.manifest);
  const activePageId = useEditor((s) => s.activePageId);
  const selectedId = useEditor((s) => s.selectedId);
  const selectedIds = useEditor((s) => s.selectedIds);
  const editingComponentId = useEditor((s) => s.editingComponentId);

  const [tab, setTab] = useState<PanelTab>("pages");
  const [layerQuery, setLayerQuery] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  /** Layers panel: expanded parent ids (collapsed ones hide their children). */
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [renameTarget, setRenameTarget] = useState<{ id: string; name: string } | null>(null);
  const [newPageOpen, setNewPageOpen] = useState(false);
  const [newPageName, setNewPageName] = useState("");
  const [deletePageId, setDeletePageId] = useState<string | null>(null);

  if (!manifest) return <aside className="h-full w-full border-e border-line tk-chrome" />;
  /* A project without pages (fresh skeleton) must still be editable: the pages
     tab stays available so the first page can be created from here. */
  const noPages = manifest.pages.length === 0;

  const page = activePageId ? findPage(manifest, activePageId) : undefined;
  const store = useEditor.getState();

  const addBlock = (type: BlockType) => {
    store.addBlock(type);
    const st = useEditor.getState();
    const target = st.manifest && st.activePageId ? findPage(st.manifest, st.activePageId) : undefined;
    const added = !!target && target.blocks.some((b) => b.id === st.selectedId);
    const meta = blockMeta(type);
    const label = meta ? (locale === "fa" ? meta.labelFa : meta.label) : type;
    if (added) {
      toast("success", t("studio.blockAdded"), label);
      onLog(`add ${type}`, "success");
    } else {
      toast("info", t("studio.alreadyOnPage"), t("studio.appearsOnce", { label }));
    }
  };

  const tabs = [
    { id: "pages" as const, label: t("studio.tab.pages"), badge: manifest.pages.length },
    ...(noPages ? [] : [
      { id: "layers" as const, label: t("studio.tab.layers"), badge: page?.blocks.length ?? 0 },
      { id: "blocks" as const, label: t("studio.tab.blocks") },
      { id: "components" as const, label: t("studio.tab.components"), badge: manifest.components?.length ?? 0 },
      { id: "design" as const, label: t("studio.tab.design") },
      { id: "assets" as const, label: t("studio.tab.assets"), badge: manifest.assets.length },
    ]),
  ];
  const visibleTab: PanelTab = noPages ? "pages" : tab;
  /* the layers tree follows the active document: the page, or the edited component */
  const layerRoots: Block[] = editingComponentId
    ? childrenOf(manifest.components?.find((c) => c.id === editingComponentId)?.root)
    : (page?.blocks ?? []);

  return (
    <aside className="tk-chrome tk-chrome-inset flex h-full w-full flex-col border-e border-line">
      <div className="border-b border-line px-2 py-1.5">
        <Tabs compact tabs={tabs} active={visibleTab} onChange={(id) => setTab(id as PanelTab)} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {visibleTab === "pages" ? (
          <div className="space-y-1.5">
            {noPages ? (
              <EmptyState
                icon={<FileText className="size-5" />}
                title={t("studio.noPages")}
                description={t("studio.noPagesBody")}
                action={
                  <Button variant="primary" size="sm" icon={<Plus className="size-3.5" />} onClick={() => { setNewPageName(""); setNewPageOpen(true); }}>
                    {t("studio.newPage")}
                  </Button>
                }
              />
            ) : null}
            {manifest.pages.map((p) => (
              <div
                key={p.id}
                className={cn(
                  "group flex h-12 items-center gap-1.5 rounded-lg px-2 transition-colors",
                  p.id === activePageId ? "bg-violet/15 text-ink" : "text-ink-muted hover:bg-surface-2/60",
                )}
              >
                <button className="min-w-0 flex-1 text-start" onClick={() => store.setActivePage(p.id)}>
                  <span className="flex items-center gap-1.5 truncate text-xs font-medium">
                    <FileText className="size-3.5 shrink-0" />
                    <span className="truncate">{p.name}</span>
                  </span>
                  <span className="block truncate ps-5 text-2xs text-ink-muted">{p.path} · {t("studio.pageBlocks", { count: p.blocks.length })}</span>
                </button>
                <div className={cn(p.id === activePageId ? "" : "opacity-0 group-hover:opacity-100")}>
                  <DropdownMenu
                    align="end"
                    trigger={({ toggle }) => (
                      <button type="button" onClick={toggle} aria-label={t("studio.pageActions", { name: p.name })} className="grid size-6 place-items-center rounded text-ink-muted hover:text-ink">
                        <MoreVertical className="size-3.5" />
                      </button>
                    )}
                    items={[
                      { label: t("project.rename"), icon: <Pencil className="size-3.5" />, onSelect: () => setRenameTarget({ id: p.id, name: p.name }) },
                      ...(manifest.pages.length > 1
                        ? [{
                            label: t("studio.deletePage"),
                            icon: <Trash2 className="size-3.5" />,
                            tone: "danger" as const,
                            separatorBefore: true,
                            onSelect: () => setDeletePageId(p.id),
                          }]
                        : []),
                    ]}
                  />
                </div>
              </div>
            ))}
            <Button variant="outline" size="sm" className="w-full" icon={<Plus className="size-3.5" />} onClick={() => { setNewPageName(""); setNewPageOpen(true); }}>
              {t("studio.newPage")}
            </Button>
          </div>
        ) : null}

        {visibleTab === "layers" ? (
          <>
            {flattenPage(page ?? { blocks: layerRoots }).length > 2 ? (
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-muted" aria-hidden />
                <Input
                  value={layerQuery}
                  onChange={(e) => setLayerQuery(e.target.value)}
                  placeholder={t("studio.searchLayers")}
                  aria-label={t("studio.searchLayers")}
                  className="h-8 ps-8 text-xs"
                />
              </div>
            ) : null}
            {layerRoots.length > 0 ? (
              <div className="space-y-0.5">
                <LayerRows
                  list={layerRoots}
                  parentId={null}
                  depth={0}
                  layerQuery={layerQuery}
                  selectedIds={selectedIds}
                  renamingId={renamingId}
                  draftName={draftName}
                  dragId={dragId}
                  dragOverId={dragOverId}
                  setDraftName={setDraftName}
                  setRenamingId={setRenamingId}
                  setDragId={setDragId}
                  setDragOverId={setDragOverId}
                  expanded={expanded}
                  setExpanded={setExpanded}
                />
              </div>
            ) : (
              <p className="px-2 py-6 text-center text-xs text-ink-muted">{t("studio.noBlocks")}</p>
            )}
            <p className="mt-2 px-2 text-2xs text-ink-muted/70">{t("studio.layersHint")}</p>
          </>
        ) : null}

        {visibleTab === "blocks" ? (
          <div className="space-y-3">
            {[
              { title: t("studio.groupStructure"), types: BLOCK_LIBRARY.filter((b) => STRUCTURE_TYPES.includes(b.type)) },
              { title: t("studio.groupSections"), types: BLOCK_LIBRARY.filter((b) => !STRUCTURE_TYPES.includes(b.type)) },
            ].map((group) => (
              <div key={group.title}>
                <p className="px-1 pb-1.5 text-2xs font-semibold uppercase tracking-wider text-ink-muted">{group.title}</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {group.types.map((entry) => (
                    <button
                      key={entry.type}
                      type="button"
                      onClick={() => addBlock(entry.type)}
                      className="flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-2/40 px-2 text-xs text-ink-muted transition-colors hover:border-violet/50 hover:text-ink"
                    >
                      <Plus className="size-3 shrink-0" />
                      <span className="truncate">{locale === "fa" ? entry.labelFa : entry.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {visibleTab === "components" ? <ComponentsPanel onLog={onLog} /> : null}
        {visibleTab === "design" ? <DesignSystemPanel onLog={onLog} /> : null}

        {visibleTab === "assets" ? (
          manifest.assets.length === 0 ? (
            <EmptyState
              icon={<ImageIcon className="size-5" />}
              title={t("studio.noAssets")}
              description={t("studio.noAssetsBody")}
            />
          ) : (
            <div className="space-y-1.5">
              {manifest.assets.map((a) => (
                <div key={a.id} className="flex items-center gap-2 rounded-lg border border-line bg-surface-2/40 px-2 py-2">
                  {a.kind === "image" ? (
                    <img src={a.dataUrl} alt={a.name} className="size-8 rounded-md border border-line object-cover" />
                  ) : (
                    <span className="grid size-8 place-items-center rounded-md border border-line"><ImageIcon className="size-4" /></span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-xs">{a.name}</span>
                  <Badge tone="neutral">{a.kind}</Badge>
                </div>
              ))}
            </div>
          )
        ) : null}
      </div>

      {tab === "assets" ? (
        <p className="border-t border-line px-3 py-2.5 text-2xs leading-relaxed text-ink-muted">
          {t("studio.assetsNote")}
        </p>
      ) : null}

      <Modal
        open={renameTarget !== null}
        onClose={() => setRenameTarget(null)}
        title={t("studio.renamePage")}
        footer={
          <>
            <Button variant="outline" onClick={() => setRenameTarget(null)}>{t("common.cancel")}</Button>
            <Button
              onClick={() => {
                if (!renameTarget) return;
                const name = renameTarget.name.trim();
                if (!name) return;
                store.renamePage(renameTarget.id, name);
                toast("success", t("studio.pageRenamed"), name);
                onLog(`rename page to "${name}"`, "success");
                setRenameTarget(null);
              }}
            >
              Rename
            </Button>
          </>
        }
      >
        <Label>{t("studio.pageName")}</Label>
        <Input
          autoFocus
          value={renameTarget?.name ?? ""}
          onChange={(e) => setRenameTarget((prev) => (prev ? { ...prev, name: e.target.value } : prev))}
        />
      </Modal>

      <Modal
        open={newPageOpen}
        onClose={() => setNewPageOpen(false)}
        title={t("studio.newPage")}
        description={t("studio.newPageBody")}
        footer={
          <>
            <Button variant="outline" onClick={() => setNewPageOpen(false)}>{t("common.cancel")}</Button>
            <Button
              onClick={() => {
                const name = newPageName.trim();
                if (!name) return;
                store.addPage(name);
                toast("success", t("studio.pageAdded"), name);
                onLog(`add page ${name}`, "success");
                setNewPageOpen(false);
              }}
            >
              {t("studio.createPage")}
            </Button>
          </>
        }
      >
        <Label>{t("studio.pageName")}</Label>
        <Input autoFocus value={newPageName} onChange={(e) => setNewPageName(e.target.value)} placeholder={t("studio.pageNamePlaceholder")} />
      </Modal>

      <ConfirmDialog
        open={deletePageId !== null}
        onClose={() => setDeletePageId(null)}
        onConfirm={() => {
          if (!deletePageId) return;
          const target = manifest.pages.find((p) => p.id === deletePageId);
          store.removePage(deletePageId);
          toast("info", t("studio.pageRemoved"), target ? t("studio.pageRemovedBody", { name: target.name }) : undefined);
          onLog(`remove page ${target?.name ?? deletePageId}`, "warn");
        }}
        title={t("studio.deletePageTitle")}
        description={t("studio.deletePageBody")}
        confirmLabel={t("studio.deletePage")}
      />
    </aside>
  );
}
