import { useEffect, useState } from "react";
import { AlertTriangle, Figma, Plus } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { ProjectCategory } from "@/lib/types";
import { createEmptyManifest } from "@/lib/manifest";
import { STYLE_DIRECTIONS } from "@/lib/engine/registry";
import { useProjects } from "@/stores/projects";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { themePaletteFor } from "./thumbnail";
import { cn } from "@/lib/utils";

const CATEGORIES: ProjectCategory[] = ["website", "landing", "portfolio", "shop", "dashboard", "blog", "other"];

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}

export function NewProjectModal({ open, onClose, onCreated }: Props) {
  const [source, setSource] = useState<"blank" | "figma">("blank");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<ProjectCategory>("website");
  const [direction, setDirection] = useState("auto");
  const [figmaUrl, setFigmaUrl] = useState("");
  const [figmaToken, setFigmaToken] = useState("");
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
    setError(null);
    setQuota(false);
  }, [open]);

  const submit = async () => {
    if (source === "figma") return void submitFigma();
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
      title={source === "figma" ? "Import from Figma" : "New project"}
      description={source === "figma"
        ? "Top-level frames become pages; text and colors map onto TEKA blocks. Your token is used once, never stored."
        : "An empty workspace you shape in Studio — or fill later with an AI generation."}
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button icon={source === "figma" ? <Figma className="size-4" /> : <Plus className="size-4" />} loading={busy} onClick={() => void submit()}>
            {source === "figma" ? "Import file" : "Create project"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* source switch */}
        <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Project source">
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
            aria-selected={source === "figma"}
            onClick={() => setSource("figma")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
              source === "figma" ? "border-violet/50 bg-violet/15 text-ink" : "border-line text-ink-muted hover:text-ink",
            )}
          >
            <Figma className="size-3.5" /> Import from Figma
          </button>
        </div>

        {source === "figma" ? (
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
