import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Copy, Eye, EyeOff, IndentDecrease, IndentIncrease, Layers, Lock, Plus, Trash2, Unlock, ArrowDownToLine, ArrowUpToLine, CopyPlus, Maximize2 } from "lucide-react";
import { blockMeta, findPage, flattenPage, type Block, type BlockType } from "@/lib/manifest";
import { renderPage, instanceNodeId } from "@/lib/manifestToHtml";
import { resolveNodeRef } from "@/lib/tree";
import { DEVICE_WIDTH, useEditor, type DeviceKind } from "@/stores/editor";
import { useMotion } from "@/design-system/motion";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/primitives";
import { useT, formatNumber, getLocale } from "@/i18n";
import { cn } from "@/lib/utils";
import type { PushLog } from "./shared";

interface CanvasStageProps {
  frameRef: RefObject<HTMLIFrameElement>;
  onLog: PushLog;
}

const QUICK_ADD: BlockType[] = ["hero", "features", "cta"];

/** Localized block label from the block library (Persian label under Persian UI). */
function blockLabel(type: BlockType): string {
  const meta = blockMeta(type);
  if (!meta) return type;
  return getLocale() === "fa" ? meta.labelFa : meta.label;
}

/** Breathing room around the device frame. */
const PAD_X = 30;
const PAD_Y = 26;
/** Height of the desktop browser chrome strip (outside the iframe document). */
const CHROME_H = 30;

const ZOOM_MIN = 0.25;
const ZOOM_MAX = 2;

interface CtxMenu { id: string | null; x: number; y: number }

export default function CanvasStage({ frameRef, onLog }: CanvasStageProps) {
  const t = useT();
  const manifest = useEditor((s) => s.manifest);
  const activePageId = useEditor((s) => s.activePageId);
  const selectedId = useEditor((s) => s.selectedId);
  const selectedIds = useEditor((s) => s.selectedIds);
  const device = useEditor((s) => s.device);
  const customWidth = useEditor((s) => s.customWidth);
  const zoom = useEditor((s) => s.zoom);
  const tool = useEditor((s) => s.tool);
  const showGrid = useEditor((s) => s.showGrid);
  const revealRequest = useEditor((s) => s.revealRequest);
  const motionKit = useMotion();

  const [frameReady, setFrameReady] = useState(0);
  const [ctx, setCtx] = useState<CtxMenu | null>(null);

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

  const editingComponentId = useEditor((s) => s.editingComponentId);

  /* The canvas shows the active page, or — while a component definition is
     being edited — the definition root as a one-node document. */
  const page = useMemo(() => {
    if (!manifest) return undefined;
    if (editingComponentId) {
      const def = manifest.components?.find((c) => c.id === editingComponentId);
      return def ? { id: `component:${def.id}`, name: def.name, path: "", blocks: [def.root] } : undefined;
    }
    return activePageId ? findPage(manifest, activePageId) : undefined;
  }, [manifest, activePageId, editingComponentId]);

  const srcDoc = useMemo(() => {
    if (!manifest || !page) return "";
    return renderPage(page, manifest, { mode: "interactive", selectedId, selectedIds });
  }, [manifest, page, selectedId, selectedIds]);

  /* breadcrumb of the selection: root → … → node (instance nodes show their component) */
  const crumbs = useMemo(() => {
    if (!manifest || !selectedId) return [];
    const ref = resolveNodeRef(manifest, selectedId);
    if (!ref) return [];
    const label = (b: Block) => b.name || blockLabel(b.type);
    if (ref.kind === "instance-node") return [{ id: ref.instance.id, label: label(ref.instance) }, ...ref.defAncestors.map((a) => ({ id: instanceNodeId(ref.instance.id, a.id), label: label(a) })), { id: selectedId, label: label(ref.defNode) }];
    return [...ref.ancestors, ref.node].map((b) => ({ id: b.id, label: label(b) }));
  }, [manifest, selectedId]);

  /* Canvas bridge — inbound events from the iframe (source === "teka-canvas"). */
  useEffect(() => {
    const pending = new Map<string, Record<string, unknown>>();
    let timer: number | null = null;
    let gesture = false;
    const flush = () => {
      timer = null;
      const ed = useEditor.getState();
      pending.forEach((patch, id) => ed.updateProps(id, patch));
      pending.clear();
    };
    const onMessage = (e: MessageEvent) => {
      const data = e.data as {
        source?: string; type?: string; id?: string | null; field?: string; value?: string;
        fromId?: string; toId?: string; position?: "before" | "after";
        additive?: boolean; x?: number; y?: number; prop?: "maxWidth" | "paddingY";
      } | null;
      if (!data || data.source !== "teka-canvas") return;
      const ed = useEditor.getState();
      if (data.type === "ready") { setFrameReady((k) => k + 1); return; }
      if (data.type === "select") { ed.select(typeof data.id === "string" ? data.id : null, { additive: data.additive }); return; }
      if (data.type === "text-edit") {
        if (!data.id || !data.field) return;
        // Text edits are coalesced per block for 250ms so burst edits produce
        // one manifest commit instead of one per field.
        const patch = pending.get(data.id) ?? {};
        patch[data.field] = data.value ?? "";
        pending.set(data.id, patch);
        if (timer === null) timer = window.setTimeout(flush, 250);
        return;
      }
      if (data.type === "reorder" && data.fromId && data.toId && (data.position === "before" || data.position === "after")) {
        ed.moveBlock(data.fromId, data.toId, data.position);
        onLog(`reorder block ${data.fromId.slice(-4)} ${data.position} ${data.toId.slice(-4)}`);
        return;
      }
      if (data.type === "context") {
        // iframe client coords → host coords (the menu lives in the parent document)
        const frame = frameRef.current?.getBoundingClientRect();
        const host = hostRef.current?.getBoundingClientRect();
        const dx = (frame?.left ?? 0) - (host?.left ?? 0) + (hostRef.current?.scrollLeft ?? 0);
        const dy = (frame?.top ?? 0) - (host?.top ?? 0) + (hostRef.current?.scrollTop ?? 0);
        setCtx({ id: data.id ?? null, x: dx + (data.x ?? 0) * zoom, y: dy + (data.y ?? 0) * zoom });
        return;
      }
      if ((data.type === "resize" || data.type === "resize-end") && data.id && data.prop && typeof data.value === "number") {
        if (data.type === "resize") {
          // one history entry per drag: live updates go through the gesture API
          if (!gesture) { gesture = true; ed.beginGesture(); }
          const value = data.value;
          ed.applyGesture((m) => {
            const b = m.pages.flatMap((p) => p.blocks).find((x) => x.id === data.id);
            if (b) b.styles = { ...b.styles, [data.prop!]: value };
          });
        } else {
          gesture = false;
          ed.endGesture(t(data.prop === "maxWidth" ? "studio.history.resizeWidth" : "studio.history.resizePadding"));
          onLog(`resize ${data.id.slice(-4)} ${data.prop} → ${data.value}`);
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => { window.removeEventListener("message", onMessage); if (timer !== null) window.clearTimeout(timer); };
  }, [onLog, frameRef, zoom, t]);

  /* Mirror the store selection into the iframe (after load + on every change). */
  useEffect(() => {
    if (frameReady === 0) return;
    frameRef.current?.contentWindow?.postMessage({ type: "teka-select-ids", ids: selectedIds, primary: selectedId }, "*");
  }, [selectedIds, selectedId, frameReady, frameRef]);

  useEffect(() => {
    frameRef.current?.contentWindow?.postMessage({ type: "teka-tool", tool }, "*");
  }, [tool, frameReady, frameRef]);

  useEffect(() => {
    if (!revealRequest) return;
    frameRef.current?.contentWindow?.postMessage({ type: "teka-reveal", id: revealRequest.id }, "*");
    const frame = frameRef.current?.getBoundingClientRect();
    const host = hostRef.current;
    if (frame && host) host.scrollTo({ top: (frame.top - host.getBoundingClientRect().top) * zoom + host.scrollTop - 80, behavior: "smooth" });
  }, [revealRequest, frameRef, zoom]);

  useEffect(() => {
    if (!ctx) return;
    const close = () => setCtx(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("click", close); window.removeEventListener("keydown", onKey); };
  }, [ctx]);

  /* ── geometry ───────────────────────────────────────────────────
     The frame is authored in "device pixels" and then scaled by the zoom
     level. The layout box reserves the *visible* size so the canvas never
     grows scrollbars the user did not ask for. */
  const safeZoom = Math.max(zoom, 0.1);
  const available = Math.max(320, box.w - PAD_X * 2);
  const stageW =
    device === "desktop" ? available
      : device === "laptop" ? Math.min(DEVICE_WIDTH.laptop, available)
        : device === "custom" ? Math.min(customWidth, available)
          : DEVICE_WIDTH[device];
  const bezel = device === "desktop" ? 0 : device === "tablet" ? 16 : 12;
  const chromeH = device === "desktop" ? CHROME_H : 0;
  const visibleH = Math.max(260, box.h - PAD_Y * 2);
  const stageH = Math.max(220, visibleH / safeZoom - chromeH - bezel * 2);
  const shellW = stageW + bezel * 2;
  const shellH = stageH + chromeH + bezel * 2;

  /** Zoom that shows the whole device frame inside the canvas host. */
  const fitToScreen = () => {
    const z = Math.min((box.w - PAD_X * 2) / shellW, (box.h - PAD_Y * 2) / shellH, ZOOM_MAX);
    useEditor.getState().setZoom(Math.max(ZOOM_MIN, Math.round(z * 100) / 100));
  };

  /* Hand tool: a transparent overlay over the frame turns drags into scrolling of the host. */
  const panRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const handOverlay = tool === "hand" ? (
    <div
      className="absolute inset-0 z-20 cursor-grab active:cursor-grabbing"
      data-hand-tool
      onPointerDown={(e) => {
        const host = hostRef.current;
        if (!host) return;
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        panRef.current = { x: e.clientX, y: e.clientY, left: host.scrollLeft, top: host.scrollTop };
      }}
      onPointerMove={(e) => {
        const p = panRef.current;
        const host = hostRef.current;
        if (!p || !host) return;
        host.scrollLeft = p.left - (e.clientX - p.x);
        host.scrollTop = p.top - (e.clientY - p.y);
      }}
      onPointerUp={() => { panRef.current = null; }}
    />
  ) : null;

  const ctxBlock = ctx?.id ? manifest?.pages.flatMap((p) => p.blocks).find((b) => b.id === ctx.id) : undefined;
  const ctxItems: { label: string; icon: React.ReactNode; danger?: boolean; onSelect: () => void }[] = ctx ? [
    { label: t("project.duplicate"), icon: <CopyPlus className="size-3.5" />, onSelect: () => ctx.id && useEditor.getState().duplicateBlock(ctx.id) },
    { label: t("studio.copy"), icon: <Copy className="size-3.5" />, onSelect: () => ctx.id && useEditor.getState().select(ctx.id) && useEditor.getState().copySelected() },
    { label: t("studio.bringForward"), icon: <ArrowUpToLine className="size-3.5" />, onSelect: () => ctx.id && useEditor.getState().nudgeBlock(ctx.id, -1) },
    { label: t("studio.sendBackward"), icon: <ArrowDownToLine className="size-3.5" />, onSelect: () => ctx.id && useEditor.getState().nudgeBlock(ctx.id, 1) },
    { label: t("studio.moveInto"), icon: <IndentIncrease className="size-3.5" />, onSelect: () => ctx.id && useEditor.getState().keyboardMove(ctx.id, useEditor.getState().manifest?.theme.dir === "rtl" ? "ArrowRight" : "ArrowLeft") },
    { label: t("studio.moveOut"), icon: <IndentDecrease className="size-3.5" />, onSelect: () => ctx.id && useEditor.getState().keyboardMove(ctx.id, useEditor.getState().manifest?.theme.dir === "rtl" ? "ArrowLeft" : "ArrowRight") },
    ...(ctxBlock ? [{
      label: ctxBlock.locked ? t("studio.unlock") : t("studio.lock"),
      icon: ctxBlock.locked ? <Unlock className="size-3.5" /> : <Lock className="size-3.5" />,
      onSelect: () => useEditor.getState().setBlockMeta(ctx.id!, { locked: !ctxBlock.locked }),
    }, {
      label: ctxBlock.hidden ? t("studio.show") : t("studio.hide"),
      icon: ctxBlock.hidden ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />,
      onSelect: () => useEditor.getState().setBlockMeta(ctx.id!, { hidden: !ctxBlock.hidden }),
    }, {
      label: t("project.delete"), icon: <Trash2 className="size-3.5" />, danger: true,
      onSelect: () => ctxBlock.locked ? undefined : useEditor.getState().removeBlock(ctx.id!),
    }] : []),
  ] : [];

  const deviceLabel = device === "custom" ? `${t("studio.device.custom")} · ${formatNumber(stageW)}` : t(`studio.device.${device}` as "studio.device.desktop");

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
        {selectedId ? <div aria-hidden className="tk-sel-breathe pointer-events-none absolute inset-0 rounded-[20px]" /> : null}

        {device === "desktop" ? (
          <div className="flex h-[30px] items-center gap-2 border-b border-line bg-surface-2/80 px-3">
            <span className="flex gap-1.5" aria-hidden>
              <span className="size-2.5 rounded-full bg-danger/70" />
              <span className="size-2.5 rounded-full bg-warning/70" />
              <span className="size-2.5 rounded-full bg-success/70" />
            </span>
            <span className="mx-auto flex h-5 min-w-0 max-w-[60%] items-center justify-center rounded-md bg-bg-2/80 px-2 font-mono text-2xs text-ink-muted">
              <span className="truncate" dir="ltr">{page?.path ?? "/"}</span>
            </span>
            <span className="w-10" aria-hidden />
          </div>
        ) : null}

        <div style={{ padding: bezel }} className="relative">
          <iframe
            ref={frameRef}
            title={t("studio.canvasTitle")}
            sandbox="allow-scripts allow-same-origin"
            srcDoc={srcDoc}
            className="block w-full border-0 bg-white"
            style={{ height: stageH, borderRadius: device === "desktop" ? 0 : 14 }}
            onLoad={() => setFrameReady((k) => k + 1)}
          />
          {handOverlay}
          {device === "mobile" ? (
            <span aria-hidden className="pointer-events-none absolute left-1/2 h-[14px] w-[84px] -translate-x-1/2 rounded-full bg-black/80" style={{ top: 2 }} />
          ) : null}
          {device === "tablet" ? (
            <span aria-hidden className="pointer-events-none absolute left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-black/70" style={{ top: bezel / 2 }} />
          ) : null}
        </div>
      </motion.div>
    </div>
  );

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      {/* breadcrumb — always mirrors the current selection */}
      <div className="flex h-7 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-line/60 px-2 text-2xs text-ink-muted" aria-label={t("studio.breadcrumb")} role="navigation">
        <span className="shrink-0">{editingComponentId ? t("studio.tab.components") : (page?.name ?? "")}</span>
        {crumbs.map((c, i) => (
          <span key={c.id} className="flex shrink-0 items-center gap-0.5">
            <span aria-hidden className="opacity-50">/</span>
            {i === crumbs.length - 1
              ? <span className="max-w-[10rem] truncate text-ink">{c.label}</span>
              : <button type="button" onClick={() => useEditor.getState().select(c.id)} className="max-w-[10rem] truncate rounded px-1 hover:bg-surface-2 hover:text-ink">{c.label}</button>}
          </span>
        ))}
      </div>
      <div ref={hostRef} className={cn("relative min-h-0 flex-1 overflow-auto", showGrid && "tk-canvas-grid")}>
        <div aria-hidden className="tk-canvas-vignette pointer-events-none absolute inset-0" />

        {!manifest ? (
          <div className="relative h-full" />
        ) : !activePageId ? (
          <div className="relative grid min-h-full place-items-center px-6">
            <EmptyState
              icon={<Layers className="size-5" />}
              title={t("studio.noPages")}
              description={t("studio.noPagesBody")}
              action={
                <Button variant="primary" size="sm" icon={<Plus className="size-3.5" />} onClick={() => useEditor.getState().togglePanel("left", true)}>
                  {t("studio.newPage")}
                </Button>
              }
            />
          </div>
        ) : page && flattenPage(page).length === 0 ? (
          <div className="relative grid min-h-full place-items-center px-6">
            <EmptyState
              icon={<Layers className="size-5" />}
              title={t("studio.noBlocks")}
              description={t("studio.emptyPageBody")}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {QUICK_ADD.map((type) => (
                    <Button key={type} variant="outline" size="sm" icon={<Plus className="size-3.5" />} onClick={() => useEditor.getState().addBlock(type)}>
                      {blockLabel(type)}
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

        {ctx ? (
          <div
            role="menu"
            aria-label={t("studio.contextMenu")}
            className="absolute z-30 min-w-44 overflow-hidden rounded-xl border border-line bg-surface p-1 shadow-e3 animate-scale-in"
            style={{ left: ctx.x, top: ctx.y }}
            onClick={(e) => e.stopPropagation()}
          >
            {ctxItems.map((item) => (
              <button
                key={item.label}
                role="menuitem"
                onClick={() => { item.onSelect(); setCtx(null); }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs transition-colors hover:bg-surface-2",
                  item.danger ? "text-danger" : "text-ink",
                )}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* device + zoom HUD — pinned to the canvas, never scrolls away */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`${device}-${Math.round(zoom * 100)}`}
          initial={motionKit.still ? false : { opacity: 0, y: 6, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.98 }}
          transition={motionKit.still ? { duration: 0.01 } : { duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-line bg-surface/80 px-3 py-1 font-mono text-2xs text-ink-muted shadow-lux-sm backdrop-blur-md"
          aria-live="polite"
        >
          <span>{deviceLabel} · {formatNumber(Math.round(zoom * 100))}%</span>
          <button type="button" onClick={fitToScreen} className="rounded-full p-0.5 text-ink-muted transition-colors hover:text-ink" aria-label={t("studio.fitToScreen")} title={t("studio.fitToScreen")}>
            <Maximize2 className="size-3.5" />
          </button>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export type { DeviceKind };
