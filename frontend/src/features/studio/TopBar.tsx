import { Fragment, useState, type RefObject } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft, Bot, Check, CloudUpload, Code2, Download, GitCompare, History, Monitor, Pencil, Play, Redo2,
  Rows2, Rows3, Rows4, Save, Smartphone, Sparkles, Tablet, Undo2, Laptop, Scan, MousePointer2, Hand, Grid3x3, Keyboard,
  PanelsTopLeft, RotateCcw, Settings2,
} from "lucide-react";
import { api } from "@/lib/api";
import type { ProjectVersion } from "@/lib/types";
import { exportHtml } from "@/lib/manifestToHtml";
import { useEditor, type DeviceKind } from "@/stores/editor";
import { useUi } from "@/stores/ui";
import { toast } from "@/stores/toast";
import { useMotion } from "@/design-system/motion";
import type { Density } from "@/design-system/themes";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { Badge, Skeleton, Tooltip } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/Modal";
import { DropdownMenu } from "@/components/ui/DropdownMenu";
import { download, cn, relativeTime } from "@/lib/utils";
import { useT, useLocale, t as translate, type MessageKey } from "@/i18n";
import { VersionDiffModal } from "./VersionDiffModal";
import { PublishDialog } from "./PublishDialog";
import { errText, ZOOM_STEPS, type PushLog } from "./shared";
import { CUSTOM_WIDTH_MIN, CUSTOM_WIDTH_MAX } from "@/stores/editor";
import { STUDIO_PANEL_IDS, type StudioPanelId } from "./studioPrefs";

interface TopBarProps {
  frameRef: RefObject<HTMLIFrameElement>;
  codeOpen: boolean;
  onToggleCode: () => void;
  copilotOpen: boolean;
  onToggleCopilot: () => void;
  aiOpen: boolean;
  onToggleAi: () => void;
  onLog: PushLog;
  saving: boolean;
  onSave: () => void;
}

const DEVICES: { kind: DeviceKind; label: MessageKey; Icon: typeof Monitor }[] = [
  { kind: "desktop", label: "studio.device.desktop", Icon: Monitor },
  { kind: "laptop", label: "studio.device.laptop", Icon: Laptop },
  { kind: "tablet", label: "studio.device.tablet", Icon: Tablet },
  { kind: "mobile", label: "studio.device.mobile", Icon: Smartphone },
  { kind: "custom", label: "studio.device.custom", Icon: Scan },
];

const DENSITIES: { value: Density; label: MessageKey; hint: MessageKey; Icon: typeof Rows3 }[] = [
  { value: "compact", label: "studio.density.compact", hint: "studio.density.compactHint", Icon: Rows2 },
  { value: "comfortable", label: "studio.density.comfortable", hint: "studio.density.comfortableHint", Icon: Rows3 },
  { value: "spacious", label: "studio.density.spacious", hint: "studio.density.spaciousHint", Icon: Rows4 },
];

/** Discoverable shortcut reference (keys are shown LTR; labels are localized). */
const SHORTCUTS: ReadonlyArray<[string, "studio.shortcut.undo" | "studio.shortcut.redo" | "studio.shortcut.save" | "studio.shortcut.duplicate" | "studio.shortcut.copy" | "studio.shortcut.paste" | "studio.shortcut.delete" | "studio.shortcut.selectAll" | "studio.shortcut.deselect" | "studio.shortcut.copilot" | "studio.shortcut.ai" | "studio.shortcut.reorder" | "studio.shortcut.nest"]> = [
  ["Ctrl+Z", "studio.shortcut.undo"], ["Ctrl+Shift+Z", "studio.shortcut.redo"], ["Ctrl+S", "studio.shortcut.save"],
  ["Ctrl+D", "studio.shortcut.duplicate"], ["Ctrl+C", "studio.shortcut.copy"], ["Ctrl+V", "studio.shortcut.paste"],
  ["Ctrl+A", "studio.shortcut.selectAll"], ["Delete", "studio.shortcut.delete"], ["Esc", "studio.shortcut.deselect"],
  ["Ctrl+I", "studio.shortcut.copilot"], ["Ctrl+K", "studio.shortcut.ai"],
  ["Alt+↑ ↓", "studio.shortcut.reorder"], ["Alt+← →", "studio.shortcut.nest"],
];

/** Applies a density and mirrors it to the account so it follows the user. */
function applyDensity(density: Density): void {
  useUi.getState().setUiPrefs({ density });
  api.updateProfile({ ui_prefs: { density } }).catch(() => {
    toast("info", translate("studio.density.localTitle"), translate("studio.density.localBody"));
  });
}

export default function TopBar({ frameRef, codeOpen, onToggleCode, copilotOpen, onToggleCopilot, aiOpen, onToggleAi, onLog, saving, onSave }: TopBarProps) {
  const navigate = useNavigate();
  const motionKit = useMotion();
  const projectId = useEditor((s) => s.projectId);
  const t = useT();
  const locale = useLocale();
  const saveError = useEditor((s) => s.saveError);
  const tool = useEditor((s) => s.tool);
  const showGrid = useEditor((s) => s.showGrid);
  const customWidth = useEditor((s) => s.customWidth);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const projectName = useEditor((s) => s.projectName);
  const manifest = useEditor((s) => s.manifest);
  const dirty = useEditor((s) => s.dirty);
  const pastCount = useEditor((s) => s.past.length);
  const futureCount = useEditor((s) => s.future.length);
  const device = useEditor((s) => s.device);
  const zoom = useEditor((s) => s.zoom);
  const lastSavedAt = useEditor((s) => s.lastSavedAt);
  const density = useUi((s) => s.uiPrefs.density ?? "comfortable");
  const densityMeta = DENSITIES.find((d) => d.value === density) ?? DENSITIES[1]!;
  const hiddenPanels = useEditor((s) => s.hiddenPanels);
  const DensityIcon = DENSITIES.find((d) => d.value === density)?.Icon ?? Rows3;

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(projectName);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<ProjectVersion[] | null>(null);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<number | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<ProjectVersion | null>(null);
  const [diffVersion, setDiffVersion] = useState<ProjectVersion | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);

  const startRename = () => { setNameDraft(projectName); setEditingName(true); };
  const commitRename = async () => {
    const next = nameDraft.trim();
    setEditingName(false);
    if (!projectId || !next || next === projectName) return;
    try {
      await api.updateProject(projectId, { name: next });
      useEditor.setState({ projectName: next });
      toast("success", t("project.renamed"), next);
      onLog(`rename project to "${next}"`, "success");
    } catch (err) {
      toast("error", t("studio.renameFailed"), errText(err));
      onLog("rename project failed", "error");
    }
  };

  const play = () => {
    frameRef.current?.contentWindow?.postMessage({ type: "teka-play" }, "*");
    onLog("replay entrance animations");
  };

  const toggleHistory = () => {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (next && projectId && versions === null && !versionsLoading) {
      setVersionsLoading(true);
      api.versions(projectId)
        .then((list) => { setVersions(list); setVersionsLoading(false); })
        .catch((err) => { setVersionsError(errText(err)); setVersionsLoading(false); });
    }
  };

  const restore = async (v: ProjectVersion) => {
    if (!projectId) return;
    setRestoring(v.version);
    try {
      const full = await api.restoreVersion(projectId, v.version);
      useEditor.getState().open(full.id, full.name, full.manifest);
      setVersions(null); // force a refetch next time the popover opens
      toast("success", t("studio.restoredVersion", { version: v.version }), t("studio.restoredBody"));
      onLog(`restore version ${v.version}`, "success");
    } catch (err) {
      toast("error", t("studio.restoreFailed"), errText(err));
      onLog(`restore version ${v.version} failed`, "error");
    } finally {
      setRestoring(null);
      setConfirmRestore(null);
    }
  };

  const exportPage = () => {
    if (!manifest) return;
    download("index.html", exportHtml(manifest));
    toast("success", t("studio.exportReady"), t("studio.exportBody"));
    onLog("export index.html", "success");
  };

  return (
    <header className="tk-chrome tk-chrome-inset tk-hairline-glow relative z-20 flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
      {/* left: navigation, identity, dirty state */}
      <div className="flex min-w-0 items-center gap-2">
        <Button variant="ghost" size="icon" onClick={() => {
          const st = useEditor.getState();
          if (st.dirty && !window.confirm(t("studio.leaveUnsaved"))) return;
          navigate("/app");
        }} aria-label={t("error.backToDashboard")}>
          <ArrowLeft className="size-4" />
        </Button>
        {editingName ? (
          <input
            autoFocus
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={() => void commitRename()}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") setEditingName(false);
            }}
            className="h-8 w-44 rounded-md border border-violet/60 bg-bg-2 px-2 text-sm"
            aria-label={t("project.nameLabel")}
          />
        ) : (
          <span className="flex min-w-0 items-center gap-1">
            <span
              className="max-w-52 truncate text-sm font-medium"
              onDoubleClick={startRename}
              title={t("studio.doubleClickRename")}
            >
              {projectName}
            </span>
            <Button variant="ghost" size="icon" className="size-7" onClick={startRename} aria-label={t("project.rename")}>
              <Pencil className="size-3" />
            </Button>
          </span>
        )}

        {/* save state — one glance, no decoding of a bare dot */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={saveError ? "error" : saving ? "saving" : dirty ? "dirty" : "clean"}
            initial={motionKit.still ? false : { opacity: 0, y: -5, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 5, scale: 0.96 }}
            transition={{ duration: motionKit.duration }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-2xs font-medium",
              saveError
                ? "border-danger/40 bg-danger/10 text-danger"
                : saving
                  ? "border-cyber/30 bg-cyber/10 text-cyber-soft"
                  : dirty
                    ? "border-warning/30 bg-warning/10 text-warning"
                    : "border-success/25 bg-success/10 text-success",
            )}
            role="status"
          >
            {saveError ? (
              <span className="size-1.5 rounded-full bg-danger" />
            ) : saving ? (
              <span className="size-1.5 animate-pulse rounded-full bg-cyber" />
            ) : (
              <span className={cn("size-1.5 rounded-full", dirty ? "animate-pulse bg-warning" : "bg-success")} />
            )}
            {saveError ? t("studio.saveFailedState") : saving ? t("studio.saving") : dirty ? t("studio.unsaved") : t("studio.saved")}
          </motion.span>
        </AnimatePresence>
        {lastSavedAt ? <span className="hidden text-2xs text-ink-muted xl:inline">{t("studio.savedAt", { time: relativeTime(lastSavedAt, locale) })}</span> : null}
      </div>

      {/* center: tools, device switcher + zoom */}
      <div className="mx-auto flex items-center gap-2">
        <div className="tk-segment flex items-center rounded-lg p-0.5" role="group" aria-label={t("studio.tools")}>
          {([{ id: "select", label: "studio.tool.select", Icon: MousePointer2 }, { id: "hand", label: "studio.tool.hand", Icon: Hand }] as const).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => useEditor.getState().setTool(id)}
              aria-label={t(label)}
              aria-pressed={tool === id}
              className={cn("relative grid size-8 place-items-center rounded-md transition-colors", tool === id ? "text-ink" : "text-ink-muted hover:text-ink")}
            >
              {tool === id ? <motion.span layoutId="tk-tool-pill" className="absolute inset-0 rounded-md bg-surface shadow-e1" transition={motionKit.spring} /> : null}
              <Icon className="relative z-10 size-4" />
            </button>
          ))}
        </div>
        <div className="tk-segment flex items-center rounded-lg p-0.5" role="group" aria-label={t("studio.previewDevice")}>
          {DEVICES.map(({ kind, label, Icon }) => (
            <button
              key={kind}
              type="button"
              onClick={() => useEditor.getState().setDevice(kind)}
              aria-label={t(label)}
              aria-pressed={device === kind}
              className={cn(
                "relative grid size-8 place-items-center rounded-md transition-colors",
                device === kind ? "text-ink" : "text-ink-muted hover:text-ink",
              )}
            >
              {device === kind ? (
                <motion.span
                  layoutId="tk-device-pill"
                  className="absolute inset-0 rounded-md bg-surface shadow-e1"
                  transition={motionKit.spring}
                />
              ) : null}
              <Icon className="relative z-10 size-4" />
            </button>
          ))}
        </div>
        {device === "custom" ? (
          <Input
            type="number"
            min={CUSTOM_WIDTH_MIN}
            max={CUSTOM_WIDTH_MAX}
            step={10}
            value={customWidth}
            onChange={(e) => useEditor.getState().setCustomWidth(Number(e.target.value))}
            aria-label={t("studio.customWidth")}
            className="h-8 w-24 text-xs"
          />
        ) : null}
        <Button
          variant="ghost"
          size="icon"
          className={cn("size-8", showGrid && "text-violet-soft")}
          onClick={() => useEditor.getState().setPrefs({ showGrid: !showGrid })}
          aria-label={t("studio.toggleGrid")}
          aria-pressed={showGrid}
        >
          <Grid3x3 className="size-4" />
        </Button>
        <Select
          value={String(zoom)}
          onChange={(e) => useEditor.getState().setZoom(Number(e.target.value))}
          className="h-8 w-[4.5rem] text-xs"
          aria-label={t("studio.canvasZoom")}
        >
          {ZOOM_STEPS.map((z) => (
            <option key={z} value={String(z)}>{Math.round(z * 100)}%</option>
          ))}
        </Select>
        <DropdownMenu
          align="end"
          trigger={({ toggle }) => (
            <Button variant="ghost" size="icon" className="size-8" onClick={toggle} aria-label={t("studio.densityLabel", { density: t(densityMeta.label) })}>
              <DensityIcon className="size-4" />
            </Button>
          )}
          items={DENSITIES.map((d) => ({
            label: `${t(d.label)} — ${t(d.hint)}`,
            icon: d.value === density ? <Check className="size-3.5 text-violet-soft" /> : <d.Icon className="size-3.5" />,
            onSelect: () => applyDensity(d.value),
          }))}
        />
        {/* workspace: show/hide panels, reset sizes, reset everything */}
        <DropdownMenu
          align="end"
          trigger={({ toggle }) => (
            <Button variant="ghost" size="icon" className="size-8" onClick={toggle} aria-label={t("studio.workspace")}>
              <Settings2 className="size-4" />
            </Button>
          )}
          items={[
            ...STUDIO_PANEL_IDS.map((id) => {
              const visible = !hiddenPanels.includes(id);
              return {
                label: `${t(visible ? "studio.hide" : "studio.show")} — ${t(`studio.workspace.panel.${id}` as MessageKey)}`,
                icon: visible ? <Check className="size-3.5 text-violet-soft" /> : <PanelsTopLeft className="size-3.5" />,
                onSelect: () => useEditor.getState().togglePanel(id, !visible),
              };
            }),
            {
              label: t("studio.workspace.resetLayout"),
              icon: <RotateCcw className="size-3.5" />,
              separatorBefore: true,
              onSelect: () => { useEditor.getState().resetLayout(); toast("success", t("studio.workspace.resetLayoutDone")); },
            },
            {
              label: t("studio.workspace.resetWorkspace"),
              icon: <RotateCcw className="size-3.5" />,
              tone: "danger" as const,
              onSelect: () => {
                useEditor.getState().resetWorkspace();
                applyDensity("comfortable");
                toast("success", t("studio.workspace.resetWorkspaceDone"), t("studio.workspace.resetWorkspaceBody"));
              },
            },
          ]}
        />
      </div>

      {/* right: history, actions */}
      <div className="flex items-center gap-1">
        <Tooltip label={t("studio.replayAnimations")}>
          <Button variant="ghost" size="icon" onClick={play} aria-label={t("studio.replayAnimations")}>
            <Play className="size-4" />
          </Button>
        </Tooltip>
        <Tooltip label={t("studio.undoHint")}>
          <Button variant="ghost" size="icon" disabled={pastCount === 0} onClick={() => useEditor.getState().undo()} aria-label={t("studio.undo")}>
            <Undo2 className="size-4" />
          </Button>
        </Tooltip>
        <Tooltip label={t("studio.redoHint")}>
          <Button variant="ghost" size="icon" disabled={futureCount === 0} onClick={() => useEditor.getState().redo()} aria-label={t("studio.redo")}>
            <Redo2 className="size-4" />
          </Button>
        </Tooltip>

        <div className="relative">
          <div className="relative">
            <Button variant="ghost" size="icon" className="size-8" onClick={() => setShortcutsOpen((v) => !v)} aria-label={t("studio.shortcuts")} aria-expanded={shortcutsOpen}>
              <Keyboard className="size-4" />
            </Button>
            {shortcutsOpen ? (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setShortcutsOpen(false)} />
                <div role="dialog" aria-label={t("studio.shortcuts")} className="absolute end-0 top-full z-40 mt-1.5 w-72 animate-scale-in overflow-hidden rounded-xl border border-line bg-surface p-3 shadow-e3">
                  <p className="border-b border-line pb-2 text-2xs font-semibold uppercase tracking-wider text-ink-muted">{t("studio.shortcuts")}</p>
                  <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 text-xs">
                    {SHORTCUTS.map(([keys, label]) => (
                      <Fragment key={keys}>
                        <dt className="text-ink-muted">{t(label)}</dt>
                        <dd className="font-mono text-2xs text-ink" dir="ltr">{keys}</dd>
                      </Fragment>
                    ))}
                  </dl>
                </div>
              </>
            ) : null}
          </div>
          <Button variant="ghost" size="sm" onClick={toggleHistory} icon={<History className="size-3.5" />}>
            {t("studio.history")}
          </Button>
          {historyOpen ? (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setHistoryOpen(false)} />
              <div className="absolute end-0 top-full z-40 mt-1.5 w-80 origin-top animate-scale-in overflow-hidden tk-panel shadow-e3">
                <p className="border-b border-line px-3 py-2 text-2xs font-semibold uppercase tracking-wider text-ink-muted">{t("studio.versions")}</p>
                <div className="max-h-72 overflow-y-auto p-1.5">
                  {versionsLoading ? (
                    <div className="space-y-2 p-2"><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /></div>
                  ) : versionsError ? (
                    <p className="p-3 text-xs text-danger">{versionsError}</p>
                  ) : !versions || versions.length === 0 ? (
                    <p className="p-3 text-xs text-ink-muted">{t("studio.noVersions")}</p>
                  ) : (
                    versions.map((v) => (
                      <div key={v.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-2/60">
                        <span className="rounded bg-violet/15 px-1.5 py-0.5 font-mono text-2xs text-violet-soft">v{v.version}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs">{v.message ?? t("studio.manualSave")}</span>
                          <span className="block text-2xs text-ink-muted">{relativeTime(v.created_at)}</span>
                        </span>
                        <Tooltip label={t("studio.compareWithCanvas")}>
                          <Button variant="ghost" size="icon" className="size-7" onClick={() => setDiffVersion(v)} aria-label={t("studio.compareVersion", { version: v.version })}>
                            <GitCompare className="size-3.5" />
                          </Button>
                        </Tooltip>
                        <Button
                          variant="outline"
                          size="sm"
                          loading={restoring === v.version}
                          disabled={restoring !== null}
                          onClick={() => setConfirmRestore(v)}
                        >
                          Restore
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          ) : null}
        </div>

        <Button variant="ghost" size="sm" onClick={() => setPublishOpen(true)} icon={<CloudUpload className="size-3.5" />}>
          <span className="hidden lg:inline">{t("studio.publish")}</span>
        </Button>
        <Button variant="ghost" size="sm" onClick={exportPage} icon={<Download className="size-3.5" />}>
          <span className="hidden lg:inline">{t("studio.export")}</span>
        </Button>
        <Button
          variant={aiOpen ? "subtle" : "ghost"}
          size="sm"
          onClick={onToggleAi}
          icon={<Sparkles className="size-3.5" />}
          aria-pressed={aiOpen}
        >
          <span className="hidden lg:inline">AI</span>
        </Button>
        <Button
          variant={copilotOpen ? "subtle" : "ghost"}
          size="sm"
          onClick={onToggleCopilot}
          icon={<Bot className="size-3.5" />}
          aria-pressed={copilotOpen}
        >
          <span className="hidden lg:inline">{t("studio.copilot")}</span>
        </Button>
        <Button
          variant={codeOpen ? "subtle" : "ghost"}
          size="sm"
          onClick={onToggleCode}
          icon={<Code2 className="size-3.5" />}
          aria-pressed={codeOpen}
        >
          <span className="hidden lg:inline">{t("studio.code")}</span>
        </Button>
        <Button variant="primary" size="sm" loading={saving} onClick={onSave} icon={<Save className="size-3.5" />}>
          {t("studio.save")}
        </Button>
      </div>

      <ConfirmDialog
        open={confirmRestore !== null}
        onClose={() => setConfirmRestore(null)}
        onConfirm={() => { if (confirmRestore) void restore(confirmRestore); }}
        title={confirmRestore ? `Restore version ${confirmRestore.version}?` : "Restore version?"}
        description={t("studio.restoreConfirmBody")}
        confirmLabel={t("studio.restore")}
        tone="primary"
      />
      <VersionDiffModal version={diffVersion} onClose={() => setDiffVersion(null)} />
      <PublishDialog open={publishOpen} onClose={() => setPublishOpen(false)} onLog={onLog} />
    </header>
  );
}
