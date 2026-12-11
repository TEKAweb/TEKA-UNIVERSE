import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Sparkles } from "lucide-react";
import { api, ApiError, apiMode } from "@/lib/api";
import type { GenerationMode, GenerationRun } from "@/lib/types";
import type { Intent } from "@/lib/engine/generator";
import type { StyleDirection } from "@/lib/engine/registry";
import { generateManifest } from "@/lib/engine/generator";
import { useAuth } from "@/stores/auth";
import { uid, sleep, formatNumber } from "@/lib/utils";
import { Badge, Card } from "@/components/ui/primitives";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { BriefStep } from "./BriefStep";
import { ResultStep } from "./ResultStep";
import { StageList } from "./StageList";
import { initialStages, mergeStages, MODE_COSTS, type Panel, type StageUi } from "./pipeline";

type Step = "brief" | "pipeline" | "result";

const STEP_LABELS: Step[] = ["brief", "pipeline", "result"];

export default function GeneratePage() {
  const { user, wallet, mode: dataMode } = useAuth();
  const [step, setStep] = useState<Step>("brief");
  const [prompt, setPrompt] = useState("");
  const [genMode, setGenMode] = useState<GenerationMode>("prompt_to_website");
  const [styleDir, setStyleDir] = useState("auto");
  const [stages, setStages] = useState<StageUi[]>(initialStages());
  const [run, setRun] = useState<GenerationRun | null>(null);
  const [localIntent, setLocalIntent] = useState<Intent | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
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

  /** Demo feel: replay the (already computed) engine stages sequentially. */
  const simulate = async (ordered: StageUi[]): Promise<boolean> => {
    setStages(ordered.map((s) => ({ ...s, status: "pending" as const, ms: null })));
    for (let i = 0; i < ordered.length; i++) {
      if (cancelledRef.current) return false;
      setStages((prev) => prev.map((s, idx) => (idx === i ? { ...s, status: "running" } : s)));
      await sleep(260);
      if (cancelledRef.current) return false;
      setStages((prev) => prev.map((s, idx) => (idx === i ? { ...ordered[i]!, status: "done" } : s)));
    }
    return true;
  };

  const runLocalEngine = async (text: string) => {
    // Honest fallback: no credits are charged, output clearly labelled as local engine.
    const out = generateManifest({
      prompt: text,
      styleDirection: styleDir === "auto" ? null : (styleDir as StyleDirection),
    });
    setLocalIntent(out.intent);
    const localRun: GenerationRun = {
      id: `local_${uid("gr")}`,
      mode: genMode,
      prompt: text,
      style_direction: styleDir === "auto" ? null : styleDir,
      language: out.intent.language,
      status: "succeeded",
      driver: out.driver,
      stages: out.stages.map((s) => ({ key: s.key, status: "done", ms: s.ms })),
      result_manifest: out.manifest,
      result_pages: out.pages,
      tokens_in: 0,
      tokens_out: 0,
      credits_spent: 0,
      error: null,
      preview_url: null,
      created_at: new Date().toISOString(),
    };
    setRun(localRun);
    const ok = await simulate(mergeStages(localRun.stages));
    if (!ok) return;
    setStep("result");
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
      if (Date.now() - startedAt > 90_000) {
        setPanel({
          kind: "error",
          title: "Timed out waiting",
          message: "The run exceeded 90 seconds without finishing. It may still complete on the server — retry to start fresh.",
        });
        return;
      }
    }
  };

  const startRun = async (text: string) => {
    const input = {
      mode: genMode,
      prompt: text,
      style_direction: styleDir === "auto" ? null : styleDir,
    };
    try {
      const r = await api.createGeneration(input);
      if (cancelledRef.current) return;
      if (dataMode === "demo") {
        setRun(r);
        const ok = await simulate(mergeStages(r.stages));
        if (!ok) return;
        void useAuth.getState().refresh();
        setStep("result");
        return;
      }
      await pollLive(r.id);
    } catch (e) {
      if (cancelledRef.current) return;
      if (e instanceof ApiError) {
        if (e.code === "demo_mode") {
          await runLocalEngine(text);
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

  const handleRun = () => {
    const text = prompt.trim();
    if (!text || balance < cost) return;
    cancelledRef.current = false;
    setPanel(null);
    setRun(null);
    setLocalIntent(null);
    setStages(initialStages());
    setStep("pipeline");
    void startRun(text);
  };

  const stepIndex = STEP_LABELS.indexOf(step);

  return (
    <div className="mx-auto w-full max-w-5xl p-5 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5">
        <div className="flex items-center gap-3">
          <h1 className="font-display text-2xl font-bold">Generate with AI</h1>
          {dataMode === "demo" ? <Badge tone="warning">demo data</Badge> : null}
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
          demo={dataMode === "demo"}
          onRun={handleRun}
        />
      ) : null}

      {step === "pipeline" ? (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
            <h2 className="font-display text-lg font-semibold">Pipeline</h2>
            <span className="font-mono text-2xs text-ink-muted">
              {genMode.replace(/_/g, " ")} · {cost} cr · balance {formatNumber(balance)}
            </span>
          </div>
          <StageList stages={stages} demoEngine={dataMode === "demo" || apiMode() === "demo"} />
          {panel ? (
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
          ) : null}
        </Card>
      ) : null}

      {step === "result" && run ? (
        <ResultStep key={run.id} run={run} localIntent={localIntent} onDiscard={backToBrief} />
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
