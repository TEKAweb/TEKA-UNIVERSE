import { CheckCircle2, FileText, FolderPlus, History, Sparkles } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ActivityItem } from "@/lib/types";
import { relativeTime } from "@/lib/utils";
import { useLocale, useT, type MessageKey } from "@/i18n";

const ACTION_MAP: Record<string, { label: MessageKey; Icon: LucideIcon }> = {
  "project.created": { label: "activity.projectCreated", Icon: FolderPlus },
  "project.updated": { label: "activity.projectUpdated", Icon: FileText },
  "project.duplicated": { label: "activity.projectDuplicated", Icon: FileText },
  "project.deleted": { label: "activity.projectDeleted", Icon: FileText },
  "project.renamed": { label: "activity.projectRenamed", Icon: FileText },
  "generation.created": { label: "activity.generationCreated", Icon: Sparkles },
  "generation.succeeded": { label: "activity.generationSucceeded", Icon: Sparkles },
  "generation.accepted": { label: "activity.generationAccepted", Icon: CheckCircle2 },
  "version.saved": { label: "activity.versionSaved", Icon: History },
  "version.restored": { label: "activity.versionRestored", Icon: History },
  "star_gate.unlocked": { label: "activity.starUnlocked", Icon: CheckCircle2 },
};

/** Unknown actions keep their raw key — never an invented translation. */
function fallbackLabel(action: string): string {
  return action.replace(/[._]/g, " ");
}

export function ActivityList({ items, locale: localeProp }: { items: ActivityItem[]; locale?: string }) {
  const locale = useLocale();
  const t = useT();
  if (items.length === 0) {
    return <p className="py-6 text-center text-xs text-ink-muted">{t("activity.empty")}</p>;
  }
  return (
    <ul className="divide-y divide-line">
      {items.slice(0, 8).map((item) => {
        const hit = ACTION_MAP[item.action];
        const Icon = hit ? hit.Icon : History;
        const subject = typeof item.meta?.name === "string" ? item.meta.name : null;
        return (
          <li key={item.id} className="flex items-center gap-3 py-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 text-ink-muted">
              <Icon className="size-3.5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1 text-sm">
              {hit ? t(hit.label) : fallbackLabel(item.action)}
              {subject ? <span className="text-ink-muted"> — <bdi>{subject}</bdi></span> : null}
            </span>
            <span className="shrink-0 text-2xs text-ink-muted">{relativeTime(item.created_at, locale)}</span>
          </li>
        );
      })}
    </ul>
  );
}
