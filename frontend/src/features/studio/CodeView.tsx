import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ClipboardCopy, Download, RefreshCw, Save } from "lucide-react";
import { findPage, flattenPage } from "@/lib/manifest";
import { Modal } from "@/components/ui/Modal";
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
  /* Round-trip plan: read text edits from the code, group them per node. Nothing is
     applied here — the user sees the plan and applies it explicitly. Structural
     changes (added / removed elements) are reported, never imported (see note). */
  type Plan = { edits: { id: string; patch: Record<string, string> }[]; fields: number; touched: number; missing: string[]; unknown: string[]; structural: boolean; error?: string };
  const planFromCode = (): Plan => {
    const st = useEditor.getState();
    if (!st.manifest || !st.activePageId) return { edits: [], fields: 0, touched: 0, missing: [], unknown: [], structural: false, error: "no-open-page" };
    const targetPage = findPage(st.manifest, st.activePageId);
    if (!targetPage) return { edits: [], fields: 0, touched: 0, missing: [], unknown: [], structural: false, error: "no-open-page" };
    const doc = new DOMParser().parseFromString(code, "text/html");
    const bodyChildren = Array.from(doc.body.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el.tagName !== "SCRIPT" && el.tagName !== "STYLE",
    );
    const roots = targetPage.blocks;
    const positional = bodyChildren.length === roots.length ? bodyChildren : null;
    const nodes = flattenPage(targetPage);
    const codeIds = new Set(Array.from(doc.body.querySelectorAll("[data-teka-id]")).map((el) => el.getAttribute("data-teka-id") ?? ""));
    const known = new Set(nodes.map((n) => n.id));
    const unknown = [...codeIds].filter((id) => !known.has(id));
    const missing = nodes.filter((n) => codeIds.size > 0 && !codeIds.has(n.id)).map((n) => n.id);
    const edits: { id: string; patch: Record<string, string> }[] = [];
    let fields = 0;
    roots.forEach((b, index) => {
      const el = doc.body.querySelector<HTMLElement>(`[data-teka-id="${b.id}"]`) ?? doc.body.querySelector<HTMLElement>(`.anim-${b.id}`) ?? positional?.[index] ?? null;
      if (!el) return;
      const patch: Record<string, string> = {};
      el.querySelectorAll("[data-teka-text]").forEach((node) => {
        const field = node.getAttribute("data-teka-text");
        if (!field) return;
        patch[field] = (node.textContent ?? "").trim();
      });
      if (Object.keys(patch).length) { edits.push({ id: b.id, patch }); fields += Object.keys(patch).length; }
    });
    // nested nodes are matched by their own id (static mode stamps every node)
    nodes.forEach((n) => {
      if (n.id === roots.find((r) => r.id === n.id)?.id) return;
      const el = doc.body.querySelector<HTMLElement>(`[data-teka-id="${n.id}"]`);
      if (!el) return;
      const patch: Record<string, string> = {};
      el.querySelectorAll("[data-teka-text]").forEach((node) => { const f = node.getAttribute("data-teka-text"); if (f) patch[f] = (node.textContent ?? "").trim(); });
      if (Object.keys(patch).length) { edits.push({ id: n.id, patch }); fields += Object.keys(patch).length; }
    });
    const structural = bodyChildren.length !== roots.length || unknown.length > 0 || missing.length > 0;
    return { edits, fields, touched: edits.length, missing, unknown, structural };
  };

  const [plan, setPlan] = useState<Plan | null>(null);

  const applyPlan = () => {
    if (!plan) return;
    const applied = useEditor.getState().applyTextEdits(plan.edits);
    seededRef.current = code;
    setStale(false);
    toast(applied > 0 ? "success" : "info", t("studio.code.synced", { edits: applied }), applied > 0 ? t("studio.code.syncedBlocks", { blocks: plan.touched }) : undefined);
    onLog(`code apply — ${applied} text field(s) across ${plan.touched} node(s)`, applied > 0 ? "success" : "info");
    setPlan(null);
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
          <Button variant="primary" size="sm" icon={<Save className="size-3.5" />} onClick={() => setPlan(planFromCode())} disabled={!dirty}>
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

      {/* explicit preview / apply: nothing touches the document until "Apply" */}
      <Modal open={plan !== null} onClose={() => setPlan(null)} title={t("studio.code.previewTitle")} size="sm"
        footer={(
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" className="flex-1" onClick={() => setPlan(null)}>{t("common.cancel")}</Button>
            <Button variant="primary" size="sm" className="flex-1" disabled={!plan || plan.fields === 0} onClick={applyPlan}>{t("studio.code.applyPlan", { count: plan?.fields ?? 0 })}</Button>
          </div>
        )}
      >
        {plan ? (
          <div className="space-y-2 text-xs">
            <p className="text-ink">{t("studio.code.previewSummary", { fields: plan.fields, nodes: plan.touched })}</p>
            {plan.structural ? (
              <div className="rounded-lg border border-warning/40 bg-warning/10 p-2 text-warning">
                <p className="font-medium">{t("studio.code.structuralTitle")}</p>
                {plan.unknown.length ? <p>{t("studio.code.unknownIds", { count: plan.unknown.length })}</p> : null}
                {plan.missing.length ? <p>{t("studio.code.missingIds", { count: plan.missing.length })}</p> : null}
                <p className="mt-1 opacity-90">{t("studio.code.structuralNote")}</p>
              </div>
            ) : null}
            {!plan.structural && plan.fields === 0 ? <p className="text-ink-muted">{t("studio.code.nothingToApply")}</p> : null}
            <ul className="max-h-48 space-y-1 overflow-y-auto">
              {plan.edits.flatMap((e) => Object.entries(e.patch).map(([field, value]) => (
                <li key={`${e.id}:${field}`} className="flex gap-2"><code className="shrink-0 rounded bg-bg-2 px-1 font-mono text-2xs text-ink-muted" dir="ltr">{field}</code><span className="min-w-0 flex-1 truncate text-ink" dir="auto">{value}</span></li>
              )))}
            </ul>
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
