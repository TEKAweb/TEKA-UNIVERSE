import { useCallback, useEffect, useState } from "react";
import { CloudUpload, Copy, ExternalLink, History, RotateCcw, Undo2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge, Skeleton } from "@/components/ui/primitives";
import { useEditor } from "@/stores/editor";
import { toast } from "@/stores/toast";
import { api } from "@/lib/api";
import type { PublishRecord, PublishResult } from "@/lib/types";
import { cn, relativeTime } from "@/lib/utils";
import { useT } from "@/i18n";
import { errText, type PushLog } from "./shared";

/**
 * PublishDialog — TEKA Cloud in one place: publish the current manifest,
 * copy the public URL, walk the published-version history, roll back or
 * unpublish. Custom domains are an explicit 501 in the API and are shown as
 * such — never faked.
 */

export function PublishDialog({ open, onClose, onLog }: { open: boolean; onClose: () => void; onLog: PushLog }) {
  const t = useT();
  const projectId = useEditor((s) => s.projectId);
  const projectName = useEditor((s) => s.projectName);

  const [publishing, setPublishing] = useState(false);
  const [lastPublish, setLastPublish] = useState<PublishResult | null>(null);
  const [records, setRecords] = useState<PublishRecord[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [rollingBack, setRollingBack] = useState<number | null>(null);
  const [unpublishing, setUnpublishing] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!projectId) return;
    setHistoryLoading(true);
    try {
      const r = await api.publishes(projectId);
      setRecords(r.data);
    } catch (err) {
      onLog(`publish history failed — ${errText(err)}`, "error");
    } finally {
      setHistoryLoading(false);
    }
  }, [projectId, onLog]);

  useEffect(() => {
    if (open) void loadHistory();
  }, [open, loadHistory]);

  const publish = async () => {
    if (!projectId) return;
    setPublishing(true);
    try {
      const result = await api.publish(projectId);
      setLastPublish(result);
      toast("success", t("studio.publish.live"), t("studio.publish.liveBody", { version: result.version }));
      onLog(`publish — v${result.version} live at ${result.publish_url}`, "success");
      await loadHistory();
    } catch (err) {
      toast("error", t("studio.publish.failed"), errText(err));
      onLog(`publish failed — ${errText(err)}`, "error");
    } finally {
      setPublishing(false);
    }
  };

  const copyUrl = async (url: string) => {
    const absolute = `${window.location.origin}${url}`;
    try {
      await navigator.clipboard.writeText(absolute);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
      toast("success", t("studio.publish.urlCopied"), absolute);
    } catch (err) {
      toast("error", t("studio.publish.clipboardFailed"), errText(err));
    }
  };

  const rollback = async (version: number) => {
    if (!projectId) return;
    setRollingBack(version);
    try {
      const result = await api.rollbackPublish(projectId, version);
      setLastPublish(result);
      toast("success", t("studio.publish.rolledBack", { version }), t("studio.publish.rolledBackBody"));
      onLog(`rollback — live version is now v${version}`, "success");
      await loadHistory();
    } catch (err) {
      toast("error", t("studio.publish.rollbackFailed"), errText(err));
    } finally {
      setRollingBack(null);
    }
  };

  const unpublish = async () => {
    if (!projectId) return;
    setUnpublishing(true);
    try {
      await api.unpublish(projectId);
      setLastPublish(null);
      toast("success", t("studio.publish.unpublished"), t("studio.publish.unpublishedBody"));
      onLog("unpublish — site taken offline", "success");
      await loadHistory();
    } catch (err) {
      toast("error", t("studio.publish.unpublishFailed"), errText(err));
    } finally {
      setUnpublishing(false);
    }
  };

  const activeRecord = records?.find((r) => r.active) ?? null;
  const liveUrl = lastPublish?.publish_url ?? activeRecord?.publish_url ?? null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("studio.publish.title", { name: projectName })}
      description={t("studio.publish.description")}
      size="md"
    >
      <div className="space-y-4">
        {/* live state */}
        <div className="flex items-center gap-3 rounded-xl border border-line bg-surface/80 px-4 py-3">
          <span className={cn("size-2.5 rounded-full", activeRecord || lastPublish ? "bg-success shadow-glow-cyber" : "bg-ink-muted/40")} />
          <div className="min-w-0 flex-1">
            {liveUrl ? (
              <>
                <p className="text-xs font-medium text-ink flex items-center gap-1.5 truncate">
                  <ExternalLink className="size-3 text-cyber" />
                  <a className="truncate hover:underline text-cyber" href={liveUrl} target="_blank" rel="noreferrer">{liveUrl}</a>
                </p>
                <p className="text-2xs text-ink-muted">live · v{lastPublish?.version ?? activeRecord?.version}</p>
              </>
            ) : (
              <>
                <p className="text-xs font-medium">{t("studio.publish.notYet")}</p>
                <p className="text-2xs text-ink-muted">one click — the current canvas becomes the live site</p>
              </>
            )}
          </div>
          {liveUrl ? (
            <Button variant="outline" size="sm" icon={<Copy className="size-3.5" />} onClick={() => void copyUrl(liveUrl)}>
              {copied ? t("studio.publish.copied") : t("studio.copy")}
            </Button>
          ) : null}
        </div>

        <Button variant="primary" className="w-full" loading={publishing} onClick={() => void publish()} icon={<CloudUpload className="size-4" />}>
          {t(liveUrl ? "studio.publish.publishNew" : "studio.publish.publish")}
        </Button>

        {/* history */}
        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-ink-muted">
            <History className="size-3" /> Published versions
          </p>
          {historyLoading ? (
            <div className="space-y-2"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>
          ) : !records || records.length === 0 ? (
            <p className="text-2xs text-ink-muted px-1">{t("studio.publish.nothingYet")}</p>
          ) : (
            <div className="max-h-44 space-y-1.5 overflow-y-auto pe-1">
              {records.map((r) => (
                <div key={r.id} className="flex items-center gap-2 rounded-lg border border-line bg-surface/70 px-3 py-2">
                  <span className="rounded bg-violet/15 px-1.5 py-0.5 font-mono text-2xs text-violet-soft">v{r.version}</span>
                  {r.active ? <Badge tone="success">{t("studio.publish.liveBadge")}</Badge> : null}
                  <span className="min-w-0 flex-1 truncate text-2xs text-ink-muted">{relativeTime(r.published_at)}</span>
                  {!r.active ? (
                    <Button variant="ghost" size="sm" loading={rollingBack === r.version} disabled={rollingBack !== null} onClick={() => void rollback(r.version)} icon={<RotateCcw className="size-3" />}>
                      {t("studio.publish.rollback")}
                    </Button>
                  ) : (
                    <a href={r.publish_url} target="_blank" rel="noreferrer" className="grid size-7 place-items-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-2" aria-label={t("studio.publish.openLive")}>
                      <ExternalLink className="size-3.5" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* honest gates */}
        <div className="space-y-2 border-t border-line pt-3">
          <Button variant="ghost" size="sm" className="w-full text-danger hover:bg-danger/10" disabled={!activeRecord && !lastPublish} loading={unpublishing} onClick={() => void unpublish()} icon={<Undo2 className="size-3.5" />}>
            {t("studio.publish.unpublish")}
          </Button>
          <p className="text-2xs leading-relaxed text-ink-muted">
            Custom domains are not wired to a DNS provider yet — the built-in <span className="font-mono">/p/…</span> URL works today. The API answers
            <span className="font-mono"> 501 domains_pending_integration</span> instead of pretending.
          </p>
        </div>
      </div>
    </Modal>
  );
}
