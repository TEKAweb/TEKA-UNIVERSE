import { Check, Circle, XCircle } from "lucide-react";
import { Spinner } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useT, formatNumber } from "@/i18n";
import { stageLabel, type StageUi } from "./pipeline";

interface Props {
  stages: StageUi[];
}

export function StageList({ stages }: Props) {
  const t = useT();
  return (
    <div className="space-y-1.5">
      {stages.map((stage) => (
        <div
          key={stage.key}
          className={cn(
            "flex items-center gap-3 rounded-lg border border-line bg-surface/50 px-3.5 py-2.5 transition-colors duration-200",
            stage.status === "running" && "border-violet/50 bg-violet/5",
            stage.status === "failed" && "border-danger/40 bg-danger/5",
          )}
        >
          <span className="shrink-0">
            {stage.status === "done" ? (
              <Check className="size-4 text-success" aria-hidden />
            ) : stage.status === "running" ? (
              <Spinner className="size-4" />
            ) : stage.status === "failed" ? (
              <XCircle className="size-4 text-danger" aria-hidden />
            ) : (
              <Circle className="size-4 text-ink-muted/40" aria-hidden />
            )}
          </span>
          <span className={cn("min-w-0 flex-1 truncate text-sm", stage.status === "pending" && "text-ink-muted")}>
            {stageLabel(stage.key, t)}
          </span>
          {stage.status === "done" && stage.ms !== null && stage.ms > 0 ? (
            <span className="shrink-0 font-mono text-2xs text-ink-muted">{formatNumber(stage.ms)} ms</span>
          ) : null}
        </div>
      ))}
    </div>
  );
}
