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
import { useT, formatNumber, localizedError, categoryLabel } from "@/i18n";
import { prettyKey } from "./pipeline";

const CATEGORIES: ProjectCategory[] = ["website", "landing", "portfolio", "shop", "dashboard", "blog", "other"];

interface Props {
  run: GenerationRun;
  onDiscard: () => void;
}

export function ResultStep({ run, onDiscard }: Props) {
  const { wallet } = useAuth();
  const navigate = useNavigate();
  const manifest = run.result_manifest;

  const intent = useMemo<Intent | null>(() => {
    if (!run.prompt) return null;
    try {
      return generateManifest({ prompt: run.prompt, styleDirection: (run.style_direction ?? null) as StyleDirection | null }).intent;
    } catch {
      return null;
    }
  }, [run]);

  const t = useT();
  const [name, setName] = useState(intent?.brand ? t("result.brandSite", { brand: intent.brand }) : t("result.newProject"));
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

  const accept = async (thenNavigate: boolean) => {
    if (!manifest || saving) return;
    const finalName = name.trim();
    if (!finalName) { setSaveError(t("newProject.needName")); return; }
    setSaving(true);
    setSaveError(null);
    try {
      const project = await api.acceptGeneration(run.id, finalName, category);
      toast("success", thenNavigate ? t("result.opening") : t("result.saved"), project.name);
      void useAuth.getState().refresh();
      if (thenNavigate) {
        navigate(`/studio/${project.id}`);
      } else {
        setSavedId(project.id);
      }
    } catch (e) {
      if (e instanceof ApiError) {
        setSaveError(e.code === "quota_exceeded" ? `${localizedError(e)}${t("project.quotaNote")}` : localizedError(e));
      } else {
        setSaveError(t("errors.server_error"));
      }
    } finally {
      setSaving(false);
    }
  };

  const chips: { label: string; value: string }[] = [];
  if (intent?.brand) chips.push({ label: t("result.chip.brand"), value: intent.brand });
  if (intent?.industry) chips.push({ label: t("result.chip.industry"), value: prettyKey(intent.industry) });
  if (manifest?.theme.direction) chips.push({ label: t("result.chip.direction"), value: prettyKey(manifest.theme.direction) });
  chips.push({ label: t("result.chip.language"), value: run.language === "fa" ? t("result.chip.fa") : t("result.chip.en") });

  const slug = (name.trim() || "preview").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const address = `teka.local/${slug || "preview"}`;

  return (
    <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
      {/* summary */}
      <Card className="h-fit space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-lg font-semibold">{t("result.title")}</h2>
          {run.driver ? <Badge tone="violet" className="font-mono">{run.driver}</Badge> : null}
        </div>
        {run.driver === "teka-local-v1" ? (
          <p className="rounded-lg border border-line bg-surface-2/50 px-3 py-2 text-2xs leading-relaxed text-ink-muted">
            {t("result.localEngine")}
          </p>
        ) : null}

        <div className="flex items-center justify-between rounded-lg border border-line bg-surface-2/50 px-3 py-2 text-xs">
          <span className="flex items-center gap-1.5 text-ink-muted"><Coins className="size-3.5" aria-hidden /> {t("result.creditsSpent")}</span>
          <span className="font-mono">
            {formatNumber(run.credits_spent)}
          </span>
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-ink-muted">{t("result.pages", { count: formatNumber(pages.length) })}</p>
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
            {t("result.intent")}
            <span className="ms-1.5 font-normal text-2xs text-ink-muted/70">{t("result.intentHint")}</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {chips.map((chip) => (
              <Badge key={chip.label} tone="violet">{chip.label}: {chip.value}</Badge>
            ))}
          </div>
        </div>

        <div className="space-y-3 border-t border-line pt-4">
          <div>
            <Label hint={t("result.editable")}>{t("project.nameLabel")}</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label>{t("dashboard.category")}</Label>
            <Select value={category} onChange={(e) => setCategory(e.target.value as ProjectCategory)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}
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
              {t("result.openInStudio")}
            </Button>
          ) : (
            <Button loading={saving} icon={<ArrowRight className="size-4" />} onClick={() => void accept(true)}>
              {t("result.openInStudio")}
            </Button>
          )}
          <Button
            variant="outline"
            disabled={saving || savedId !== null || !manifest}
            icon={<Save className="size-4" />}
            onClick={() => void accept(false)}
          >
            {savedId ? t("result.saved") : t("result.saveAs")}
          </Button>
          <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={onDiscard}>
            {t("result.discard")}
          </Button>
        </div>
        {wallet ? (
          <p className="text-2xs text-ink-muted">{t("result.walletAfter", { count: formatNumber(wallet.balance) })}</p>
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
            <span className="truncate" dir="ltr">{address}</span>
          </span>
          <span className="ms-auto shrink-0 text-2xs text-ink-muted">{t("result.scaled")}</span>
        </div>
        <div className="relative h-[560px] overflow-hidden">
          {html ? (
            <div
              className="absolute start-0 top-0 origin-top-left rtl:origin-top-right"
              style={{ width: "133.333%", height: "133.333%", transform: "scale(0.75)" }}
            >
              <iframe
                title={t("result.previewTitle")}
                srcDoc={html}
                sandbox=""
                className="h-full w-full border-0 bg-white"
              />
            </div>
          ) : (
            <EmptyState
              title={t("result.previewUnavailable")}
              description={t("result.previewUnavailableBody")}
            />
          )}
        </div>
      </Card>
    </div>
  );
}
