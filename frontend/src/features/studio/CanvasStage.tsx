import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Layers, Plus } from "lucide-react";
import { findPage, type BlockType } from "@/lib/manifest";
import { manifestToHtml } from "@/lib/manifestToHtml";
import { useEditor } from "@/stores/editor";
import { useMotion } from "@/design-system/motion";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/primitives";
import { DEVICE_WIDTH, type PushLog } from "./shared";

interface CanvasStageProps {
  frameRef: RefObject<HTMLIFrameElement>;
  onLog: PushLog;
}

const QUICK_ADD: BlockType[] = ["hero", "features", "cta"];

/** Breathing room around the device frame. */
const PAD_X = 30;
const PAD_Y = 26;
/** Height of the desktop browser chrome strip (outside the iframe document). */
const CHROME_H = 30;

const DEVICE_LABEL = { desktop: "Desktop", tablet: "Tablet", mobile: "Mobile" } as const;

export default function CanvasStage({ frameRef, onLog }: CanvasStageProps) {
  const manifest = useEditor((s) => s.manifest);
  const activePageId = useEditor((s) => s.activePageId);
  const selectedId = useEditor((s) => s.selectedId);
  const device = useEditor((s) => s.device);
  const zoom = useEditor((s) => s.zoom);
  const motionKit = useMotion();

  // Bumped when the iframe finishes loading or the canvas bridge reports ready,
  // so we can re-post the current selection into the fresh document.
  const [frameReady, setFrameReady] = useState(0);

  /* The canvas host is measured so the frame can animate between exact pixel
     widths (a percentage cannot be spring-animated). Measured before paint. */
  const hostRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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

  /* ── geometry ───────────────────────────────────────────────────
     The frame is authored in "device pixels" and then scaled by the zoom
     level. The layout box reserves the *visible* size so the canvas never
     grows scrollbars the user did not ask for. */
  const safeZoom = Math.max(zoom, 0.1);
  const bezel = device === "desktop" ? 0 : device === "tablet" ? 16 : 12;
  const chromeH = device === "desktop" ? CHROME_H : 0;
  const stageW = device === "desktop" ? Math.max(320, box.w - PAD_X * 2) : DEVICE_WIDTH[device];
  const visibleH = Math.max(260, box.h - PAD_Y * 2);
  const stageH = Math.max(220, visibleH / safeZoom - chromeH - bezel * 2);
  const shellW = stageW + bezel * 2;
  const shellH = stageH + chromeH + bezel * 2;

  const frame = (
    <div style={{ width: shellW * safeZoom, height: Math.max(shellH * safeZoom, visibleH) }} className="relative">
      <motion.div
        initial={motionKit.still ? false : { opacity: 0, y: 18, filter: "blur(6px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)", width: shellW, scale: safeZoom }}
        transition={{
          width: motionKit.spring,
          scale: motionKit.springSoft,
          default: { duration: motionKit.duration, ease: [0.16, 1, 0.3, 1] },
        }}
        whileHover={motionKit.still ? undefined : { y: -3 }}
        className="relative mx-auto overflow-hidden rounded-[20px] border border-line-strong bg-surface shadow-frame tk-lift"
        style={{ transformOrigin: "top center" }}
      >
        {/* selection halo — a quiet pulse that says "this frame is live" */}
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-[20px]"
          animate={{ opacity: selectedId ? 1 : 0 }}
          transition={{ duration: motionKit.duration }}
          style={{ boxShadow: "0 0 0 1px rgb(var(--tk-primary) / 0.55), 0 0 48px -12px rgb(var(--tk-primary) / 0.6)" }}
        />
        {selectedId ? <div aria-hidden className="tk-sel-breathe pointer-events-none absolute inset-0 rounded-[20px]" /> : null}

        {/* device chrome — painted outside the sandboxed document */}
        {device === "desktop" ? (
          <div className="flex h-[30px] items-center gap-2 border-b border-line bg-surface-2/80 px-3">
            <span className="flex gap-1.5" aria-hidden>
              <span className="size-2.5 rounded-full bg-danger/70" />
              <span className="size-2.5 rounded-full bg-warning/70" />
              <span className="size-2.5 rounded-full bg-success/70" />
            </span>
            <span className="mx-auto flex h-5 min-w-0 max-w-[60%] items-center justify-center rounded-md bg-bg-2/80 px-2 font-mono text-2xs text-ink-muted">
              <span className="truncate">{page?.path ?? "/"}</span>
            </span>
            <span className="w-10" aria-hidden />
          </div>
        ) : null}

        <div style={{ padding: bezel }} className="relative">
          <iframe
            ref={frameRef}
            title="TEKA canvas — interactive page preview"
            sandbox="allow-scripts allow-same-origin"
            srcDoc={srcDoc}
            className="block w-full border-0 bg-white"
            style={{ height: stageH, borderRadius: device === "desktop" ? 0 : 14 }}
            onLoad={() => setFrameReady((k) => k + 1)}
          />
          {device === "mobile" ? (
            <span
              aria-hidden
              className="pointer-events-none absolute left-1/2 h-[14px] w-[84px] -translate-x-1/2 rounded-full bg-black/80"
              style={{ top: 2 }}
            />
          ) : null}
          {device === "tablet" ? (
            <span
              aria-hidden
              className="pointer-events-none absolute left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-black/70"
              style={{ top: bezel / 2 }}
            />
          ) : null}
        </div>
      </motion.div>
    </div>
  );

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <div ref={hostRef} className="tk-canvas-grid relative min-h-0 flex-1 overflow-auto">
        {/* ambient vignette — depth without noise */}
        <div aria-hidden className="tk-canvas-vignette pointer-events-none absolute inset-0" />

        {!manifest || !activePageId ? (
          <div className="relative h-full" />
        ) : page && page.blocks.length === 0 ? (
          <div className="relative grid min-h-full place-items-center px-6">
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
        ) : (
          <div className="relative flex min-h-full items-start justify-center" style={{ padding: `${PAD_Y}px ${PAD_X}px` }}>
            {frame}
          </div>
        )}
      </div>

      {/* device + zoom HUD — pinned to the canvas, never scrolls away */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`${device}-${Math.round(zoom * 100)}`}
          initial={motionKit.still ? false : { opacity: 0, y: 6, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.98 }}
          transition={motionKit.still ? { duration: 0.01 } : { duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full border border-line bg-surface/80 px-3 py-1 font-mono text-2xs text-ink-muted shadow-lux-sm backdrop-blur-md"
          aria-live="polite"
        >
          {DEVICE_LABEL[device]} · {Math.round(zoom * 100)}%
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
