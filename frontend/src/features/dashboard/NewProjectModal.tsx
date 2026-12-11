import { useEffect, useState } from "react";
import { AlertTriangle, Plus } from "lucide-react";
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

const CATEGORIES: ProjectCategory[] = ["website", "landing", "portfolio", "shop", "dashboard", "blog", "other"];

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}

export function NewProjectModal({ open, onClose, onCreated }: Props) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<ProjectCategory>("website");
  const [direction, setDirection] = useState("auto");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quota, setQuota] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setDescription("");
    setCategory("website");
    setDirection("auto");
    setError(null);
    setQuota(false);
  }, [open]);

  const submit = async () => {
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

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New project"
      description="An empty workspace you shape in Studio — or fill later with an AI generation."
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button icon={<Plus className="size-4" />} loading={busy} onClick={() => void submit()}>Create project</Button>
        </>
      }
    >
      <div className="space-y-4">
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
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
