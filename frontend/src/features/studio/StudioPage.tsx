import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { useEditor } from "@/stores/editor";
import { toast } from "@/stores/toast";
import { useHotkey } from "@/hooks";
import { useMotion } from "@/design-system/motion";
import { Button } from "@/components/ui/Button";
import { EmptyState, Skeleton, Spinner } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { errText, makeLog } from "./shared";
import type { PushLog, StudioLogEntry } from "./shared";
import TopBar from "./TopBar";
import LeftPanel from "./LeftPanel";
import CanvasStage from "./CanvasStage";
import Inspector from "./Inspector";
import BottomPanel from "./BottomPanel";
import CodeView from "./CodeView";
import { CopilotPanel } from "./CopilotPanel";
import { AiPanel } from "./AiPanel";
import { StudioPanels } from "./StudioPanels";
import { useT } from "@/i18n";

type LoadStatus = "loading" | "error" | "ready";

/** True when focus sits in a text field — native undo/redo should win there. */
function isTyping(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLElement && el.isContentEditable)
  );
}

export default function StudioPage() {
  const { projectId } = useParams();
  const t = useT();
  const navigate = useNavigate();
  const motionKit = useMotion();

  const [status, setStatus] = useState<LoadStatus>("loading");
  const [errorText, setErrorText] = useState("");
  const [logs, setLogs] = useState<StudioLogEntry[]>(() => [makeLog("TEKA Studio console ready")]);
  const [codeOpen, setCodeOpen] = useState(false);
  const hiddenPanels = useEditor((s) => s.hiddenPanels);
  const editingComponentId = useEditor((s) => s.editingComponentId);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);

  const pushLog = useCallback<PushLog>((text, kind = "info") => {
    setLogs((prev) => [...prev.slice(-199), makeLog(text, kind)]);
  }, []);

  const load = useCallback(async () => {
    if (!projectId) return;
    setStatus("loading");
    try {
      const project = await api.project(projectId);
      useEditor.getState().open(project.id, project.name, project.manifest);
      setStatus("ready");
      pushLog(`opened "${project.name}" — ${project.manifest.pages.length} page(s)`);
    } catch (err) {
      setErrorText(errText(err));
      setStatus("error");
    }
  }, [projectId, pushLog]);

  useEffect(() => { void load(); return () => useEditor.getState().close(); }, [load]);

  const dirty = useEditor((s) => s.dirty);
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  /* autosave — the canvas is written to the project (a PATCH, not a version)
     shortly after the last edit, so work survives a closed tab, a crash or a
     jump to another screen. Versions stay explicit (Save / Ctrl+S). A save
     started for an older snapshot never marks newer edits as saved. */
  const manifestJson = useEditor((s) => (s.manifest ? JSON.stringify(s.manifest) : ""));
  const autosaveTimer = useRef<number | null>(null);
  useEffect(() => {
    if (!dirty || !projectId) return;
    if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    autosaveTimer.current = window.setTimeout(async () => {
      const st = useEditor.getState();
      if (!st.projectId || !st.manifest || !st.dirty) return;
      const snapshot = JSON.stringify(st.manifest);
      useEditor.setState({ saving: true });
      try {
        await api.updateProject(st.projectId, { manifest: st.manifest, autosave: true });
        const current = useEditor.getState();
        useEditor.setState({
          saving: false,
          ...(JSON.stringify(current.manifest) === snapshot ? { dirty: false, lastSavedAt: new Date().toISOString() } : {}),
        });
        useEditor.setState({ saveError: null });
        pushLog("autosave — canvas persisted", "success");
      } catch (err) {
        // the canvas stays dirty and the status bar shows the failure — never a silent loss
        useEditor.setState({ saving: false, saveError: errText(err) });
        pushLog(`autosave failed — ${errText(err)}`, "error");
      }
    }, 1500);
    return () => { if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current); };
  }, [dirty, manifestJson, projectId, pushLog]);

  /* save — shared by button and hotkey through a ref (the hook captures handlers once) */
  const save = useCallback(async () => {
    const st = useEditor.getState();
    if (!st.projectId || !st.manifest) return;
    if (!st.dirty) {
      toast("info", t("studio.nothingToSave"), t("studio.nothingToSaveBody"));
      return;
    }
    setSaving(true);
    try {
      await api.saveVersion(st.projectId, st.manifest, t("studio.manualSave"));
      st.markSaved(new Date().toISOString());
      toast("success", t("studio.versionSaved"), t("studio.versionSavedBody"));
      pushLog("save — new version recorded", "success");
    } catch (err) {
      toast("error", t("studio.saveFailed"), errText(err));
      pushLog(`save failed — ${errText(err)}`, "error");
    } finally {
      setSaving(false);
    }
  }, [pushLog]);
  const saveRef = useRef(save);
  saveRef.current = save;
  useHotkey({ key: "s", meta: true }, () => { void saveRef.current(); });
  useHotkey({ key: "i", meta: true }, () => setCopilotOpen((v) => !v));
  useHotkey({ key: "k", meta: true }, () => setAiOpen((v) => !v));

  /* editing shortcuts — never while the user is typing in a field or the code
     editor (native undo/redo/copy must win there) */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping()) return;
      const ed = useEditor.getState();
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === "d") { e.preventDefault(); ed.duplicateSelected(); return; }
      /* v5 · tree moves: Alt+↑/↓ reorder among siblings, Alt+←/→ move into / out of a container (mirrored in RTL) */
      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight") && ed.selectedId) {
        e.preventDefault(); ed.keyboardMove(ed.selectedId, e.key as "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight"); return;
      }
      if (mod && key === "c") { if (ed.selectedIds.length) { e.preventDefault(); ed.copySelected(); } return; }
      if (mod && key === "v") { e.preventDefault(); ed.paste(); return; }
      if (mod && key === "a") { e.preventDefault(); ed.selectAll(); return; }
      if (!mod && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); ed.removeSelected(); return; }
      if (!mod && e.key === "Escape") { ed.select(null); return; }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* undo / redo — redo must be registered before undo: the undo combo also
     matches Shift variants, so a flag suppresses the duplicate firing. */
  const redoHandled = useRef(false);
  useHotkey({ key: "z", meta: true, shift: true }, () => {
    if (isTyping()) return;
    redoHandled.current = true;
    useEditor.getState().redo();
    pushLog("redo");
  });
  useHotkey({ key: "z", meta: true }, () => {
    if (redoHandled.current) {
      redoHandled.current = false;
      return;
    }
    if (isTyping()) return;
    useEditor.getState().undo();
    pushLog("undo");
  });

  if (status === "loading") {
    /* Studio-shaped skeleton — the chrome appears immediately, the canvas
       shimmer says "we are loading your project" without a bare spinner. */
    return (
      <motion.div
        className="flex h-full min-h-0 flex-col"
        initial="hidden"
        animate="show"
        variants={motionKit.variants.fade}
        aria-busy="true"
        aria-live="polite"
      >
        <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-surface/60 px-3">
          <Skeleton className="size-8 rounded-lg" />
          <Skeleton className="h-3 w-40" />
          <div className="mx-auto flex items-center gap-2">
            <Skeleton className="h-8 w-32 rounded-lg" />
            <Skeleton className="h-8 w-16 rounded-lg" />
          </div>
          <div className="ms-auto flex items-center gap-2">
            <Skeleton className="h-8 w-20 rounded-lg" />
            <Skeleton className="h-8 w-24 rounded-lg" />
          </div>
        </div>
        <div className="flex min-h-0 flex-1">
          <div className="flex w-64 shrink-0 flex-col gap-2 border-e border-line bg-bg-2/40 p-3">
            <Skeleton className="h-7 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-2/3" />
          </div>
          <div className="tk-canvas-grid relative flex min-w-0 flex-1 items-center justify-center overflow-hidden">
            <Skeleton className="h-[62%] w-[78%] rounded-xl shadow-frame" />
          </div>
          <div className="flex w-72 shrink-0 flex-col gap-3 border-s border-line bg-bg-2/40 p-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        </div>
        <div className="flex h-10 shrink-0 items-center gap-2 border-t border-line bg-bg-2/60 px-3">
          <Skeleton className="h-6 w-20" />
          <span className="flex items-center gap-2 text-2xs text-ink-muted">
            <Spinner className="size-3" /> {t("common.loadingWorkspace")}
          </span>
        </div>
      </motion.div>
    );
  }

  if (status === "error") {
    return (
      <div className="grid h-full place-items-center px-6">
        <motion.div
          initial="hidden"
          animate="show"
          variants={motionKit.variants.rise}
          transition={motionKit.spring}
          className="max-w-md"
        >
          <EmptyState
            icon={<AlertTriangle className="size-5" />}
            title={t("studio.couldNotOpen")}
            description={errorText || t("studio.couldNotOpenBody")}
            action={
              <div className="flex gap-2">
                <Button variant="outline" icon={<RefreshCw className="size-3.5" />} onClick={() => void load()}>
                  {t("common.retry")}
                </Button>
                <Button variant="ghost" onClick={() => navigate("/app")}>{t("error.backToDashboard")}</Button>
              </div>
            }
          />
        </motion.div>
      </div>
    );
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <TopBar
        frameRef={frameRef}
        codeOpen={codeOpen}
        onToggleCode={() => setCodeOpen((v) => !v)}
        copilotOpen={copilotOpen}
        onToggleCopilot={() => setCopilotOpen((v) => !v)}
        aiOpen={aiOpen}
        onToggleAi={() => setAiOpen((v) => !v)}
        onLog={pushLog}
        saving={saving}
        onSave={() => { void saveRef.current(); }}
      />
      {editingComponentId ? (
        <div role="status" className="flex h-8 shrink-0 items-center gap-2 border-b border-violet/40 bg-violet/10 px-3 text-xs text-ink">
          <span className="min-w-0 flex-1 truncate">{t("studio.components.editing", { name: useEditor.getState().manifest?.components?.find((c) => c.id === editingComponentId)?.name ?? "" })}</span>
          <Button variant="outline" size="sm" className="h-6 shrink-0 text-2xs" onClick={() => useEditor.getState().setEditingComponent(null)}>{t("studio.components.doneEditing")}</Button>
        </div>
      ) : null}
      <motion.div
        className="min-h-0 flex-1"
        initial="hidden"
        animate="show"
        variants={motionKit.variants.fade}
      >
        <StudioPanels
          left={<LeftPanel onLog={pushLog} />}
          /* Both views stay mounted and only one is visible: switching to the
             code view neither reloads the canvas iframe nor discards unsynced code. */
          center={
            <>
              <div className={cn("flex min-h-0 flex-1 flex-col", codeOpen && "hidden")}>
                <CanvasStage frameRef={frameRef} onLog={pushLog} />
              </div>
              <div className={cn("flex min-h-0 flex-1 flex-col", !codeOpen && "hidden")}>
                <CodeView onLog={pushLog} />
              </div>
            </>
          }
          right={<Inspector onLog={pushLog} />}
        />
      </motion.div>
      {hiddenPanels.includes("bottom") ? null : <BottomPanel logs={logs} frameRef={frameRef} onLog={pushLog} />}
      <CopilotPanel open={copilotOpen} onClose={() => setCopilotOpen(false)} onLog={pushLog} />
      <AiPanel open={aiOpen} onClose={() => setAiOpen(false)} onLog={pushLog} />
    </div>
  );
}
