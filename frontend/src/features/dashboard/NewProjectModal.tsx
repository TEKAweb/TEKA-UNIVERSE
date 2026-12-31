import { useEffect, useState } from "react";
import { AlertTriangle, Figma, LayoutTemplate, Plus } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { MarketplaceTemplate, ProjectCategory } from "@/lib/types";
import { createEmptyManifest } from "@/lib/manifest";
import { STYLE_DIRECTIONS } from "@/lib/engine/registry";
import { useProjects } from "@/stores/projects";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/primitives";
import { themePaletteFor } from "./thumbnail";
import { cn } from "@/lib/utils";
import { useLocale, useT, localizedError, categoryLabel, formatNumber } from "@/i18n";

const CATEGORIES: ProjectCategory[] = ["website", "landing", "portfolio", "shop", "dashboard", "blog", "other"];

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}

export function NewProjectModal({ open, onClose, onCreated }: Props) {
  const t = useT();
  const locale = useLocale();
  const [source, setSource] = useState<"blank" | "figma" | "templates">("blank");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<ProjectCategory>("website");
  const [direction, setDirection] = useState("auto");
  const [figmaUrl, setFigmaUrl] = useState("");
  const [figmaToken, setFigmaToken] = useState("");
  const [templates, setTemplates] = useState<MarketplaceTemplate[] | null>(null);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [installing, setInstalling] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quota, setQuota] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSource("blank");
    setName("");
    setDescription("");
    setCategory("website");
    setDirection("auto");
    setFigmaUrl("");
    setFigmaToken("");
    setTemplates(null);
    setError(null);
    setQuota(false);
  }, [open]);

  /* the template catalog comes from the live marketplace API — real engine output */
  useEffect(() => {
    if (!open || source !== "templates" || templates || templatesLoading) return;
    setTemplatesLoading(true);
    // Persian callers see the Iranian templates first, with their badge
    api.marketplaceTemplates(locale)
      .then(setTemplates)
      .catch((e) => setError(localizedError(e)))
      .finally(() => setTemplatesLoading(false));
  }, [open, source, templates, templatesLoading]);

  const installTemplate = async (tpl: MarketplaceTemplate) => {
    if (installing) return;
    setInstalling(tpl.id);
    setError(null);
    setQuota(false);
    try {
      const created = await api.installTemplate(tpl.id);
      await useProjects.getState().load();
      toast("success", t("newProject.templateInstalled"), created.name);
      onCreated(created.id);
    } catch (e) {
      setError(localizedError(e));
      if (e instanceof ApiError && e.status === 422 && e.code === "quota_exceeded") setQuota(true);
    } finally {
      setInstalling(null);
    }
  };

  const submit = async () => {
    if (source === "figma") return void submitFigma();
    if (source === "templates") return; // installs are handled per template card
    const finalName = name.trim();
    if (!finalName) { setError(t("newProject.needName")); return; }
    setBusy(true);
    setError(null);
    setQuota(false);
    const desc = description.trim() || undefined;
    try {
      let id: string;
      if (direction === "auto") {
        const created = await useProjects.getState().create({ name: finalName, description: desc, category });
        id = created.id;
      } else {
        // A chosen direction presets the theme of an otherwise content-empty project.
        const manifest = createEmptyManifest();
        manifest.theme.direction = direction;
        manifest.theme.palette = { ...themePaletteFor(direction) };
        const created = await api.createProject({ name: finalName, description: desc, category, manifest });
        await useProjects.getState().load();
        id = created.id;
      }
      toast("success", t("newProject.created"), finalName);
      onCreated(id);
    } catch (e) {
      setError(localizedError(e));
      if (e instanceof ApiError && e.status === 422 && e.code === "quota_exceeded") setQuota(true);
    } finally {
      setBusy(false);
    }
  };

  const submitFigma = async () => {
    if (!figmaUrl.trim()) { setError(t("newProject.figma.needUrl")); return; }
    if (!figmaToken.trim()) { setError(t("newProject.figma.needToken")); return; }
    setBusy(true);
    setError(null);
    setQuota(false);
    try {
      const created = await api.importFigma({ url: figmaUrl.trim(), token: figmaToken.trim(), name: name.trim() || undefined });
      await useProjects.getState().load();
      toast("success", t("newProject.figma.imported"), t("newProject.figma.pagesMapped", { count: formatNumber(created.page_count) }));
      onCreated(created.id);
    } catch (e) {
      setError(localizedError(e));
      if (e instanceof ApiError && e.status === 422 && e.code === "quota_exceeded") setQuota(true);
    } finally {
      setBusy(false);
    }
  };

  const titleKey = source === "figma" ? "newProject.figma.title" : source === "templates" ? "newProject.templates.title" : "newProject.title";
  const descKey = source === "figma" ? "newProject.figma.description" : source === "templates" ? "newProject.templates.description" : "newProject.description";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t(titleKey)}
      description={t(descKey)}
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>{t("common.cancel")}</Button>
          <Button
            icon={source === "figma" ? <Figma className="size-4" /> : <Plus className="size-4" />}
            loading={busy}
            onClick={() => void submit()}
            disabled={source === "templates"}
          >
            {source === "figma" ? t("newProject.figma.import") : source === "templates" ? t("newProject.templates.pick") : t("newProject.create")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* source switch */}
        <div className="grid grid-cols-3 gap-2" role="tablist" aria-label={t("newProject.source")}>
          <button
            type="button"
            role="tab"
            aria-selected={source === "blank"}
            onClick={() => setSource("blank")}
            className={cn(
              "rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
              source === "blank" ? "border-violet/50 bg-violet/15 text-ink" : "border-line text-ink-muted hover:text-ink",
            )}
          >
            {t("newProject.startBlank")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={source === "templates"}
            onClick={() => setSource("templates")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
              source === "templates" ? "border-violet/50 bg-violet/15 text-ink" : "border-line text-ink-muted hover:text-ink",
            )}
          >
            <LayoutTemplate className="size-3.5" /> {t("newProject.templates.tab")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={source === "figma"}
            onClick={() => setSource("figma")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
              source === "figma" ? "border-violet/50 bg-violet/15 text-ink" : "border-line text-ink-muted hover:text-ink",
            )}
          >
            <Figma className="size-3.5" /> Figma
          </button>
        </div>

        {source === "templates" ? (
          <div className="max-h-80 space-y-2 overflow-y-auto pe-1">
            {templatesLoading ? (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
              </div>
            ) : templates?.length ? (
              templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className={cn(
                    "flex items-center gap-3 rounded-xl border bg-surface/50 p-3",
                    tpl.featured_iran ? "border-gold/40" : "border-line",
                  )}
                >
                  {/* real palette preview from the template's generated theme */}
                  <span
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-lg border border-line"
                    style={{ background: tpl.preview.palette.bg, borderRadius: Math.min(tpl.preview.radius, 14) }}
                    aria-hidden
                  >
                    <span className="size-4" style={{ background: tpl.preview.palette.accent, borderRadius: Math.min(tpl.preview.radius, 6) }} />
                  </span>
                  <div className="min-w-0 flex-1" dir={tpl.language === "fa" ? "rtl" : undefined}>
                    <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                      <span className="truncate">{tpl.name}</span>
                      {tpl.badge ? (
                        <span className="rounded-full border border-gold/40 bg-gold/10 px-1.5 py-0.5 text-2xs text-gold">
                          {tpl.badge}
                        </span>
                      ) : null}
                    </p>
                    <p className="truncate text-2xs text-ink-muted">{tpl.description}</p>
                    <p className="mt-1 flex gap-2 font-mono text-2xs text-ink-muted/80">
                      <span>{tpl.style_direction}</span>
                      <span>·</span>
                      <span>{t("newProject.templates.pages", { count: formatNumber(tpl.page_count, locale) })}</span>
                      <span>·</span>
                      <span>{t("newProject.templates.blocks", { count: formatNumber(tpl.block_count, locale) })}</span>
                      {tpl.preview.direction === "rtl" ? (
                        <>
                          <span>·</span>
                          <span>{t("common.persian")}</span>
                        </>
                      ) : null}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    loading={installing === tpl.id}
                    disabled={Boolean(installing) && installing !== tpl.id}
                    onClick={() => void installTemplate(tpl)}
                  >
                    {t("newProject.templates.install")}
                  </Button>
                </div>
              ))
            ) : (
              <p className="py-8 text-center text-xs text-ink-muted">{t("newProject.templates.empty")}</p>
            )}
          </div>
        ) : source === "figma" ? (
          <>
            <div>
              <Label>{t("newProject.figma.url")}</Label>
              <Input
                value={figmaUrl}
                onChange={(e) => setFigmaUrl(e.target.value)}
                placeholder="https://www.figma.com/design/AbCdEf…/Portfolio"
                dir="ltr"
                className="text-start"
                autoFocus
              />
            </div>
            <div>
              <Label hint={t("newProject.figma.tokenHint")}>{t("newProject.figma.token")}</Label>
              <Input
                type="password"
                value={figmaToken}
                onChange={(e) => setFigmaToken(e.target.value)}
                placeholder="figu_…"
                dir="ltr"
                className="text-start"
              />
            </div>
            <div>
              <Label hint={t("common.optional")}>{t("newProject.figma.name")}</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("newProject.figma.namePlaceholder")} />
            </div>
          </>
        ) : (
          <>
            <div>
              <Label>{t("newProject.name")}</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("newProject.namePlaceholder")}
                autoFocus
                onKeyDown={(e) => { if (e.key === "Enter" && !busy) void submit(); }}
              />
            </div>
            <div>
              <Label hint={t("common.optional")}>{t("newProject.description")}</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t("newProject.descriptionPlaceholder")}
                className="min-h-16"
                rows={2}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>{t("dashboard.category")}</Label>
                <Select value={category} onChange={(e) => setCategory(e.target.value as ProjectCategory)}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}
                </Select>
              </div>
              <div>
                <Label hint={t("newProject.directionHint")}>{t("newProject.direction")}</Label>
                <Select value={direction} onChange={(e) => setDirection(e.target.value)}>
                  <option value="auto">{t("newProject.directionAuto")}</option>
                  {Object.entries(STYLE_DIRECTIONS).map(([key, def]) => (
                    <option key={key} value={key}>{def.label}</option>
                  ))}
                </Select>
              </div>
            </div>
          </>
        )}

        {error ? (
          <div className="rounded-lg border border-danger/40 bg-danger/10 p-3">
            <p className="flex items-center gap-2 text-xs text-danger">
              <AlertTriangle className="size-3.5 shrink-0" />
              {error}
            </p>
            {quota ? (
              <p className="mt-1.5 text-2xs text-ink-muted">{t("newProject.quotaNote")}</p>
            ) : null}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
