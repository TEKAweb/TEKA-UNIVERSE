import { useState, type RefObject } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft, Bot, CloudUpload, Code2, Download, GitCompare, History, Monitor, Pencil, Play, Redo2,
  Save, Smartphone, Sparkles, Tablet, Undo2,
} from "lucide-react";
import { api } from "@/lib/api";
import type { ProjectVersion } from "@/lib/types";
import { exportHtml } from "@/lib/manifestToHtml";
import { useEditor, type DeviceKind } from "@/stores/editor";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { Badge, Skeleton, Tooltip } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/Modal";
import { download, cn, relativeTime } from "@/lib/utils";
import { VersionDiffModal } from "./VersionDiffModal";
import { PublishDialog } from "./PublishDialog";
import { errText, ZOOM_STEPS, type PushLog } from "./shared";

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

const DEVICES: { kind: DeviceKind; label: string; Icon: typeof Monitor }[] = [
  { kind: "desktop", label: "Desktop", Icon: Monitor },
  { kind: "tablet", label: "Tablet", Icon: Tablet },
  { kind: "mobile", label: "Mobile", Icon: Smartphone },
];

export default function TopBar({ frameRef, codeOpen, onToggleCode, copilotOpen, onToggleCopilot, aiOpen, onToggleAi, onLog, saving, onSave }: TopBarProps) {
  const navigate = useNavigate();
  const projectId = useEditor((s) => s.projectId);
  const projectName = useEditor((s) => s.projectName);
  const manifest = useEditor((s) => s.manifest);
  const dirty = useEditor((s) => s.dirty);
  const pastCount = useEditor((s) => s.past.length);
  const futureCount = useEditor((s) => s.future.length);
  const device = useEditor((s) => s.device);
  const zoom = useEditor((s) => s.zoom);
  const lastSavedAt = useEditor((s) => s.lastSavedAt);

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
      toast("success", "Project renamed", next);
      onLog(`rename project to "${next}"`, "success");
    } catch (err) {
      toast("error", "Rename failed", errText(err));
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
      toast("success", `Restored version ${v.version}`, "The canvas now reflects the restored manifest.");
      onLog(`restore version ${v.version}`, "success");
    } catch (err) {
      toast("error", "Restore failed", errText(err));
      onLog(`restore version ${v.version} failed`, "error");
    } finally {
      setRestoring(null);
      setConfirmRestore(null);
    }
  };

  const exportPage = () => {
    if (!manifest) return;
    download("index.html", exportHtml(manifest));
    toast("success", "Export ready", "index.html downloaded — a static single-file build.");
    onLog("export index.html", "success");
  };

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-surface/60 px-3">
      {/* left: navigation, identity, dirty state */}
      <div className="flex min-w-0 items-center gap-2">
        <Button variant="ghost" size="icon" onClick={() => navigate("/app")} aria-label="Back to dashboard">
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
            aria-label="Project name"
          />
        ) : (
          <span className="flex min-w-0 items-center gap-1">
            <span
              className="max-w-52 truncate text-sm font-medium"
              onDoubleClick={startRename}
              title="Double-click to rename"
            >
              {projectName}
            </span>
            <Button variant="ghost" size="icon" className="size-7" onClick={startRename} aria-label="Rename project">
              <Pencil className="size-3" />
            </Button>
          </span>
        )}
        <span
          className={cn("size-2 rounded-full", dirty ? "animate-pulse bg-warning" : "bg-success")}
          title={dirty ? "Unsaved changes" : "All changes saved"}
        />
        {lastSavedAt ? <span className="hidden text-2xs text-ink-muted xl:inline">saved {relativeTime(lastSavedAt)}</span> : null}
      </div>

      {/* center: device switcher + zoom */}
      <div className="mx-auto flex items-center gap-2">
        <div className="flex items-center rounded-lg border border-line bg-surface-2/60 p-0.5" role="group" aria-label="Preview device">
          {DEVICES.map(({ kind, label, Icon }) => (
            <button
              key={kind}
              type="button"
              onClick={() => useEditor.getState().setDevice(kind)}
              aria-label={label}
              aria-pressed={device === kind}
              className={cn(
                "grid size-8 place-items-center rounded-md transition-colors",
                device === kind ? "bg-surface text-ink shadow-e1" : "text-ink-muted hover:text-ink",
              )}
            >
              <Icon className="size-4" />
            </button>
          ))}
        </div>
        <Select
          value={String(zoom)}
          onChange={(e) => useEditor.getState().setZoom(Number(e.target.value))}
          className="h-8 w-[4.5rem] text-xs"
          aria-label="Canvas zoom"
        >
          {ZOOM_STEPS.map((z) => (
            <option key={z} value={String(z)}>{Math.round(z * 100)}%</option>
          ))}
        </Select>
      </div>

      {/* right: history, actions */}
      <div className="flex items-center gap-1">
        <Tooltip label="Replay animations">
          <Button variant="ghost" size="icon" onClick={play} aria-label="Play animations">
            <Play className="size-4" />
          </Button>
        </Tooltip>
        <Tooltip label="Undo (Ctrl+Z)">
          <Button variant="ghost" size="icon" disabled={pastCount === 0} onClick={() => useEditor.getState().undo()} aria-label="Undo">
            <Undo2 className="size-4" />
          </Button>
        </Tooltip>
        <Tooltip label="Redo (Ctrl+Shift+Z)">
          <Button variant="ghost" size="icon" disabled={futureCount === 0} onClick={() => useEditor.getState().redo()} aria-label="Redo">
            <Redo2 className="size-4" />
          </Button>
        </Tooltip>

        <div className="relative">
          <Button variant="ghost" size="sm" onClick={toggleHistory} icon={<History className="size-3.5" />}>
            History
          </Button>
          {historyOpen ? (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setHistoryOpen(false)} />
              <div className="absolute end-0 top-full z-40 mt-1.5 w-80 origin-top animate-scale-in overflow-hidden tk-panel shadow-e3">
                <p className="border-b border-line px-3 py-2 text-2xs font-semibold uppercase tracking-wider text-ink-muted">Versions</p>
                <div className="max-h-72 overflow-y-auto p-1.5">
                  {versionsLoading ? (
                    <div className="space-y-2 p-2"><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /></div>
                  ) : versionsError ? (
                    <p className="p-3 text-xs text-danger">{versionsError}</p>
                  ) : !versions || versions.length === 0 ? (
                    <p className="p-3 text-xs text-ink-muted">No versions yet — press Save to record one.</p>
                  ) : (
                    versions.map((v) => (
                      <div key={v.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-2/60">
                        <span className="rounded bg-violet/15 px-1.5 py-0.5 font-mono text-2xs text-violet-soft">v{v.version}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs">{v.message ?? "Manual save"}</span>
                          <span className="block text-2xs text-ink-muted">{relativeTime(v.created_at)}</span>
                        </span>
                        <Tooltip label="Compare with canvas">
                          <Button variant="ghost" size="icon" className="size-7" onClick={() => setDiffVersion(v)} aria-label={`Compare version ${v.version}`}>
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
          <span className="hidden lg:inline">Publish</span>
        </Button>
        <Button variant="ghost" size="sm" onClick={exportPage} icon={<Download className="size-3.5" />}>
          <span className="hidden lg:inline">Export</span>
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
          <span className="hidden lg:inline">Copilot</span>
        </Button>
        <Button
          variant={codeOpen ? "subtle" : "ghost"}
          size="sm"
          onClick={onToggleCode}
          icon={<Code2 className="size-3.5" />}
          aria-pressed={codeOpen}
        >
          <span className="hidden lg:inline">Code</span>
        </Button>
        <Button variant="primary" size="sm" loading={saving} onClick={onSave} icon={<Save className="size-3.5" />}>
          Save
        </Button>
      </div>

      <ConfirmDialog
        open={confirmRestore !== null}
        onClose={() => setConfirmRestore(null)}
        onConfirm={() => { if (confirmRestore) void restore(confirmRestore); }}
        title={confirmRestore ? `Restore version ${confirmRestore.version}?` : "Restore version?"}
        description="The canvas will be replaced by this version's manifest. Unsaved changes in the current session are discarded."
        confirmLabel="Restore"
        tone="primary"
      />
      <VersionDiffModal version={diffVersion} onClose={() => setDiffVersion(null)} />
      <PublishDialog open={publishOpen} onClose={() => setPublishOpen(false)} onLog={onLog} />
    </header>
  );
}
