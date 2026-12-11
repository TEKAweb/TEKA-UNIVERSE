import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot, Check, ChevronRight, Copy, Eraser, Gauge, ListChecks, MessageSquareCode,
  PenLine, Play, Send, Sparkles, Wand2, X,
} from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useEditor } from "@/stores/editor";
import { toast } from "@/stores/toast";
import { cn, uid } from "@/lib/utils";
import { detectCoderIntent, manifestLanguage, runCoder, type CoderIntent, type CoderReportLine, type CoderResult } from "@/lib/engine/coder";
import type { PushLog } from "./shared";

/**
 * CopilotPanel — the AI Code Writer's cockpit inside the Visual Studio.
 * teka-coder-v1 runs fully locally: every answer is computed from the real
 * manifest and every applied suggestion is a real, undoable diff.
 */

interface Turn {
  id: string;
  side: "user" | "copilot";
  text?: string;            // user echo / intent label
  result?: CoderResult;     // copilot payload
  applied?: boolean;
  at: string;
}

const QUICK: { intent: CoderIntent; label: string; icon: typeof Sparkles }[] = [
  { intent: "explain", label: "Explain code", icon: MessageSquareCode },
  { intent: "issues", label: "Find issues", icon: ListChecks },
  { intent: "fix", label: "Fix issues", icon: Eraser },
  { intent: "refactor", label: "Refactor", icon: Gauge },
  { intent: "copy", label: "Rewrite copy", icon: PenLine },
  { intent: "restyle", label: "Restyle", icon: Wand2 },
];

const EXAMPLES = [
  "add a pricing section",
  "add testimonials",
  "what is the palette?",
  "make it luxury",
];

const LINE_TONE: Record<CoderReportLine["kind"], string> = {
  user: "text-ink",
  info: "text-ink-muted",
  action: "text-violet-soft",
  result: "text-success",
  warn: "text-warning",
  error: "text-danger",
};

const INTENT_OF_EXAMPLE = (text: string): CoderIntent => detectCoderIntent(text);

export function CopilotPanel({ open, onClose, onLog }: { open: boolean; onClose: () => void; onLog: PushLog }) {
  const manifest = useEditor((s) => s.manifest);
  const activePageId = useEditor((s) => s.activePageId);
  const replaceManifest = useEditor((s) => s.replaceManifest);

  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const lang = manifest ? manifestLanguage(manifest) : "en";
  const fa = lang === "fa";

  useEffect(() => {
    if (open && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [turns, open, busy]);

  const disabled = !manifest || busy;

  const pushTurn = (t: Omit<Turn, "id" | "at">) => {
    setTurns((prev) => [...prev.slice(-40), { ...t, id: uid("tn"), at: new Date().toLocaleTimeString("en-GB", { hour12: false }) }]);
  };

  const execute = (intent: CoderIntent, input?: string, echo?: string) => {
    if (!manifest) return;
    setBusy(true);
    // real user echo or the capability label
    pushTurn({ side: "user", text: echo ?? (input ?? QUICK.find((q) => q.intent === intent)?.label ?? intent) });
    // teka-coder-v1 is synchronous and local — but a frame lets the UI paint the pending state
    setTimeout(() => {
      let result: CoderResult;
      try {
        result = runCoder({ intent, manifest, pageId: activePageId, input });
      } catch (err) {
        result = { intent, ok: false, title: "Error", report: [{ kind: "error", text: String((err as Error)?.message ?? err) }] };
      }
      pushTurn({ side: "copilot", result });
      onLog(`copilot ${intent} — ${result.ok ? "done" : "no match"}`, result.ok ? "success" : "warn");
      setBusy(false);
    }, 90);
  };

  const submit = () => {
    const text = draft.trim();
    if (!text || disabled) return;
    setDraft("");
    const intent = INTENT_OF_EXAMPLE(text);
    execute(intent, text, text);
  };

  const apply = (turnId: string, result: CoderResult) => {
    if (!result.manifest) return;
    replaceManifest(result.manifest, `copilot: ${result.intent}`);
    setTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, applied: true } : t)));
    toast("success", fa ? "اعمال شد" : "Applied", fa ? "تغییر روی بوم اعمال شد — با Ctrl+Z برگردد." : "The change is on the canvas — Ctrl+Z to undo.");
    onLog(`copilot apply — ${result.title} recorded as undoable step`, "success");
  };

  const header = useMemo(() => (
    <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line px-4">
      <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-violet to-cyber text-white shadow-glow-violet">
        <Bot className="size-4" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold leading-tight">TEKA Copilot</p>
        <p className="text-2xs text-ink-muted leading-tight">teka-coder-v1 · local engine · {fa ? "فارسی" : "English"}</p>
      </div>
      <button className="ms-auto grid size-8 place-items-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors" onClick={onClose} aria-label="Close copilot">
        <X className="size-4" />
      </button>
    </div>
  ), [fa, onClose]);

  return (
    <aside
      className={cn(
        "absolute inset-y-0 end-0 z-30 flex w-[380px] max-w-[92vw] flex-col border-s border-line bg-bg-2/95 backdrop-blur-xl shadow-e3 transition-transform duration-300",
        open ? "translate-x-0" : "translate-x-full rtl:-translate-x-full",
      )}
      aria-hidden={!open}
    >
      {header}

      {/* transcript */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {turns.length === 0 ? (
          <div className="space-y-3 pt-6 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-violet/10 border border-violet/25 text-violet-soft">
              <Sparkles className="size-5" />
            </span>
            <p className="text-sm font-medium">{fa ? "دستیار کدنویس محلی" : "Your local code writer"}</p>
            <p className="text-xs text-ink-muted leading-relaxed">
              {fa
                ? "هر پاسخ از داده واقعی پروژه محاسبه می‌شود و هر اعمال، یک تغییر واقعی و برگشت‌پذیر است."
                : "Every answer is computed from your real project data, and every apply is a real, undoable change."}
            </p>
          </div>
        ) : (
          turns.map((t) => (
            <div key={t.id} className={cn("flex flex-col gap-1.5", t.side === "user" ? "items-end" : "items-start")}>
              {t.side === "user" ? (
                <div className="max-w-[85%] rounded-xl rounded-ee-sm bg-violet/15 border border-violet/25 px-3 py-2 text-xs text-ink">
                  {t.text}
                </div>
              ) : (
                <div className="w-full max-w-full rounded-xl rounded-es-sm bg-surface/80 border border-line px-3 py-2.5">
                  <div className="flex items-center gap-2 mb-1.5">
                    <Bot className="size-3.5 text-violet-soft" />
                    <span className="text-2xs font-semibold text-ink">{t.result?.title}</span>
                    <span className="ms-auto text-2xs text-ink-muted">{t.at}</span>
                  </div>
                  <ul className="space-y-1">
                    {t.result?.report.map((line, i) => (
                      <li key={i} className={cn("text-xs leading-relaxed flex gap-1.5", LINE_TONE[line.kind])}>
                        {line.kind === "action" ? <ChevronRight className="size-3 shrink-0 mt-0.5" /> : null}
                        <span className="min-w-0 break-words">{line.text}</span>
                      </li>
                    ))}
                  </ul>
                  {t.result?.manifest ? (
                    <div className="mt-2.5 pt-2 border-t border-line/60">
                      {t.applied ? (
                        <span className="inline-flex items-center gap-1.5 text-2xs text-success font-medium">
                          <Check className="size-3" /> {fa ? "روی بوم اعمال شد" : "Applied to canvas"}
                        </span>
                      ) : (
                        <Button size="sm" variant="subtle" className="w-full" icon={<Check className="size-3.5" />} onClick={() => apply(t.id, t.result!)}>
                          {fa ? "اعمال روی بوم" : "Apply to canvas"}
                        </Button>
                      )}
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          ))
        )}
        {busy ? (
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <span className="size-3.5 rounded-full border-2 border-line-strong border-t-violet animate-spin" />
            {fa ? "در حال محاسبه روی داده واقعی…" : "Computing over real data…"}
          </div>
        ) : null}
      </div>

      {/* quick capabilities */}
      <div className="shrink-0 border-t border-line px-4 py-3">
        <div className="flex flex-wrap gap-1.5">
          {QUICK.map(({ intent, label, icon: Icon }) => (
            <button
              key={intent}
              disabled={disabled}
              onClick={() => execute(intent)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/70 px-2.5 py-1.5 text-2xs font-medium text-ink-muted transition-all hover:border-violet/40 hover:text-ink hover:bg-violet/10 disabled:opacity-40 disabled:pointer-events-none"
            >
              <Icon className="size-3" />
              {label}
            </button>
          ))}
        </div>
        {!turns.length ? (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {EXAMPLES.map((ex) => (
              <button key={ex} disabled={disabled} onClick={() => { setDraft(""); execute(INTENT_OF_EXAMPLE(ex), ex, ex); }}
                className="inline-flex items-center gap-1 text-2xs text-ink-muted/80 hover:text-violet-soft transition-colors disabled:opacity-40">
                <Play className="size-2.5" /> {ex}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* composer */}
      <div className="shrink-0 border-t border-line p-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}
              placeholder={fa ? "مثلاً: یک بخش تعرفه اضافه کن…" : "e.g. add a pricing section…"}
              disabled={disabled}
              className="pe-9"
            />
            <Copy className="absolute end-3 top-1/2 -translate-y-1/2 size-3.5 text-ink-muted/50 pointer-events-none" />
          </div>
          <Button size="icon" onClick={submit} disabled={disabled || !draft.trim()} aria-label="Send">
            <Send className="size-4" />
          </Button>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-2xs text-ink-muted">
          <Badge tone="violet">no mocks</Badge>
          {fa ? "بدون اینترنت هم کار می‌کند — موتور کاملاً محلی است." : "Works offline — the engine is fully local."}
        </p>
      </div>
    </aside>
  );
}
