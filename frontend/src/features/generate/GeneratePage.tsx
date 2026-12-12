import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Sparkles, XCircle } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { GenerationMode, GenerationRun } from "@/lib/types";
import { useAuth } from "@/stores/auth";
import { sleep, formatNumber } from "@/lib/utils";
import { Badge, Card } from "@/components/ui/primitives";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { BriefStep } from "./BriefStep";
import { ResultStep } from "./ResultStep";
import { StageList } from "./StageList";
import { initialStages, mergeStages, MODE_COSTS, type Panel, type StageUi } from "./pipeline";
import { StarGateCard } from "@/features/settings/StarGateCard";

type Step = "brief" | "pipeline" | "result";

const STEP_LABELS: Step[] = ["brief", "pipeline", "result"];

export default function GeneratePage() {
  const { user, wallet } = useAuth();
  const subscription = useAuth((s) => s.subscription);
  const [step, setStep] = useState<Step>("brief");
  const [prompt, setPrompt] = useState("");
  const [genMode, setGenMode] = useState<GenerationMode>("prompt_to_website");
  const [styleDir, setStyleDir] = useState("auto");
  const [stages, setStages] = useState<StageUi[]>(initialStages());
  const [run, setRun] = useState<GenerationRun | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const cancelledRef = useRef(false);

  useEffect(() => () => { cancelledRef.current = true; }, []);

  if (!user) return null;

  const balance = wallet?.balance ?? 0;
  const cost = MODE_COSTS[genMode];

  const backToBrief = () => {
    cancelledRef.current = true;
    setPanel(null);
    setStep("brief");
  };

  /* the server-side cancel endpoint refunds queued runs immediately and
     running runs are refunded by the worker — no credits are ever lost */
  const cancelRun = async () => {
    if (!run || cancelling) return;
    setCancelling(true);
    try {
      const cur = await api.cancelGeneration(run.id);
      cancelledRef.current = true;
      void useAuth.getState().refresh();
      setPanel({
        kind: cur.status === "canceled" ? "quota" : "error",
        title: cur.status === "canceled" ? "Run canceled" : `Run ${cur.status}`,
        message: cur.status === "canceled"
          ? "The run was canceled before finishing — any credits charged for it are already back in your wallet."
          : cur.error ?? "The run ended without a result. Credits are refunded automatically.",
      });
      setRun(cur);
    } catch (e) {
      setPanel({
        kind: "error",
        title: "Could not cancel",
        message: e instanceof ApiError ? e.message : "Unexpected error while canceling — the run may have finished already.",
      });
    } finally {
      setCancelling(false);
    }
  };

  const pollLive = async (id: string) => {
    const startedAt = Date.now();
    for (;;) {
      await sleep(900);
      if (cancelledRef.current) return;
      let cur: GenerationRun;
      try {
        cur = await api.generation(id);
      } catch (e) {
        if (cancelledRef.current) return;
        setPanel({
          kind: "error",
          title: "Lost connection to the run",
          message: e instanceof ApiError
            ? (e.status === 0 ? "Network unreachable while polling — the run may still finish server-side." : e.message)
            : "Unexpected polling error.",
        });
        return;
      }
      setRun(cur);
      setStages(mergeStages(cur.stages));
      if (cur.status === "succeeded") {
        void useAuth.getState().refresh();
        setStep("result");
        return;
      }
      if (cur.status === "failed" || cur.status === "canceled") {
        setPanel({
          kind: "error",
          title: `Run ${cur.status}`,
          message: cur.error ?? "The pipeline ended without a result. Any credits charged for this run are refunded automatically.",
        });
        return;
      }
      if (Date.now() - startedAt > 240_000) {
        setPanel({
          kind: "error",
          title: "Timed out waiting",
          message: "The run exceeded four minutes without finishing. It may still complete on the server — check notifications or retry.",
        });
        return;
      }
    }
  };

  const startRun = async (text: string, referenceImage: string | null) => {
    const input = {
      mode: genMode,
      prompt: text,
      style_direction: styleDir === "auto" ? null : styleDir,
      ...(genMode === "screenshot_to_website" && referenceImage ? { reference_image: referenceImage } : {}),
    };
    try {
      const r = await api.createGeneration(input);
      if (cancelledRef.current) return;
      await pollLive(r.id);
    } catch (e) {
      if (cancelledRef.current) return;
      if (e instanceof ApiError) {
        if (e.code === "star_gate_locked") {
          setPanel({
            kind: "star",
            title: "The Free plan is one star away",
            message: e.message,
          });
          return;
        }
        if (e.status === 402) {
          setPanel({
            kind: "credits",
            title: "Not enough credits",
            message: `This run costs ${cost} credits and the wallet holds ${formatNumber(balance)}. Top-up arrives with payment integration — Pro plan grants 2,000 monthly credits.`,
          });
          return;
        }
        if (e.status === 422) {
          setPanel({ kind: "quota", title: "Generation rejected", message: e.message });
          return;
        }
        setPanel({
          kind: "error",
          title: "Could not start the run",
          message: e.status === 0 ? "The backend is unreachable." : e.message,
        });
        return;
      }
      setPanel({ kind: "error", title: "Could not start the run", message: "Unexpected error." });
    }
  };

  const handleRun = (referenceImage: string | null) => {
    const text = prompt.trim();
    if (!text || balance < cost) return;
    if (genMode === "screenshot_to_website" && !referenceImage) return;
    cancelledRef.current = false;
    setPanel(null);
    setRun(null);
    setStages(initialStages());
    setStep("pipeline");
    void startRun(text, referenceImage);
  };

  const stepIndex = STEP_LABELS.indexOf(step);

  return (
    <div className="mx-auto w-full max-w-5xl p-5 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5">
        <div className="flex items-center gap-3">
          <h1 className="font-display text-2xl font-bold">Generate with AI</h1>
        </div>
        <div className="flex items-center gap-1.5 text-2xs">
          {STEP_LABELS.map((label, i) => (
            <div key={label} className="flex items-center gap-1.5">
              <span
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-2.5 py-1 capitalize",
                  i === stepIndex ? "border-violet/50 bg-violet/15 text-ink" : "border-line text-ink-muted",
                )}
              >
                <span className="font-mono">{i + 1}</span> {label}
              </span>
              {i < STEP_LABELS.length - 1 ? <span className="h-px w-4 bg-line" aria-hidden /> : null}
            </div>
          ))}
        </div>
      </div>

      {step === "brief" ? (
        <BriefStep
          prompt={prompt}
          onPromptChange={setPrompt}
          genMode={genMode}
          onGenModeChange={setGenMode}
          styleDirection={styleDir}
          onStyleDirectionChange={setStyleDir}
          balance={balance}
          starLocked={subscription?.status === "pending_star"}
          onRun={handleRun}
        />
      ) : null}

      {step === "pipeline" ? (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
            <h2 className="font-display text-lg font-semibold">Pipeline</h2>
            <div className="flex items-center gap-3">
              <span className="font-mono text-2xs text-ink-muted">
                {genMode.replace(/_/g, " ")} · {cost} cr · balance {formatNumber(balance)}
              </span>
              {run && (run.status === "queued" || run.status === "running") && !panel ? (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<XCircle className="size-3.5" />}
                  onClick={() => void cancelRun()}
                  disabled={cancelling}
                >
                  {cancelling ? "Canceling…" : "Cancel run"}
                </Button>
              ) : null}
            </div>
          </div>
          <StageList stages={stages} />
          {panel ? (
            panel.kind === "star" ? (
              <div className="mt-4">
                <p className="flex items-center gap-2 text-sm font-medium text-gold">
                  <Sparkles className="size-4 shrink-0" aria-hidden />
                  {panel.title}
                </p>
                <p className="mt-1.5 mb-3 text-xs text-ink-muted">{panel.message}</p>
                <StarGateCard compact />
                <div className="mt-3">
                  <Button variant="outline" size="sm" icon={<ArrowLeft className="size-3.5" />} onClick={backToBrief}>
                    Back to brief
                  </Button>
                </div>
              </div>
            ) : (
              <div
                className={cn(
                  "mt-4 rounded-xl border p-4",
                  panel.kind === "error" ? "border-danger/40 bg-danger/10" : "border-warning/40 bg-warning/10",
                )}
              >
                <p className={cn("flex items-center gap-2 text-sm font-medium", panel.kind === "error" ? "text-danger" : "text-warning")}>
                  <AlertTriangle className="size-4 shrink-0" aria-hidden />
                  {panel.title}
                </p>
                <p className="mt-1.5 text-xs text-ink-muted">{panel.message}</p>
                <div className="mt-3">
                  <Button variant="outline" size="sm" icon={<ArrowLeft className="size-3.5" />} onClick={backToBrief}>
                    Back to brief
                  </Button>
                </div>
              </div>
            )
          ) : null}
        </Card>
      ) : null}

      {step === "result" && run ? (
        <ResultStep key={run.id} run={run} onDiscard={backToBrief} />
      ) : null}

      {step !== "brief" ? (
        <p className="mt-5 flex items-center gap-1.5 text-2xs text-ink-muted">
          <Sparkles className="size-3 shrink-0" aria-hidden />
          Keep this tab open while the run is in progress — closing it stops the live progress view.
        </p>
      ) : null}
    </div>
  );
}
