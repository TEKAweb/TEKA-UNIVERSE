import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Sparkles, XCircle } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { GenerationMode, GenerationRun } from "@/lib/types";
import { useAuth } from "@/stores/auth";
import { sleep } from "@/lib/utils";
import { useT, formatNumber, localizedError } from "@/i18n";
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
  const t = useT();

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
        title: cur.status === "canceled" ? t("generate.runCanceled") : t("generate.runStatus", { status: cur.status }),
        message: cur.status === "canceled" ? t("generate.canceledMessage") : (cur.error ?? t("generate.endedNoResult")),
      });
      setRun(cur);
    } catch (e) {
      setPanel({
        kind: "error",
        title: t("generate.couldNotCancel"),
        message: e instanceof ApiError ? localizedError(e) : t("generate.cancelUnexpected"),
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
          title: t("generate.lostConnection"),
          message: e instanceof ApiError
            ? (e.status === 0 ? t("generate.pollingOffline") : localizedError(e))
            : t("generate.pollingError"),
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
          title: t("generate.runStatus", { status: cur.status }),
          message: cur.error ?? t("generate.endedNoResult"),
        });
        return;
      }
      if (Date.now() - startedAt > 240_000) {
        setPanel({
          kind: "error",
          title: t("generate.timedOut"),
          message: t("generate.timedOutBody"),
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
            title: t("generate.starAway"),
            message: t("generate.starAwayBody"),
          });
          return;
        }
        if (e.status === 402) {
          setPanel({
            kind: "credits",
            title: t("generate.notEnoughCredits"),
            message: t("generate.notEnoughBody", { cost: formatNumber(cost), balance: formatNumber(balance) }),
          });
          return;
        }
        if (e.status === 422) {
          setPanel({ kind: "quota", title: t("generate.rejected"), message: localizedError(e) });
          return;
        }
        setPanel({
          kind: "error",
          title: t("generate.couldNotStart"),
          message: e.status === 0 ? t("errors.network_unreachable") : localizedError(e),
        });
        return;
      }
      setPanel({ kind: "error", title: t("generate.couldNotStart"), message: t("errors.server_error") });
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
          <h1 className="font-display text-2xl font-bold">{t("nav.generate")}</h1>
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
                <span className="font-mono">{i + 1}</span> {t(`generate.step.${label}`)}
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
            <h2 className="font-display text-lg font-semibold">{t("generate.pipeline")}</h2>
            <div className="flex items-center gap-3">
              <span className="font-mono text-2xs text-ink-muted">
                {t(`generate.mode.${genMode}`)} · {t("generate.creditsShort", { count: formatNumber(cost) })} · {t("generate.balance", { count: formatNumber(balance) })}
              </span>
              {run && (run.status === "queued" || run.status === "running") && !panel ? (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<XCircle className="size-3.5" />}
                  onClick={() => void cancelRun()}
                  disabled={cancelling}
                >
                  {cancelling ? t("generate.canceling") : t("generate.cancelRun")}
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
                  <Button variant="outline" size="sm" icon={<ArrowLeft className="size-3.5 rtl:rotate-180" />} onClick={backToBrief}>
                    {t("generate.backToBrief")}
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
                    {t("generate.backToBrief")}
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
          {t("generate.keepTabOpen")}
        </p>
      ) : null}
    </div>
  );
}
