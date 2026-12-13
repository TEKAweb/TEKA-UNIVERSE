import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Archive, ArchiveRestore, Copy, ExternalLink, Layers, MoreVertical, Pencil, Pin, PinOff, Trash2,
} from "lucide-react";
import type { ProjectCard as ProjectCardType, ProjectStatus } from "@/lib/types";
import { ApiError } from "@/lib/api";
import { useProjects } from "@/stores/projects";
import { useAuth } from "@/stores/auth";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { Badge } from "@/components/ui/primitives";
import { useSpotlight } from "@/hooks";
import { DropdownMenu } from "@/components/ui/DropdownMenu";
import type { MenuItem } from "@/components/ui/DropdownMenu";
import { ConfirmDialog, Modal } from "@/components/ui/Modal";
import { cn, initials, relativeTime } from "@/lib/utils";
import { paletteForDirection, thumbBars } from "./thumbnail";

const STATUS_TONE: Record<ProjectStatus, "success" | "warning" | "neutral"> = {
  published: "success",
  archived: "warning",
  draft: "neutral",
};

interface Props {
  project: ProjectCardType;
  index: number;
  onMutated: () => void;
}

export function ProjectCard({ project, index, onMutated }: Props) {
  const navigate = useNavigate();
  const spotlightRef = useSpotlight<HTMLDivElement>();
  const locale = useAuth((s) => s.user?.locale ?? "en");
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [nameInput, setNameInput] = useState(project.name);
  const [busy, setBusy] = useState<string | null>(null);

  const palette = paletteForDirection(project.theme_direction);
  const bars = thumbBars(project.name);
  const tech = Object.entries(project.tech_stack).slice(0, 2);

  const runAction = async (label: string, action: () => Promise<void>, successTitle: string) => {
    setBusy(label);
    try {
      await action();
      toast("success", successTitle, project.name);
      onMutated();
    } catch (e) {
      if (e instanceof ApiError) {
        const extra = e.code === "quota_exceeded" ? " — plan switching activates with payment integration" : "";
        toast("error", `Could not ${label.toLowerCase()}`, `${e.message}${extra}`);
      } else {
        toast("error", `Could not ${label.toLowerCase()}`);
      }
    } finally {
      setBusy(null);
    }
  };

  const menuItems: MenuItem[] = [
    { label: "Open studio", icon: <ExternalLink className="size-3.5" />, onSelect: () => navigate(`/studio/${project.id}`) },
    {
      label: "Rename",
      icon: <Pencil className="size-3.5" />,
      onSelect: () => { setNameInput(project.name); setRenameOpen(true); },
    },
    { label: "Duplicate", icon: <Copy className="size-3.5" />, onSelect: () => void runAction("Duplicate", () => useProjects.getState().duplicate(project.id), "Project duplicated") },
    /* v1.5 — pinning is the dashboard's spotlight: pinned projects surface first */
    project.pinned
      ? { label: "Unpin", icon: <PinOff className="size-3.5" />, onSelect: () => void runAction("Unpin", () => useProjects.getState().setPinned(project.id, false), "Project unpinned") }
      : { label: "Pin to top", icon: <Pin className="size-3.5" />, onSelect: () => void runAction("Pin", () => useProjects.getState().setPinned(project.id, true), "Project pinned to top") },
    project.status === "archived"
      ? { label: "Unarchive", icon: <ArchiveRestore className="size-3.5" />, onSelect: () => void runAction("Unarchive", () => useProjects.getState().archive(project.id, false), "Project unarchived") }
      : { label: "Archive", icon: <Archive className="size-3.5" />, onSelect: () => void runAction("Archive", () => useProjects.getState().archive(project.id, true), "Project archived") },
    {
      label: "Delete",
      icon: <Trash2 className="size-3.5" />,
      tone: "danger",
      separatorBefore: true,
      onSelect: () => setDeleteOpen(true),
    },
  ];

  const submitRename = async () => {
    const next = nameInput.trim();
    if (!next || next === project.name) { setRenameOpen(false); return; }
    await runAction("Rename", () => useProjects.getState().rename(project.id, next), "Project renamed");
    setRenameOpen(false);
  };

  return (
    <>
      <div
        ref={spotlightRef}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("[data-card-menu]")) return;
          navigate(`/studio/${project.id}`);
        }}
        className={cn(
          "group tk-spotlight motion-safe:animate-rise-in cursor-pointer overflow-hidden rounded-xl border bg-surface/70 transition-all duration-200 ease-standard hover:-translate-y-1 hover:border-violet/40 hover:shadow-e3",
          project.pinned && "border-gold/40 shadow-glow-gold",
          busy && "pointer-events-none opacity-60",
        )}
        style={{ animationDelay: `${index * 40}ms` }}
      >
        {/* pinned marker — gold, breathing, unmistakably deliberate */}
        {project.pinned ? (
          <span className="absolute end-4 top-4 z-10 grid size-7 place-items-center rounded-full border border-gold/50 bg-obsidian/70 text-gold motion-safe:animate-glow-breathe" title="Pinned to top">
            <Pin className="size-3.5" aria-hidden />
          </span>
        ) : null}
        {/* deterministic mini-render: direction palette + block skeleton bars */}
        <div
          className="relative h-28 overflow-hidden"
          style={{ background: `linear-gradient(135deg, ${palette.surface} 0%, ${palette.from}26 62%, ${palette.to}40 100%)` }}
        >
          <div className="absolute inset-x-4 top-4 space-y-2">
            {bars.map((h, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="h-1.5 rounded-full" style={{ width: `${h}%`, background: i === 0 ? palette.from : `${palette.text}55` }} />
                {i === 0 ? <div className="h-1.5 w-6 rounded-full" style={{ background: palette.to }} /> : null}
              </div>
            ))}
          </div>
          <span
            className="absolute bottom-3 start-4 grid size-9 place-items-center rounded-lg text-xs font-bold"
            style={{ background: palette.from, color: palette.text }}
          >
            {initials(project.name)}
          </span>
          <span className="absolute bottom-3 end-4 flex items-center gap-1 text-2xs" style={{ color: palette.text }}>
            <Layers className="size-3" aria-hidden />
            {project.page_count} {project.page_count === 1 ? "page" : "pages"}
          </span>
          <div className="absolute inset-0 grid place-items-center bg-obsidian/50 opacity-0 backdrop-blur-[2px] transition-opacity duration-200 group-hover:opacity-100">
            <Button size="sm" icon={<ExternalLink className="size-3.5" />}>Open studio</Button>
          </div>
        </div>

        <div className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold">{project.name}</h3>
              <p className="mt-0.5 text-2xs text-ink-muted">{relativeTime(project.updated_at, locale)}</p>
            </div>
            <div data-card-menu onClick={(e) => e.stopPropagation()} className="shrink-0">
              <DropdownMenu
                align="end"
                trigger={({ toggle }) => (
                  <Button variant="ghost" size="icon" onClick={toggle} aria-label={`Actions for ${project.name}`}>
                    <MoreVertical className="size-4" />
                  </Button>
                )}
                items={menuItems}
              />
            </div>
          </div>
          {project.description ? <p className="mt-1.5 line-clamp-1 text-xs text-ink-muted">{project.description}</p> : null}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Badge tone="violet">{project.category}</Badge>
            <Badge tone={STATUS_TONE[project.status]}>{project.status}</Badge>
            {project.pinned ? <Badge tone="gold"><Pin className="size-2.5" /> pinned</Badge> : null}
            {tech.map(([key, value]) => (
              <span key={key} className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-2xs text-ink-muted">
                {value}
              </span>
            ))}
          </div>
        </div>
      </div>

      <Modal
        open={renameOpen}
        onClose={() => setRenameOpen(false)}
        title="Rename project"
        footer={
          <>
            <Button variant="outline" onClick={() => setRenameOpen(false)}>Cancel</Button>
            <Button loading={busy === "Rename"} onClick={() => void submitRename()}>Save name</Button>
          </>
        }
      >
        <Label>Project name</Label>
        <Input
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void submitRename(); }}
          autoFocus
        />
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => void runAction("Delete", () => useProjects.getState().remove(project.id), "Project deleted")}
        title="Delete project"
        description={`"${project.name}" and its saved versions will be permanently removed. This cannot be undone.`}
        confirmLabel="Delete project"
      />
    </>
  );
}
