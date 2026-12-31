import { useEffect, useRef, useState, type RefObject } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronUp, Play, RefreshCw, Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import type { GenerationRun } from "@/lib/types";
import { blockMeta, findPage } from "@/lib/manifest";
import { presetByKey } from "@/lib/manifestToHtml";
import { useEditor } from "@/stores/editor";
import { Button } from "@/components/ui/Button";
import { Badge, EmptyState, Skeleton } from "@/components/ui/primitives";
import { Tabs } from "@/components/ui/Tabs";
import { cn, relativeTime } from "@/lib/utils";
import { errText, type PushLog, type StudioLogEntry } from "./shared";
import { useT } from "@/i18n";

type PanelTab = "console" | "timeline" | "ai";

const STATUS_TONE: Record<GenerationRun["status"], "success" | "danger" | "cyber" | "neutral" | "warning"> = {
  succeeded: "success",
  failed: "danger",
  running: "cyber",
  queued: "neutral",
  canceled: "warning",
};

function AiActivity() {
  const t = useT();
  const [runs, setRuns] = useState<GenerationRun[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    setError(null);
    api.generations()
      .then((list) => { setRuns(list.slice(0, 5)); setLoading(false); })
      .catch((err) => { setError(errText(err)); setLoading(false); });
  };
  useEffect(load, []);

  if (loading && runs === null) {
    return <div className="space-y-2 p-3"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>;
  }
  if (error) {
    return (
      <div className="p-3">
        <p className="text-xs text-danger">{error}</p>
        <Button variant="outline" size="sm" className="mt-2" icon={<RefreshCw className="size-3.5" />} onClick={load}>
          Retry
        </Button>
      </div>
    );
  }
  if (!runs || runs.length === 0) {
    return (
      <EmptyState
        icon={<Sparkles className="size-5" />}
        title={t("studio.noGenerations")}
        description={t("studio.noGenerationsBody")}
        action={<Link to="/generate" className="inline-flex h-8 items-center rounded-md border border-line px-3 text-xs text-ink transition-colors hover:bg-surface-2">{t("studio.openGenerate")}</Link>}
      />
    );
  }
  return (
    <div className="divide-y divide-line">
      {runs.map((run) => (
        <div key={run.id} className="flex items-center gap-2 px-3 py-2">
          <Badge tone={STATUS_TONE[run.status]}>{run.status}</Badge>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs">{run.mode.replace(/_/g, " ")}</span>
            <span className="block truncate text-2xs text-ink-muted">{run.prompt}</span>
          </span>
          <span className="shrink-0 text-2xs text-ink-muted">{relativeTime(run.created_at)}</span>
        </div>
      ))}
    </div>
  );
}

export default function BottomPanel({
  logs, frameRef, onLog,
}: {
  logs: StudioLogEntry[];
  frameRef: RefObject<HTMLIFrameElement>;
  onLog: PushLog;
}) {
  const t = useT();
  const manifest = useEditor((s) => s.manifest);
  const activePageId = useEditor((s) => s.activePageId);
  const selectedId = useEditor((s) => s.selectedId);

  const [tab, setTab] = useState<PanelTab>("console");
  const [collapsed, setCollapsed] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [logs, collapsed, tab]);

  const page = manifest && activePageId ? findPage(manifest, activePageId) : undefined;
  const store = useEditor.getState();

  const play = () => {
    frameRef.current?.contentWindow?.postMessage({ type: "teka-play" }, "*");
    onLog("replay entrance animations from timeline");
  };

  return (
    <section className={cn(
      "tk-chrome tk-chrome-inset flex shrink-0 flex-col border-t border-line transition-[height] duration-300 ease-standard",
      collapsed ? "h-9" : "h-40",
    )}>
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3">
        <Tabs
          compact
          tabs={[
            { id: "console", label: t("studio.console") },
            { id: "timeline", label: t("studio.timeline") },
            { id: "ai", label: t("studio.aiActivity") },
          ]}
          active={tab}
          onChange={(id) => setTab(id as PanelTab)}
        />
        <div className="ms-auto flex items-center gap-1">
          {tab === "timeline" && !collapsed ? (
            <Button variant="subtle" size="sm" className="h-6 px-2" icon={<Play className="size-3" />} onClick={play}>
              Play
            </Button>
          ) : null}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? t("studio.expandPanel") : t("studio.collapsePanel")}
            className="grid size-6 place-items-center rounded text-ink-muted transition-transform duration-300 hover:text-ink"
          >
            {collapsed ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
        </div>
      </div>

      {!collapsed ? (
        <div className="min-h-0 flex-1">
          {tab === "console" ? (
            <div ref={listRef} className="h-full overflow-y-auto px-3 py-2 font-mono text-2xs leading-relaxed">
              {logs.map((l) => (
                <div
                  key={l.id}
                  className={cn(
                    l.kind === "error" && "text-danger",
                    l.kind === "success" && "text-success",
                    l.kind === "warn" && "text-warning",
                    l.kind === "info" && "text-ink-muted",
                  )}
                >
                  [{l.at}] {l.text}
                </div>
              ))}
            </div>
          ) : null}

          {tab === "timeline" ? (
            page && page.blocks.length > 0 ? (
              <div className="flex flex-wrap content-start items-center gap-1.5 p-3">
                {page.blocks.map((b) => {
                  const preset = b.animation ? presetByKey(b.animation) : undefined;
                  const selected = b.id === selectedId;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => store.select(b.id)}
                      className={cn(
                        "flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-2xs transition-colors",
                        selected ? "border-violet bg-violet/15 text-ink" : "border-line text-ink-muted hover:border-line-strong hover:text-ink",
                      )}
                    >
                      <span className="font-medium">{blockMeta(b.type)?.label ?? b.type}</span>
                      <span className={cn("rounded px-1", preset ? "bg-violet/20 text-violet-soft" : "text-ink-muted/60")}>
                        {preset ? preset.label : "no motion"}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="p-3 text-xs text-ink-muted">{t("studio.noBlocksTimeline")}</p>
            )
          ) : null}

          {tab === "ai" ? <div className="h-full overflow-y-auto"><AiActivity /></div> : null}
        </div>
      ) : null}
    </section>
  );
}
