/**
 * Components panel (v5) — the project's reusable components.
 * Real definitions (`Manifest.components`), not duplicated markup: instances
 * render the definition; editing the definition updates every instance; an
 * instance can be detached into an independent subtree.
 */

import { useState } from "react";
import { Check, CopyPlus, Pencil, Play, Trash2 } from "lucide-react";
import type { ComponentDef } from "@/lib/manifest";
import { instanceCount } from "@/lib/tree";
import { useEditor } from "@/stores/editor";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/Modal";
import { useT } from "@/i18n";
import type { PushLog } from "./shared";

export function ComponentsPanel({ onLog }: { onLog: PushLog }) {
  const t = useT();
  const manifest = useEditor((s) => s.manifest);
  const selectedIds = useEditor((s) => s.selectedIds);
  const editingComponentId = useEditor((s) => s.editingComponentId);
  const [newName, setNewName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ComponentDef | null>(null);
  const components = manifest?.components ?? [];

  const create = () => {
    const id = useEditor.getState().createComponentFromSelection(newName);
    if (id) { toast("success", t("studio.components.created"), t("studio.components.createdBody")); onLog(`create component ${newName}`, "success"); setNewName(""); }
    else toast("info", t("studio.components.selectFirst"), t("studio.components.selectFirstBody"));
  };

  if (editingComponentId) {
    const def = components.find((c) => c.id === editingComponentId);
    return (
      <div className="space-y-3">
        <div className="rounded-xl border border-violet/40 bg-violet/10 p-3">
          <p className="text-xs font-semibold text-ink">{t("studio.components.editing", { name: def?.name ?? "" })}</p>
          <p className="mt-1 text-2xs leading-relaxed text-ink-muted">{t("studio.components.editingHint", { count: def ? instanceCount(manifest!, def.id) : 0 })}</p>
          <Button variant="primary" size="sm" className="mt-2 w-full" onClick={() => useEditor.getState().setEditingComponent(null)}>
            {t("studio.components.doneEditing")}
          </Button>
        </div>
        {def ? <DefinitionEditor def={def} onLog={onLog} /> : null}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-line bg-surface-2/40 p-2.5">
        <Label>{t("studio.components.createFromSelection")}</Label>
        <div className="mt-1 flex gap-1.5">
          <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t("studio.components.namePlaceholder")} className="h-8 text-xs" onKeyDown={(e) => { if (e.key === "Enter") create(); }} />
          <Button variant="primary" size="sm" onClick={create} disabled={!newName.trim()} icon={<Play className="size-3" />}>{t("studio.components.create")}</Button>
        </div>
        <p className="mt-1.5 text-2xs leading-relaxed text-ink-muted">{selectedIds.length ? t("studio.components.selected", { count: selectedIds.length }) : t("studio.components.selectFirst")}</p>
      </div>

      {components.length === 0 ? (
        <EmptyState
          icon={<CopyPlus className="size-5" />}
          title={t("studio.components.empty")}
          description={t("studio.components.emptyBody")}
        />
      ) : (
        components.map((def) => {
          const count = instanceCount(manifest!, def.id);
          return (
            <div key={def.id} className="space-y-1.5 rounded-xl border border-line bg-surface/80 p-2.5">
              <p className="truncate text-xs font-medium text-ink">{def.name}</p>
              <p className="text-2xs text-ink-muted">{t("studio.components.instances", { count })} · {def.root.children?.length ?? 0} {t("studio.pageBlocks", { count: def.root.children?.length ?? 0 }).replace(/^\d+\s/, "")}</p>
              <div className="flex flex-wrap gap-1">
                <Button variant="outline" size="sm" className="h-7 flex-1 text-2xs" icon={<Pencil className="size-3" />} onClick={() => { useEditor.getState().setEditingComponent(def.id); onLog(`edit component ${def.name}`); }}>{t("studio.instance.editDef")}</Button>
                <Button variant="ghost" size="sm" className="h-7 flex-1 text-2xs" icon={<Play className="size-3" />} onClick={() => { const id = useEditor.getState().insertComponentInstance(def.id, null); if (id) { toast("success", t("studio.components.inserted"), def.name); onLog(`insert instance of ${def.name}`, "success"); } }}>{t("studio.components.insert")}</Button>
                <Button variant="ghost" size="sm" className="h-7 px-2 text-danger hover:bg-danger/10" onClick={() => setDeleteTarget(def)} aria-label={t("studio.components.delete")} disabled={editingComponentId === def.id}>
                  <Trash2 className="size-3" />
                </Button>
              </div>
            </div>
          );
        })
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          const name = deleteTarget.name;
          useEditor.getState().deleteComponent(deleteTarget.id);
          toast("info", t("studio.components.deleted", { name }), t("studio.components.deletedBody"));
          onLog(`delete component ${name} (instances detached)`, "warn");
          setDeleteTarget(null);
        }}
        title={t("studio.components.deleteTitle", { name: deleteTarget?.name ?? "" })}
        description={t("studio.components.deleteBody", { count: deleteTarget ? instanceCount(manifest!, deleteTarget.id) : 0 })}
        confirmLabel={t("studio.components.delete")}
      />
    </div>
  );
}

/** Properties and variants of one definition (shown while the definition is being edited). */
function DefinitionEditor({ def, onLog }: { def: ComponentDef; onLog: PushLog }) {
  const t = useT();
  const [propKey, setPropKey] = useState("");
  const [variantName, setVariantName] = useState("");
  const addProp = () => {
    const key = propKey.trim().replace(/\s+/g, "_").slice(0, 32);
    if (!key || def.props?.some((p) => p.key === key)) return;
    useEditor.getState().setComponentProp(def.id, key, { key, label: key });
    onLog(`component property ${key}`);
    setPropKey("");
  };
  const addVariant = () => {
    const name = variantName.trim().slice(0, 32);
    if (!name) return;
    useEditor.getState().addComponentVariant(def.id, name);
    onLog(`component variant ${name}`);
    setVariantName("");
  };
  return (
    <>
      <div className="space-y-1.5">
        <p className="text-2xs font-semibold uppercase tracking-wider text-ink-muted">{t("studio.instance.props")}</p>
        <p className="text-2xs leading-relaxed text-ink-muted">{t("studio.components.propsHint")}</p>
        {(def.props ?? []).map((p) => (
          <div key={p.key} className="flex items-center gap-1.5">
            <code className="min-w-0 flex-1 truncate rounded bg-bg-2 px-1.5 py-1 font-mono text-2xs text-ink" dir="ltr">{"{{"}{p.key}{"}}"}</code>
            <Input value={p.label} onChange={(e) => useEditor.getState().setComponentProp(def.id, p.key, { label: e.target.value })} aria-label={t("studio.components.propLabel")} className="h-7 w-24 text-2xs" />
            <Button variant="ghost" size="sm" className="h-7 px-1.5 text-2xs text-danger hover:bg-danger/10" onClick={() => useEditor.getState().removeComponentProp(def.id, p.key)} aria-label={t("common.delete")}>
              <Trash2 className="size-3" />
            </Button>
          </div>
        ))}
        <div className="flex gap-1.5">
          <Input value={propKey} onChange={(e) => setPropKey(e.target.value)} placeholder={t("studio.components.propKey")} className="h-8 text-xs" dir="ltr" onKeyDown={(e) => { if (e.key === "Enter") addProp(); }} />
          <Button variant="outline" size="sm" onClick={addProp} disabled={!propKey.trim()} icon={<Check className="size-3" />}>{t("studio.components.addProp")}</Button>
        </div>
      </div>
      <div className="space-y-1.5">
        <p className="text-2xs font-semibold uppercase tracking-wider text-ink-muted">{t("studio.instance.variant")}</p>
        <p className="text-2xs leading-relaxed text-ink-muted">{t("studio.components.variantHint")}</p>
        <div className="flex flex-wrap gap-1">
          {(def.variants ?? []).map((v) => (
            <div key={v.name} className="flex items-center gap-1 rounded-lg border border-line bg-surface/60 px-2 py-1">
              <span className="min-w-0 flex-1 truncate text-2xs text-ink">{v.name}</span>
              {/* a variant's styles are the definition root's styles: load them, edit the root in the inspector, save them back */}
              <Button variant="ghost" size="sm" className="h-6 px-1.5 text-2xs" onClick={() => useEditor.getState().loadComponentVariantStyles(def.id, v.name)}>{t("studio.components.variantLoad")}</Button>
              <Button variant="ghost" size="sm" className="h-6 px-1.5 text-2xs" onClick={() => useEditor.getState().saveComponentVariantStyles(def.id, v.name)}>{t("studio.components.variantSave")}</Button>
              <button type="button" className="text-ink-muted hover:text-danger" onClick={() => useEditor.getState().removeComponentVariant(def.id, v.name)} aria-label={t("common.delete")}>✕</button>
            </div>
          ))}
        </div>
        <div className="flex gap-1.5">
          <Input value={variantName} onChange={(e) => setVariantName(e.target.value)} placeholder={t("studio.components.variantName")} className="h-8 text-xs" onKeyDown={(e) => { if (e.key === "Enter") addVariant(); }} />
          <Select value={def.variantProperty ?? ""} onChange={(e) => useEditor.getState().setComponentVariantProperty(def.id, e.target.value || undefined)} aria-label={t("studio.components.variantProperty")} className="h-8 text-xs">
            <option value="">{t("studio.components.variantPropertyNone")}</option>
            {(def.props ?? []).map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </Select>
          <Button variant="outline" size="sm" onClick={addVariant} disabled={!variantName.trim()} icon={<Check className="size-3" />}>{t("studio.components.addVariant")}</Button>
        </div>
      </div>
    </>
  );
}
