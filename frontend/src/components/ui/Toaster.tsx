import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useToast } from "@/stores/toast";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";

const icons = {
  success: <CheckCircle2 className="size-4 text-success" />,
  error: <XCircle className="size-4 text-danger" />,
  info: <Info className="size-4 text-cyber" />,
};

export function Toaster() {
  const { toasts, dismiss } = useToast();
  const tr = useT();
  return (
    <div className="fixed bottom-5 end-5 z-[60] flex flex-col gap-2 w-80 max-w-[calc(100vw-2.5rem)]" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            "flex items-start gap-3 p-3.5 rounded-xl border border-line bg-surface shadow-e3 animate-rise-in",
          )}
        >
          {icons[t.kind]}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium">{t.title}</p>
            {t.description ? <p className="text-xs text-ink-muted mt-0.5 break-words">{t.description}</p> : null}
          </div>
          <button onClick={() => dismiss(t.id)} aria-label={tr("common.dismiss")} className="text-ink-muted hover:text-ink transition-colors">
            <X className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
