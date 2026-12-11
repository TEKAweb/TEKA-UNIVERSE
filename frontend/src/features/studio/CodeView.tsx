import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { ClipboardCopy, Download, Save } from "lucide-react";
import { findPage } from "@/lib/manifest";
import { manifestToHtml } from "@/lib/manifestToHtml";
import { useEditor } from "@/stores/editor";
import { toast } from "@/stores/toast";
import { download } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Skeleton, Spinner } from "@/components/ui/primitives";
import { errText, type PushLog } from "./shared";

const Editor = lazy(() => import("@monaco-editor/react"));

const ROUND_TRIP_NOTE =
  "Round-trip sync covers text edits inside [data-teka-text] elements. Structural code changes are preserved on export but not re-imported in v0.1.";

export default function CodeView({ onLog }: { onLog: PushLog }) {
  const manifest = useEditor((s) => s.manifest);
  const activePageId = useEditor((s) => s.activePageId);

  const staticHtml = useMemo(() => {
    if (!manifest || !activePageId) return "";
    return manifestToHtml(manifest, activePageId, { mode: "static" });
  }, [manifest, activePageId]);

  const [code, setCode] = useState(staticHtml);
  useEffect(() => { setCode(staticHtml); }, [staticHtml]);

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
      toast("info", `${missing} block${missing === 1 ? "" : "s"} removed in code`, "Visual manifest kept — structural sync is scheduled for a later milestone.");
      onLog(`code sync — ${missing} block(s) missing in HTML, manifest kept`, "warn");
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
      toast("success", "Copied", "The page HTML is on your clipboard.");
    } catch (err) {
      toast("error", "Clipboard unavailable", `${errText(err)} — use Download instead.`);
    }
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col bg-bg">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line px-3">
        <span className="font-mono text-2xs text-ink-muted">index.html</span>
        <span className="text-2xs text-ink-muted/70">static render · {page?.name ?? "page"}</span>
        <div className="ms-auto flex items-center gap-1.5">
          <Button variant="primary" size="sm" icon={<Save className="size-3.5" />} onClick={syncFromCode}>
            Save code
          </Button>
          <Button variant="outline" size="sm" icon={<ClipboardCopy className="size-3.5" />} onClick={() => void copy()}>
            Copy
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<Download className="size-3.5" />}
            onClick={() => { download("index.html", code); toast("success", "Download started", "index.html saved from the code view."); onLog("download index.html from code view", "success"); }}
          >
            Download
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1">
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

      <p className="border-t border-line px-3 py-1.5 text-2xs leading-relaxed text-ink-muted">{ROUND_TRIP_NOTE}</p>
    </section>
  );
}
