import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowRight, Coins, FileText, Save, Tag, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { GenerationRun, ProjectCategory } from "@/lib/types";
import type { Intent } from "@/lib/engine/generator";
import type { StyleDirection } from "@/lib/engine/registry";
import { generateManifest } from "@/lib/engine/generator";
import { manifestToHtml } from "@/lib/manifestToHtml";
import { useAuth } from "@/stores/auth";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Input";
import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { formatNumber } from "@/lib/utils";
import { prettyKey } from "./pipeline";

const CATEGORIES: ProjectCategory[] = ["website", "landing", "portfolio", "shop", "dashboard", "blog", "other"];

interface Props {
  run: GenerationRun;
  localIntent: Intent | null;
  onDiscard: () => void;
}

export function ResultStep({ run, localIntent, onDiscard }: Props) {
  const { mode, wallet } = useAuth();
  const navigate = useNavigate();
  const manifest = run.result_manifest;

  const intent = useMemo<Intent | null>(() => {
    if (localIntent) return localIntent;
    if (!run.prompt) return null;
    try {
      return generateManifest({ prompt: run.prompt, styleDirection: (run.style_direction ?? null) as StyleDirection | null }).intent;
    } catch {
      return null;
    }
  }, [localIntent, run]);

  const [name, setName] = useState(intent?.brand ? `${intent.brand} Site` : "New project");
  const [category, setCategory] = useState<ProjectCategory>("website");
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const html = useMemo<string | null>(() => {
    if (!manifest || manifest.pages.length === 0) return null;
    try {
      return manifestToHtml(manifest, manifest.pages[0].id, { mode: "static" });
    } catch {
      return null;
    }
  }, [manifest]);

  const pages = run.result_pages ?? (manifest ? manifest.pages.map((p) => p.name) : []);
  const engineDerived = Boolean(localIntent) || mode === "demo";

  const accept = async (thenNavigate: boolean) => {
    if (!manifest || saving) return;
    const finalName = name.trim();
    if (!finalName) { setSaveError("Give the project a name first."); return; }
    setSaving(true);
    setSaveError(null);
    try {
      const project = run.id.startsWith("local_")
        ? await api.createProject({ name: finalName, category, manifest })
        : await api.acceptGeneration(run.id, finalName, category);
      toast("success", thenNavigate ? "Opening in Studio" : "Project saved", project.name);
      void useAuth.getState().refresh();
      if (thenNavigate) {
        navigate(`/studio/${project.id}`);
      } else {
        setSavedId(project.id);
      }
    } catch (e) {
      if (e instanceof ApiError) {
        const extra = e.code === "quota_exceeded" ? " — plan switching activates with payment integration" : "";
        setSaveError(`${e.message}${extra}`);
      } else {
        setSaveError("Could not save the project.");
      }
    } finally {
      setSaving(false);
    }
  };

  const chips: { label: string; value: string }[] = [];
  if (intent?.brand) chips.push({ label: "brand", value: intent.brand });
  if (intent?.industry) chips.push({ label: "industry", value: prettyKey(intent.industry) });
  if (manifest?.theme.direction) chips.push({ label: "direction", value: prettyKey(manifest.theme.direction) });
  chips.push({ label: "language", value: run.language === "fa" ? "Persian · RTL" : "English" });

  const slug = (name.trim() || "preview").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const address = `teka.local/${slug || "preview"}`;

  return (
    <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
      {/* summary */}
      <Card className="h-fit space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-lg font-semibold">Result</h2>
          {mode === "demo" ? <Badge tone="warning">demo data</Badge> : null}
          {run.driver ? <Badge tone="violet" className="font-mono">{run.driver}</Badge> : null}
        </div>

        <div className="flex items-center justify-between rounded-lg border border-line bg-surface-2/50 px-3 py-2 text-xs">
          <span className="flex items-center gap-1.5 text-ink-muted"><Coins className="size-3.5" aria-hidden /> Credits spent</span>
          <span className="font-mono">
            {formatNumber(run.credits_spent)}
            {run.credits_spent === 0 ? <span className="text-ink-muted"> · not charged (local run)</span> : null}
          </span>
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-ink-muted">Pages ({pages.length})</p>
          <ul className="space-y-1">
            {pages.map((p) => (
              <li key={p} className="flex items-center gap-2 text-sm">
                <FileText className="size-3.5 shrink-0 text-cyber-soft" aria-hidden />
                {p}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-ink-muted">
            Intent
            <span className="ms-1.5 font-normal text-2xs text-ink-muted/70">
              {engineDerived ? "extracted by teka-local-v1" : "estimated locally from the prompt"}
            </span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {chips.map((chip) => (
              <Badge key={chip.label} tone="violet">{chip.label}: {chip.value}</Badge>
            ))}
          </div>
        </div>

        <div className="space-y-3 border-t border-line pt-4">
          <div>
            <Label hint="editable">Project name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label>Category</Label>
            <Select value={category} onChange={(e) => setCategory(e.target.value as ProjectCategory)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </div>
        </div>

        {saveError ? (
          <div className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-xs text-danger">
            <p className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {saveError}
            </p>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {savedId ? (
            <Button icon={<ArrowRight className="size-4" />} onClick={() => navigate(`/studio/${savedId}`)}>
              Open in Studio
            </Button>
          ) : (
            <Button loading={saving} icon={<ArrowRight className="size-4" />} onClick={() => void accept(true)}>
              Open in Studio
            </Button>
          )}
          <Button
            variant="outline"
            disabled={saving || savedId !== null || !manifest}
            icon={<Save className="size-4" />}
            onClick={() => void accept(false)}
          >
            {savedId ? "Saved" : "Save as project"}
          </Button>
          <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={onDiscard}>
            Discard
          </Button>
        </div>
        {wallet ? (
          <p className="text-2xs text-ink-muted">Wallet after runs: {formatNumber(wallet.balance)} credits.</p>
        ) : null}
      </Card>

      {/* live preview */}
      <Card className="overflow-hidden p-0">
        <div className="flex h-9 items-center gap-2 border-b border-line bg-surface-2/60 px-3">
          <span className="size-2.5 rounded-full bg-danger/70" aria-hidden />
          <span className="size-2.5 rounded-full bg-warning/70" aria-hidden />
          <span className="size-2.5 rounded-full bg-success/70" aria-hidden />
          <span className="ms-3 flex min-w-0 items-center gap-1.5 rounded-md border border-line bg-bg-2 px-2.5 py-0.5 font-mono text-2xs text-ink-muted">
            <Tag className="size-3 shrink-0" aria-hidden />
            <span className="truncate">{address}</span>
          </span>
          <span className="ms-auto shrink-0 text-2xs text-ink-muted">scaled 75%</span>
        </div>
        <div className="relative h-[560px] overflow-hidden">
          {html ? (
            <div
              className="absolute start-0 top-0 origin-top-left"
              style={{ width: "133.333%", height: "133.333%", transform: "scale(0.75)" }}
            >
              <iframe
                title="Generated site preview"
                srcDoc={html}
                sandbox=""
                className="h-full w-full border-0 bg-white"
              />
            </div>
          ) : (
            <EmptyState
              title="Preview unavailable"
              description="The run did not return a renderable manifest."
            />
          )}
        </div>
      </Card>
    </div>
  );
}
