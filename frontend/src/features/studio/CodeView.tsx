import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ClipboardCopy, Download, RefreshCw, Save } from "lucide-react";
import { findPage } from "@/lib/manifest";
import { manifestToHtml } from "@/lib/manifestToHtml";
import { useEditor } from "@/stores/editor";
import { toast } from "@/stores/toast";
import { download } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Skeleton, Spinner } from "@/components/ui/primitives";
import { useT } from "@/i18n";
import { errText, type PushLog } from "./shared";

const Editor = lazy(() => import("@monaco-editor/react"));

/** Decides what the editor should show when the canvas re-renders underneath it.
 *  The user's unsynced text is never replaced: a fresh render is only adopted
 *  when the editor still holds the previous render verbatim. */
export function nextCodeState(prev: { code: string; seeded: string }, nextHtml: string): { code: string; seeded: string; stale: boolean } {
  if (prev.code === prev.seeded) return { code: nextHtml, seeded: nextHtml, stale: false };
  return prev.seeded === nextHtml ? { ...prev, stale: false } : { ...prev, stale: true };
}

export default function CodeView({ onLog }: { onLog: PushLog }) {
  const t = useT();
  const manifest = useEditor((s) => s.manifest);
  const activePageId = useEditor((s) => s.activePageId);

  const staticHtml = useMemo(() => {
    if (!manifest || !activePageId) return "";
    return manifestToHtml(manifest, activePageId, { mode: "static" });
  }, [manifest, activePageId]);

  const [code, setCode] = useState(staticHtml);
  /** The render the editor was last seeded from — `code === seeded` means "no unsynced edits". */
  const seededRef = useRef(staticHtml);
  /** The canvas changed while the editor held unsynced text (offer a reload, never force it). */
  const [stale, setStale] = useState(false);

  useEffect(() => {
    const next = nextCodeState({ code, seeded: seededRef.current }, staticHtml);
    seededRef.current = next.seeded;
    // `code` is intentionally not a dependency: only a new render triggers this
    if (next.code !== code) setCode(next.code);
    setStale(next.stale);
  }, [staticHtml]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = code !== seededRef.current;

  /* Unsynced code is the only work that lives outside the manifest — warn before the tab closes. */
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);

  const reloadFromCanvas = () => {
    seededRef.current = staticHtml;
    setCode(staticHtml);
    setStale(false);
    toast("info", t("studio.code.reloaded"), t("studio.code.reloadedBody"));
  };

  const page = manifest && activePageId ? findPage(manifest, activePageId) : undefined;

  /* Round-trip: read text edits from the code, apply them to manifest blocks.
     Honest scope — structure stays manifest-driven in v0.1. Block identity is
     resolved in three ways because the static renderer does not stamp
     data-teka-id: explicit data-teka-id (interactive HTML), the .anim-<id>
     class emitted for animated blocks, and — when the element count still
     matches the manifest — positional mapping of body children. */
  const syncFromCode = () => {
    const st = useEditor.getState();
    if (!st.manifest || !st.activePageId) return;
    const targetPage = findPage(st.manifest, st.activePageId);
    if (!targetPage) return;

    const doc = new DOMParser().parseFromString(code, "text/html");
    const bodyChildren = Array.from(doc.body.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el.tagName !== "SCRIPT" && el.tagName !== "STYLE",
    );
    const positional = bodyChildren.length === targetPage.blocks.length ? bodyChildren : null;
    /* Structural edits (added / removed / reordered elements) are not re-imported —
       the manifest only takes text. In that case the editor keeps the user's code
       (marked as unsynced) instead of being replaced by the canonical render. */
    const structural = bodyChildren.length !== targetPage.blocks.length;

    let edits = 0;
    let touched = 0;
    let missing = 0;
    targetPage.blocks.forEach((b, index) => {
      const el =
        doc.body.querySelector<HTMLElement>(`[data-teka-id="${b.id}"]`) ??
        doc.body.querySelector<HTMLElement>(`.anim-${b.id}`) ??
        positional?.[index] ??
        null;
      if (!el) {
        missing += 1;
        return;
      }
      const patch: Record<string, string> = {};
      el.querySelectorAll("[data-teka-text]").forEach((node) => {
        const field = node.getAttribute("data-teka-text");
        if (!field) return;
        patch[field] = (node.textContent ?? "").trim();
      });
      const keys = Object.keys(patch);
      if (keys.length > 0) {
        st.updateProps(b.id, patch); // one commit per block, not per field
        edits += keys.length;
        touched += 1;
      }
    });

    if (missing > 0) {
      toast("info", t("studio.code.blocksRemoved", { count: missing }), t("studio.code.structuralNote"));
      onLog(`code sync — ${missing} block(s) missing in HTML, manifest kept`, "warn");
    }
    if (!structural && missing === 0) {
      seededRef.current = code;
      setStale(false);
    }
    toast(
      edits > 0 ? "success" : "info",
      `Synced ${edits} text edit${edits === 1 ? "" : "s"} from code`,
      touched > 0 ? `${touched} block${touched === 1 ? "" : "s"} updated in the manifest.` : undefined,
    );
    onLog(`code sync — ${edits} text edit(s) across ${touched} block(s)`, edits > 0 ? "success" : "info");
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      toast("success", t("studio.code.copied"), t("studio.code.copiedBody"));
    } catch (err) {
      toast("error", t("studio.code.clipboardFailed"), `${errText(err)} — ${t("studio.code.useDownload")}`);
    }
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col bg-bg">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line px-3">
        <span className="font-mono text-2xs text-ink-muted">index.html</span>
        <span className="text-2xs text-ink-muted/70">{t("studio.code.staticRender")} · {page?.name ?? t("studio.code.page")}</span>
        {dirty ? <span className="rounded-full bg-warning/15 px-2 py-0.5 text-2xs text-warning">{t("studio.code.unsynced")}</span> : null}
        <div className="ms-auto flex items-center gap-1.5">
          <Button variant="primary" size="sm" icon={<Save className="size-3.5" />} onClick={syncFromCode} disabled={!dirty}>
            {t("studio.code.save")}
          </Button>
          <Button variant="outline" size="sm" icon={<ClipboardCopy className="size-3.5" />} onClick={() => void copy()}>
            {t("common.copy")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<Download className="size-3.5" />}
            onClick={() => { download("index.html", code); toast("success", t("studio.code.downloaded"), t("studio.code.downloadedBody")); onLog("download index.html from code view", "success"); }}
          >
            {t("common.download")}
          </Button>
        </div>
      </div>

      {stale ? (
        <div role="status" className="flex items-center gap-2 border-b border-line bg-warning/10 px-3 py-1.5 text-xs text-ink">
          <span className="min-w-0 flex-1">{t("studio.code.stale")}</span>
          <Button variant="outline" size="sm" className="h-6 shrink-0 text-2xs" icon={<RefreshCw className="size-3" />} onClick={reloadFromCanvas}>
            {t("studio.code.reload")}
          </Button>
        </div>
      ) : null}

      {/* Monaco lays its lines out from the inline-start edge; inside the RTL
          document that pushes every line off-screen, so the editor host is LTR. */}
      <div className="min-h-0 flex-1" dir="ltr">
        <Suspense fallback={<Skeleton className="m-3 h-[calc(100%-1.5rem)]" />}>
          <Editor
            value={code}
            language="html"
            theme="vs-dark"
            options={{ minimap: { enabled: false }, fontSize: 12, automaticLayout: true, scrollBeyondLastLine: false }}
            onChange={(v) => setCode(v ?? "")}
            loading={<div className="grid h-full place-items-center"><Spinner /></div>}
          />
        </Suspense>
      </div>

      <p className="border-t border-line px-3 py-1.5 text-2xs leading-relaxed text-ink-muted">{t("studio.code.roundTripNote")}</p>
    </section>
  );
}
