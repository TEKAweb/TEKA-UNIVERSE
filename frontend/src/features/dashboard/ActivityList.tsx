import { CheckCircle2, FileText, FolderPlus, History, Sparkles } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ActivityItem } from "@/lib/types";
import { relativeTime } from "@/lib/utils";

const ACTION_MAP: Record<string, { label: string; Icon: LucideIcon }> = {
  "project.created": { label: "Created project", Icon: FolderPlus },
  "project.updated": { label: "Updated project", Icon: FileText },
  "generation.created": { label: "Ran a generation", Icon: Sparkles },
  "generation.accepted": { label: "Accepted generation result", Icon: CheckCircle2 },
};

function humanize(action: string): string {
  return action
    .split(/[._]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function ActivityList({ items, locale }: { items: ActivityItem[]; locale: string }) {
  if (items.length === 0) {
    return <p className="py-6 text-center text-xs text-ink-muted">No activity yet — actions you take will appear here.</p>;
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
              {hit ? hit.label : humanize(item.action)}
              {subject ? <span className="text-ink-muted"> — {subject}</span> : null}
            </span>
            <span className="shrink-0 text-2xs text-ink-muted">{relativeTime(item.created_at, locale)}</span>
          </li>
        );
      })}
    </ul>
  );
}
