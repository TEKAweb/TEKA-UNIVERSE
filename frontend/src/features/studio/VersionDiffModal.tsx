import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Skeleton, Spinner } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { manifestToHtml } from "@/lib/manifestToHtml";
import { useEditor } from "@/stores/editor";
import { toast } from "@/stores/toast";
import { errText } from "./shared";
import type { ProjectVersion } from "@/lib/types";
import type { Manifest } from "@/lib/manifest";
import { useT } from "@/i18n";

const DiffEditor = lazy(() => import("@monaco-editor/react").then((m) => ({ default: m.DiffEditor })));

/**
 * VersionDiffModal — compares a stored version against the current canvas,
 * page by page, using the real rendered HTML (the same renderer that powers
 * preview and export). Read-only: it is a review tool, restore stays explicit.
 */
export function VersionDiffModal({ version, onClose }: { version: ProjectVersion | null; onClose: () => void }) {
  const t = useT();
  const projectId = useEditor((s) => s.projectId);
  const activePageId = useEditor((s) => s.activePageId);
  const manifest = useEditor((s) => s.manifest);
  const [oldManifest, setOldManifest] = useState<Manifest | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!version || !projectId) return;
    setOldManifest(null);
    setError(null);
    api.version(projectId, version.version)
      .then((v) => setOldManifest(v.manifest))
      .catch((err) => { setError(errText(err)); toast("error", "Version unavailable", errText(err)); });
  }, [version, projectId]);

  const { original, modified } = useMemo(() => {
    if (!manifest || !activePageId) return { original: "", modified: "" };
    const current = manifestToHtml(manifest, activePageId, { mode: "static" });
    const before = oldManifest && oldManifest.pages.some((p) => p.id === activePageId)
      ? manifestToHtml(oldManifest, activePageId, { mode: "static" })
      : current;
    return { original: before, modified: current };
  }, [manifest, activePageId, oldManifest]);

  return (
    <Modal open={version !== null} onClose={onClose} title={t("studio.compareTitle", { version: version?.version ?? "" })} description={t("studio.compareBody")} size="lg">
      {/* Monaco is laid out from the inline-start edge — keep its host LTR inside the RTL document. */}
      <div className="h-[60vh]" dir="ltr">
        {error ? (
          <p className="text-xs text-danger">{error}</p>
        ) : !oldManifest ? (
          <div className="grid h-full place-items-center"><Spinner /></div>
        ) : (
          <Suspense fallback={<Skeleton className="h-full w-full" />}>
            <DiffEditor
              original={original}
              modified={modified}
              language="html"
              theme="vs-dark"
              options={{
                readOnly: true,
                renderSideBySide: true,
                minimap: { enabled: false },
                fontSize: 12,
                automaticLayout: true,
                scrollBeyondLastLine: false,
              }}
            />
          </Suspense>
        )}
      </div>
    </Modal>
  );
}
