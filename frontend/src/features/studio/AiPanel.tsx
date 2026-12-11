import { useCallback, useEffect, useRef, useState } from "react";
import {
  BotMessageSquare as AgentIcon, Check, ChevronRight, Gauge, PencilLine, Play, ShieldCheck,
  Sparkles, Wand2, X, XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useEditor } from "@/stores/editor";
import { toast } from "@/stores/toast";
import { api } from "@/lib/api";
import type { AgentRun, CriticReport } from "@/lib/types";
import type { Manifest } from "@/lib/manifest";
import { cn, uid } from "@/lib/utils";
import { errText, type PushLog } from "./shared";

/**
 * AiPanel — the AI Builder surface inside the Visual Studio:
 *   · Edit  — one natural-language sentence → a structure-preserving, versioned change
 *   · Critic — TEKA Design Intelligence: a real audit with one-click fixes
 *   · Agent — audit → plan → approval → executed diff
 * Every action runs server-side against the real manifest and every apply is
 * undoable on the canvas.
 */

type Tab = "edit" | "critic" | "agent";

const SEVERITY_STYLE: Record<string, string> = {
  critical: "text-danger border-danger/30 bg-danger/10",
  warning: "text-warning border-warning/30 bg-warning/10",
  info: "text-ink-muted border-line bg-surface-2/60",
};

const EXAMPLES = [
  "add a pricing section",
  "add a faq",
  "make it luxury",
  "remove the features section",
  "یک بخش نظرات اضافه کن",
];

export function AiPanel({ open, onClose, onLog }: { open: boolean; onClose: () => void; onLog: PushLog }) {
  const [tab, setTab] = useState<Tab>("edit");

  return (
    <aside
      className={cn(
        "absolute inset-y-0 end-0 z-30 flex w-[400px] max-w-[94vw] flex-col border-s border-line bg-bg-2/95 backdrop-blur-xl shadow-e3 transition-transform duration-300",
        open ? "translate-x-0" : "translate-x-full rtl:-translate-x-full",
      )}
      aria-hidden={!open}
    >
      {/* header */}
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line px-4">
        <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-violet to-cyber text-white shadow-glow-violet">
          <Sparkles className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-tight">TEKA AI Builder</p>
          <p className="text-2xs text-ink-muted leading-tight">edit · design intelligence · agent</p>
        </div>
        <button className="ms-auto grid size-8 place-items-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors" onClick={onClose} aria-label="Close AI panel">
          <X className="size-4" />
        </button>
      </div>

      {/* tabs */}
      <div className="flex shrink-0 gap-1 border-b border-line px-3 py-2" role="tablist" aria-label="AI tools">
        {([
          { key: "edit", label: "Edit", Icon: Wand2 },
          { key: "critic", label: "Critic", Icon: Gauge },
          { key: "agent", label: "Agent", Icon: AgentIcon },
        ] as const).map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              "flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-2xs font-medium transition-colors",
              tab === key ? "bg-violet/15 text-violet-soft border border-violet/30" : "text-ink-muted hover:text-ink border border-transparent hover:bg-surface-2/60",
            )}
          >
            <Icon className="size-3.5" /> {label}
          </button>
        ))}
      </div>

      {tab === "edit" ? <EditTab onLog={onLog} /> : null}
      {tab === "critic" ? <CriticTab onLog={onLog} /> : null}
      {tab === "agent" ? <AgentTab onLog={onLog} /> : null}
    </aside>
  );
}

/* ─────────────────────────── Edit tab ─────────────────────────── */

function EditTab({ onLog }: { onLog: PushLog }) {
  const projectId = useEditor((s) => s.projectId);
  const activePageId = useEditor((s) => s.activePageId);
  const replaceManifest = useEditor((s) => s.replaceManifest);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<{ id: string; instruction: string; applied: string[]; driver: string }[]>([]);

  const submit = async () => {
    const instruction = draft.trim();
    if (!projectId || !instruction || busy) return;
    setBusy(true);
    try {
      const result = await api.aiEdit(projectId, instruction, activePageId);
      // server is the source of truth — land the versioned manifest on the canvas (undoable)
      replaceManifest(result.manifest as Manifest, `ai edit: ${instruction}`);
      setHistory((prev) => [{ id: uid("ae"), instruction, applied: result.applied, driver: result.driver }, ...prev].slice(0, 10));
      setDraft("");
      toast("success", "Edit applied", `${result.applied.length} change(s) — saved as version ${result.version}. Ctrl+Z to undo.`);
      onLog(`ai edit (${result.driver}) — ${result.applied.join(" · ")}`, "success");
    } catch (err) {
      toast("error", "Edit failed", errText(err));
      onLog(`ai edit failed — ${errText(err)}`, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {history.length === 0 ? (
          <div className="space-y-3 pt-6 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-violet/10 border border-violet/25 text-violet-soft">
              <PencilLine className="size-5" />
            </span>
            <p className="text-sm font-medium">Edit by sentence</p>
            <p className="text-xs text-ink-muted leading-relaxed px-2">
              One instruction in, one honest diff out — the server patches the real manifest,
              versions it, and never touches what you did not ask for.
            </p>
          </div>
        ) : history.map((h) => (
          <div key={h.id} className="rounded-xl border border-line bg-surface/80 px-3 py-2.5 space-y-1.5">
            <p className="text-xs font-medium text-ink">{h.instruction}</p>
            <ul className="space-y-0.5">
              {h.applied.map((a, i) => (
                <li key={i} className="flex gap-1.5 text-xs text-success"><Check className="size-3 shrink-0 mt-0.5" />{a}</li>
              ))}
            </ul>
            <p className="font-mono text-2xs text-ink-muted">{h.driver}</p>
          </div>
        ))}
      </div>

      <div className="shrink-0 border-t border-line px-4 py-3">
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLES.map((ex) => (
            <button key={ex} disabled={busy} onClick={() => { setDraft(ex); }}
              className="inline-flex items-center gap-1 text-2xs text-ink-muted/80 hover:text-violet-soft transition-colors disabled:opacity-40">
              <Play className="size-2.5" /> {ex}
            </button>
          ))}
        </div>
      </div>

      <div className="shrink-0 border-t border-line p-3">
        <div className="flex items-center gap-2">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void submit(); } }}
            placeholder="e.g. add a testimonials section…"
            disabled={busy || !projectId}
          />
          <Button size="icon" loading={busy} onClick={() => void submit()} disabled={!draft.trim()} aria-label="Apply edit">
            {!busy ? <Sparkles className="size-4" /> : null}
          </Button>
        </div>
        <p className="mt-2 text-2xs text-ink-muted">Costs 15 credits · versioned · undoable</p>
      </div>
    </>
  );
}

/* ─────────────────────────── Critic tab ─────────────────────────── */

function CriticTab({ onLog }: { onLog: PushLog }) {
  const projectId = useEditor((s) => s.projectId);
  const replaceManifest = useEditor((s) => s.replaceManifest);
  const [report, setReport] = useState<CriticReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const run = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const r = await api.critic(projectId);
      setReport(r);
      setSelected(r.fixes.map((f) => f.code));
      onLog(`critic — score ${r.score}, ${r.findings.length} finding(s)`, r.findings.some((f) => f.severity === "critical") ? "warn" : "success");
    } catch (err) {
      toast("error", "Audit failed", errText(err));
      onLog(`critic failed — ${errText(err)}`, "error");
    } finally {
      setLoading(false);
    }
  }, [projectId, onLog]);

  useEffect(() => { void run(); }, [run]);

  const apply = async () => {
    if (!projectId || !selected.length) return;
    setApplying(true);
    try {
      const result = await api.criticApply(projectId, selected);
      replaceManifest(result.manifest as Manifest, `critic fixes: ${result.applied.join(", ")}`);
      setReport(result.critique);
      toast("success", "Fixes applied", `${result.changes.join(" · ")} — version ${result.version}.`);
      onLog(`critic apply — ${result.applied.join(", ")} as version ${result.version}`, "success");
    } catch (err) {
      toast("error", "Fix failed", errText(err));
      onLog(`critic apply failed — ${errText(err)}`, "error");
    } finally {
      setApplying(false);
    }
  };

  const scoreTone = !report ? "" : report.score >= 85 ? "text-success" : report.score >= 60 ? "text-warning" : "text-danger";

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {loading && !report ? (
          <div className="grid place-items-center pt-10">
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <span className="size-3.5 rounded-full border-2 border-line-strong border-t-violet animate-spin" />
              Auditing the real manifest…
            </div>
          </div>
        ) : report ? (
          <>
            <div className="flex items-center gap-4 rounded-xl border border-line bg-surface/80 px-4 py-3">
              <div className="text-center">
                <p className={cn("font-display text-3xl font-bold", scoreTone)}>{report.score}</p>
                <p className="text-2xs text-ink-muted">design score</p>
              </div>
              <div className="min-w-0 flex-1 space-y-1 text-2xs text-ink-muted">
                <p>{report.findings.length} finding(s) · {report.fixes.length} fixable</p>
                <p>compile: {report.compile_ok ? "clean" : "failed"}</p>
                <button className="inline-flex items-center gap-1 text-violet-soft hover:underline" onClick={() => void run()} disabled={loading}>
                  <Play className="size-2.5" /> re-run audit
                </button>
              </div>
            </div>

            {report.findings.length === 0 ? (
              <div className="rounded-xl border border-success/30 bg-success/10 px-3 py-2.5 text-xs text-success flex items-center gap-2">
                <ShieldCheck className="size-4" /> No findings — the design passes every check.
              </div>
            ) : report.findings.map((f, i) => (
              <div key={i} className={cn("rounded-xl border px-3 py-2 space-y-1", SEVERITY_STYLE[f.severity])}>
                <div className="flex items-center gap-2">
                  <Badge tone={f.severity === "critical" ? "danger" : f.severity === "warning" ? "warning" : "neutral"}>{f.severity}</Badge>
                  <span className="font-mono text-2xs opacity-70">{f.code}</span>
                </div>
                <p className="text-xs leading-relaxed">{f.message}</p>
              </div>
            ))}
          </>
        ) : null}
      </div>

      {report && report.fixes.length > 0 ? (
        <div className="shrink-0 border-t border-line px-4 py-3 space-y-2">
          <p className="text-2xs font-semibold uppercase tracking-wider text-ink-muted">One-click fixes</p>
          <div className="space-y-1.5">
            {report.fixes.map((fix) => (
              <label key={fix.code} className="flex items-center gap-2 text-xs text-ink">
                <input
                  type="checkbox"
                  className="accent-[rgb(var(--tk-violet))]"
                  checked={selected.includes(fix.code)}
                  onChange={(e) => setSelected((prev) => e.target.checked ? [...prev, fix.code] : prev.filter((c) => c !== fix.code))}
                />
                {fix.label}
              </label>
            ))}
          </div>
          <Button variant="primary" size="sm" className="w-full" loading={applying} disabled={!selected.length} onClick={() => void apply()}>
            Apply {selected.length} fix(es) as a new version
          </Button>
        </div>
      ) : null}
    </>
  );
}

/* ─────────────────────────── Agent tab ─────────────────────────── */

function AgentTab({ onLog }: { onLog: PushLog }) {
  const projectId = useEditor((s) => s.projectId);
  const replaceManifest = useEditor((s) => s.replaceManifest);
  const [run, setRun] = useState<AgentRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [approved, setApproved] = useState<string[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    if (loaded.current || !projectId) return;
    loaded.current = true;
    api.agentLatest(projectId)
      .then((r) => {
        if (r) { setRun(r); setApproved(r.plan.filter((p) => p.risk === "safe").map((p) => p.id)); }
      })
      .catch(() => { /* no run yet — the empty state shows the entry point */ });
  }, [projectId]);

  const start = async () => {
    if (!projectId) return;
    setBusy(true);
    try {
      const r = await api.agentStart(projectId);
      setRun(r);
      setApproved(r.plan.filter((p) => p.risk === "safe").map((p) => p.id));
      onLog(`agent — audit done, ${r.plan.length} step(s) proposed, ${r.findings.length} finding(s)`, "info");
    } catch (err) {
      const e = err as { code?: string };
      if (e.code === "agent_active") toast("info", "Already running", "An agent plan is awaiting your approval below.");
      else toast("error", "Agent failed", errText(err));
      onLog(`agent start failed — ${errText(err)}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const execute = async (stepIds?: string[]) => {
    if (!run) return;
    setBusy(true);
    try {
      const done = await api.agentExecute(run.id, stepIds);
      setRun(done);
      if (done.executed?.version) {
        // the server wrote the new version — land it on the canvas as an undoable step
        const project = await api.project(projectId!);
        replaceManifest(project.manifest as Manifest, `agent: ${done.executed.changes.slice(0, 2).join(", ")}`);
        toast("success", "Agent finished", `${done.executed.applied.length} fix(es) applied as version ${done.executed.version}.`);
        onLog(`agent execute — ${done.executed.changes.join(" · ")}`, "success");
      } else {
        toast("info", "Nothing approved", done.executed?.note ?? "The project was not modified.");
        onLog("agent execute — nothing approved", "warn");
      }
    } catch (err) {
      toast("error", "Execute failed", errText(err));
      onLog(`agent execute failed — ${errText(err)}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const dismiss = async () => {
    if (!run) return;
    setBusy(true);
    try {
      const done = await api.agentDismiss(run.id);
      setRun(done);
      onLog("agent run dismissed", "info");
    } catch (err) {
      toast("error", "Dismiss failed", errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {!run ? (
          <div className="space-y-3 pt-6 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-cyber/10 border border-cyber/25 text-cyber">
              <AgentIcon className="size-5" />
            </span>
            <p className="text-sm font-medium">A careful teammate</p>
            <p className="text-xs text-ink-muted leading-relaxed px-2">
              The agent audits the whole project, proposes an ordered fix plan and waits for your
              approval — nothing is applied behind your back, and the executed diff lands as a version.
            </p>
            <Button variant="primary" size="sm" loading={busy} onClick={() => void start()} icon={<Play className="size-3.5" />}>
              Run the agent
            </Button>
          </div>
        ) : (
          <>
            {/* pipeline steps */}
            <div className="rounded-xl border border-line bg-surface/80 px-3 py-2.5 space-y-1">
              {run.steps.map((s, i) => (
                <p key={i} className="flex items-center gap-2 text-2xs text-ink-muted">
                  <ChevronRight className="size-3 text-violet-soft" />
                  <span className="font-mono uppercase">{s.key}</span>
                  <span className="min-w-0 flex-1 truncate">{s.detail}</span>
                  {s.ms > 0 ? <span className="font-mono">{(s.ms / 1000).toFixed(2)}s</span> : null}
                </p>
              ))}
            </div>

            {run.plan.length > 0 && run.status === "awaiting_approval" ? (
              <div className="space-y-1.5">
                <p className="text-2xs font-semibold uppercase tracking-wider text-ink-muted">Proposed plan — approve steps</p>
                {run.plan.map((step) => (
                  <label key={step.id} className="flex items-start gap-2 rounded-lg border border-line bg-surface/70 px-3 py-2 text-xs">
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-[rgb(var(--tk-violet))]"
                      checked={approved.includes(step.id)}
                      onChange={(e) => setApproved((prev) => e.target.checked ? [...prev, step.id] : prev.filter((id) => id !== step.id))}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-ink">{step.label}</span>
                      <span className="block text-2xs text-ink-muted">{step.affects} finding(s) · risk {step.risk}</span>
                    </span>
                  </label>
                ))}
              </div>
            ) : null}

            {run.status !== "awaiting_approval" ? (
              <div className="rounded-xl border border-line bg-surface/80 px-3 py-2.5 space-y-1">
                <p className="text-xs font-medium flex items-center gap-1.5">
                  {run.status === "completed" ? <Check className="size-3.5 text-success" /> : <XCircle className="size-3.5 text-ink-muted" />}
                  run {run.status}
                </p>
                {run.executed?.changes?.length ? (
                  <ul className="space-y-0.5">
                    {run.executed.changes.map((c, i) => (
                      <li key={i} className="flex gap-1.5 text-xs text-success"><Check className="size-3 shrink-0 mt-0.5" />{c}</li>
                    ))}
                  </ul>
                ) : null}
                {run.executed?.note ? <p className="text-2xs text-ink-muted">{run.executed.note}</p> : null}
              </div>
            ) : null}
          </>
        )}
      </div>

      {run?.status === "awaiting_approval" ? (
        <div className="shrink-0 border-t border-line p-3 flex gap-2">
          <Button variant="primary" size="sm" className="flex-1" loading={busy} disabled={!approved.length} onClick={() => void execute(approved)}>
            Execute {approved.length} step(s)
          </Button>
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void dismiss()}>Dismiss</Button>
        </div>
      ) : run ? (
        <div className="shrink-0 border-t border-line p-3">
          <Button variant="outline" size="sm" className="w-full" loading={busy} onClick={() => void start()} icon={<Play className="size-3.5" />}>
            Run a fresh audit
          </Button>
        </div>
      ) : null}
    </>
  );
}
