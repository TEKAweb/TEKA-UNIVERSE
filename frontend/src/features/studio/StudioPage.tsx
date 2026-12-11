import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { useEditor } from "@/stores/editor";
import { toast } from "@/stores/toast";
import { useHotkey } from "@/hooks";
import { Button } from "@/components/ui/Button";
import { EmptyState, Spinner } from "@/components/ui/primitives";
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
  const navigate = useNavigate();

  const [status, setStatus] = useState<LoadStatus>("loading");
  const [errorText, setErrorText] = useState("");
  const [logs, setLogs] = useState<StudioLogEntry[]>(() => [makeLog("TEKA Studio console ready")]);
  const [codeOpen, setCodeOpen] = useState(false);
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

  /* save — shared by button and hotkey through a ref (the hook captures handlers once) */
  const save = useCallback(async () => {
    const st = useEditor.getState();
    if (!st.projectId || !st.manifest) return;
    if (!st.dirty) {
      toast("info", "Nothing to save", "The canvas matches the last saved version.");
      return;
    }
    setSaving(true);
    try {
      await api.saveVersion(st.projectId, st.manifest, "Manual save");
      st.markSaved(new Date().toISOString());
      toast("success", "Version saved", "Restore it anytime from History.");
      pushLog("save — new version recorded", "success");
    } catch (err) {
      toast("error", "Save failed", errText(err));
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
    return (
      <div className="grid h-full place-items-center">
        <div className="flex items-center gap-3 text-sm text-ink-muted">
          <Spinner />
          Loading project…
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="grid h-full place-items-center">
        <EmptyState
          icon={<AlertTriangle className="size-5" />}
          title="Could not open project"
          description={errorText || "The project is unavailable right now."}
          action={
            <div className="flex gap-2">
              <Button variant="outline" icon={<RefreshCw className="size-3.5" />} onClick={() => void load()}>
                Try again
              </Button>
              <Button variant="ghost" onClick={() => navigate("/app")}>Back to dashboard</Button>
            </div>
          }
        />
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
      <div className="flex min-h-0 flex-1">
        <LeftPanel onLog={pushLog} />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {codeOpen ? <CodeView onLog={pushLog} /> : <CanvasStage frameRef={frameRef} onLog={pushLog} />}
        </div>
        <Inspector onLog={pushLog} />
      </div>
      <BottomPanel logs={logs} frameRef={frameRef} onLog={pushLog} />
      <CopilotPanel open={copilotOpen} onClose={() => setCopilotOpen(false)} onLog={pushLog} />
      <AiPanel open={aiOpen} onClose={() => setAiOpen(false)} onLog={pushLog} />
    </div>
  );
}
