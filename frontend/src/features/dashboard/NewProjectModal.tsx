import { useEffect, useState } from "react";
import { AlertTriangle, Figma, LayoutTemplate, Plus } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { MarketplaceTemplate, ProjectCategory } from "@/lib/types";
import { createEmptyManifest } from "@/lib/manifest";
import { STYLE_DIRECTIONS } from "@/lib/engine/registry";
import { useProjects } from "@/stores/projects";
import { useAuth } from "@/stores/auth";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/primitives";
import { themePaletteFor } from "./thumbnail";
import { cn } from "@/lib/utils";

const CATEGORIES: ProjectCategory[] = ["website", "landing", "portfolio", "shop", "dashboard", "blog", "other"];

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}

export function NewProjectModal({ open, onClose, onCreated }: Props) {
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
    api.marketplaceTemplates(useAuth.getState().user?.locale ?? "en")
      .then(setTemplates)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Could not load the template catalog."))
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
      toast("success", "Template installed", created.name);
      onCreated(created.id);
    } catch (e) {
      if (e instanceof ApiError) {
        setError(e.message);
        if (e.status === 422 && e.code === "quota_exceeded") setQuota(true);
      } else {
        setError("Could not install the template.");
      }
    } finally {
      setInstalling(null);
    }
  };

  const submit = async () => {
    if (source === "figma") return void submitFigma();
    if (source === "templates") return; // installs are handled per template card
    const finalName = name.trim();
    if (!finalName) { setError("Give the project a name first."); return; }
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
      toast("success", "Project created", finalName);
      onCreated(id);
    } catch (e) {
      if (e instanceof ApiError) {
        setError(e.message);
        if (e.status === 422 && e.code === "quota_exceeded") setQuota(true);
      } else {
        setError("Could not create the project.");
      }
    } finally {
      setBusy(false);
    }
  };

  const submitFigma = async () => {
    if (!figmaUrl.trim()) { setError("Paste a Figma file URL first."); return; }
    if (!figmaToken.trim()) { setError("A Figma personal access token is required — it is used once and never stored."); return; }
    setBusy(true);
    setError(null);
    setQuota(false);
    try {
      const created = await api.importFigma({ url: figmaUrl.trim(), token: figmaToken.trim(), name: name.trim() || undefined });
      await useProjects.getState().load();
      toast("success", "Figma file imported", `${created.page_count} page(s) mapped onto TEKA blocks.`);
      onCreated(created.id);
    } catch (e) {
      if (e instanceof ApiError) {
        setError(e.message);
        if (e.status === 422 && e.code === "quota_exceeded") setQuota(true);
      } else {
        setError("The Figma import failed.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={source === "figma" ? "Import from Figma" : source === "templates" ? "Start from a template" : "New project"}
      description={source === "figma"
        ? "Top-level frames become pages; text and colors map onto TEKA blocks. Your token is used once, never stored."
        : source === "templates"
          ? "Curated starting points generated by the real TEKA engine — installing creates a project you fully own and can edit everywhere."
          : "An empty workspace you shape in Studio — or fill later with an AI generation."}
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            icon={source === "figma" ? <Figma className="size-4" /> : <Plus className="size-4" />}
            loading={busy}
            onClick={() => void submit()}
            disabled={source === "templates"}
          >
            {source === "figma" ? "Import file" : source === "templates" ? "Pick a template above" : "Create project"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* source switch */}
        <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="Project source">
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
            Start blank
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
            <LayoutTemplate className="size-3.5" /> Templates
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
                      <span>{tpl.page_count} page(s)</span>
                      <span>·</span>
                      <span>{tpl.block_count} blocks</span>
                      {tpl.preview.direction === "rtl" ? (
                        <>
                          <span>·</span>
                          <span>فارسی</span>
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
                    Install
                  </Button>
                </div>
              ))
            ) : (
              <p className="py-8 text-center text-xs text-ink-muted">The catalog is empty right now — try the AI generator instead.</p>
            )}
          </div>
        ) : source === "figma" ? (
          <>
            <div>
              <Label>Figma file URL</Label>
              <Input
                value={figmaUrl}
                onChange={(e) => setFigmaUrl(e.target.value)}
                placeholder="https://www.figma.com/design/AbCdEf…/Portfolio"
                autoFocus
              />
            </div>
            <div>
              <Label hint="content read scope · used once">Personal access token</Label>
              <Input
                type="password"
                value={figmaToken}
                onChange={(e) => setFigmaToken(e.target.value)}
                placeholder="figu_…"
              />
            </div>
            <div>
              <Label hint="optional">Project name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Defaults to the Figma file name" />
            </div>
          </>
        ) : (
          <>
            <div>
              <Label>Name</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Acme landing page"
                autoFocus
                onKeyDown={(e) => { if (e.key === "Enter" && !busy) void submit(); }}
              />
            </div>
            <div>
              <Label hint="optional">Description</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What is this project for?"
                className="min-h-16"
                rows={2}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Category</Label>
                <Select value={category} onChange={(e) => setCategory(e.target.value as ProjectCategory)}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </div>
              <div>
                <Label hint="presets the theme">Style direction</Label>
                <Select value={direction} onChange={(e) => setDirection(e.target.value)}>
                  <option value="auto">Auto</option>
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
              <p className="mt-1.5 text-2xs text-ink-muted">
                Free plan project limit reached — plan switching activates with payment integration. You can free a slot by archiving or deleting a project.
              </p>
            ) : null}
            {source === "figma" && error === null ? (
              <p className="mt-1.5 text-2xs text-ink-muted">
                The importer reads real text, layout and color data through the Figma REST API and maps it to registry tokens — no design is invented.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
