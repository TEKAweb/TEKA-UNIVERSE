import { useEffect, useMemo, useState, type CSSProperties, type RefObject } from "react";
import { Layers, Plus } from "lucide-react";
import { findPage, type BlockType } from "@/lib/manifest";
import { manifestToHtml } from "@/lib/manifestToHtml";
import { useEditor } from "@/stores/editor";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/primitives";
import { DEVICE_WIDTH, type PushLog } from "./shared";

interface CanvasStageProps {
  frameRef: RefObject<HTMLIFrameElement>;
  onLog: PushLog;
}

/** Subtle drafting-board grid behind the device frame. */
const CANVAS_BG: CSSProperties = {
  backgroundColor: "rgb(var(--tk-bg-2))",
  backgroundImage:
    "linear-gradient(rgb(var(--tk-line)) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--tk-line)) 1px, transparent 1px)",
  backgroundSize: "22px 22px",
};

const QUICK_ADD: BlockType[] = ["hero", "features", "cta"];

export default function CanvasStage({ frameRef, onLog }: CanvasStageProps) {
  const manifest = useEditor((s) => s.manifest);
  const activePageId = useEditor((s) => s.activePageId);
  const selectedId = useEditor((s) => s.selectedId);
  const device = useEditor((s) => s.device);
  const zoom = useEditor((s) => s.zoom);

  // Bumped when the iframe finishes loading or the canvas bridge reports ready,
  // so we can re-post the current selection into the fresh document.
  const [frameReady, setFrameReady] = useState(0);

  const page = useMemo(
    () => (manifest && activePageId ? findPage(manifest, activePageId) : undefined),
    [manifest, activePageId],
  );

  const srcDoc = useMemo(() => {
    if (!manifest || !activePageId) return "";
    return manifestToHtml(manifest, activePageId, { mode: "interactive", selectedId });
  }, [manifest, activePageId, selectedId]);

  /* Canvas bridge — inbound events from the iframe (source === "teka-canvas").
     Text edits are coalesced per block for 250ms so burst edits produce one
     manifest commit instead of one per field. */
  useEffect(() => {
    const pending = new Map<string, Record<string, unknown>>();
    let timer: number | null = null;
    const flush = () => {
      timer = null;
      const ed = useEditor.getState();
      pending.forEach((patch, id) => ed.updateProps(id, patch));
      pending.clear();
    };
    const onMessage = (e: MessageEvent) => {
      const data = e.data as {
        source?: string;
        type?: string;
        id?: string | null;
        field?: string;
        value?: string;
        fromId?: string;
        toId?: string;
        position?: "before" | "after";
      } | null;
      if (!data || data.source !== "teka-canvas") return;
      const ed = useEditor.getState();
      if (data.type === "ready") {
        setFrameReady((k) => k + 1);
        return;
      }
      if (data.type === "select") {
        ed.select(typeof data.id === "string" ? data.id : null);
        return;
      }
      if (data.type === "text-edit") {
        if (!data.id || !data.field) return;
        const patch = pending.get(data.id) ?? {};
        patch[data.field] = data.value ?? "";
        pending.set(data.id, patch);
        if (timer === null) timer = window.setTimeout(flush, 250);
        return;
      }
      if (data.type === "reorder" && data.fromId && data.toId && (data.position === "before" || data.position === "after")) {
        ed.moveBlock(data.fromId, data.toId, data.position);
        onLog(`reorder block ${data.fromId.slice(-4)} ${data.position} ${data.toId.slice(-4)}`);
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [onLog]);

  /* Mirror the store selection into the iframe (after load + on every change). */
  useEffect(() => {
    if (!selectedId || frameReady === 0) return;
    frameRef.current?.contentWindow?.postMessage({ type: "teka-select", id: selectedId }, "*");
  }, [selectedId, frameReady, frameRef]);

  if (!manifest || !activePageId) return <div className="min-h-0 flex-1" style={CANVAS_BG} />;

  if (page && page.blocks.length === 0) {
    return (
      <div className="grid min-h-0 flex-1 place-items-center" style={CANVAS_BG}>
        <EmptyState
          icon={<Layers className="size-5" />}
          title="No blocks yet"
          description="This page is empty. Drop in a hero, some features or a call to action to start shaping it."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {QUICK_ADD.map((type) => (
                <Button key={type} variant="outline" size="sm" icon={<Plus className="size-3.5" />} onClick={() => useEditor.getState().addBlock(type)}>
                  {type}
                </Button>
              ))}
            </div>
          }
        />
      </div>
    );
  }

  const frameWidth = device === "desktop" ? "100%" : DEVICE_WIDTH[device];

  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-auto" style={CANVAS_BG}>
      <div className="mx-auto flex h-full max-w-full justify-center px-6 py-5">
        <div
          style={{
            width: frameWidth,
            maxWidth: DEVICE_WIDTH.desktop,
            height: `${100 / Math.max(zoom, 0.1)}%`,
            transform: `scale(${zoom})`,
            transformOrigin: "top center",
          }}
        >
          <iframe
            ref={frameRef}
            title="TEKA canvas — interactive page preview"
            sandbox="allow-scripts allow-same-origin"
            srcDoc={srcDoc}
            className="h-full w-full rounded-xl border border-line shadow-e3"
            onLoad={() => setFrameReady((k) => k + 1)}
          />
        </div>
      </div>
    </div>
  );
}
