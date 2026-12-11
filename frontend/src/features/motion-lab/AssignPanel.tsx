import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, RefreshCw, Sparkles, Waves } from "lucide-react";
import { api, apiMode } from "@/lib/api";
import type { ProjectCard, ProjectFull } from "@/lib/types";
import type { Manifest } from "@/lib/manifest";
import { blockMeta } from "@/lib/manifest";
import { presetByKey } from "@/lib/manifestToHtml";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Label, Select } from "@/components/ui/Input";
import { Badge, EmptyState, Skeleton } from "@/components/ui/primitives";
import { errText } from "./motionUtils";
import type { AnimParams } from "./motionUtils";

interface AssignPanelProps {
  projectId?: string;
  presetKey: string;
  params: AnimParams;
}

export default function AssignPanel({ projectId, presetKey, params }: AssignPanelProps) {
  const [projects, setProjects] = useState<ProjectCard[] | null>(null);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [selectedProject, setSelectedProject] = useState<string>(projectId ?? "");
  const [project, setProject] = useState<ProjectFull | null>(null);
  const [projectLoading, setProjectLoading] = useState(false);
  const [pageId, setPageId] = useState("");
  const [blockId, setBlockId] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api.projects()
      .then((list) => { if (alive) setProjects(list); })
      .catch((err) => { if (alive) setProjectsError(errText(err)); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (projectId) setSelectedProject(projectId);
  }, [projectId]);

  useEffect(() => {
    if (!selectedProject) { setProject(null); return; }
    let alive = true;
    setProjectLoading(true);
    api.project(selectedProject)
      .then((full) => {
        if (!alive) return;
        setProject(full);
        setPageId(full.manifest.pages[0]?.id ?? "");
        setBlockId("");
        setProjectLoading(false);
      })
      .catch((err) => { if (alive) { setProject(null); setProjectLoading(false); toast("error", "Project unavailable", errText(err)); } });
    return () => { alive = false; };
  }, [selectedProject]);

  const page = project?.manifest.pages.find((p) => p.id === pageId);
  const block = page?.blocks.find((b) => b.id === blockId);
  const currentPreset = block?.animation ? presetByKey(block.animation) : undefined;
  const preset = presetByKey(presetKey);

  const assign = async () => {
    if (!project || !block) return;
    const next: Manifest = JSON.parse(JSON.stringify(project.manifest)) as Manifest;
    let hit = false;
    for (const p of next.pages) {
      for (const b of p.blocks) {
        if (b.id !== blockId) continue;
        b.animation = presetKey;
        b.props = { ...b.props, _anim: { ...params } };
        hit = true;
      }
    }
    if (!hit) return;
    setBusy(true);
    try {
      await api.updateProject(project.id, { manifest: next });
      setProject({ ...project, manifest: next });
      toast("success", "Motion assigned", `${preset?.label ?? presetKey} saved to ${project.name}.`);
    } catch (err) {
      toast("error", "Assign failed", errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="tk-panel p-4">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-display text-sm font-semibold">
          <Waves className="size-4 text-violet-soft" />
          Assign to project
        </h2>
        {apiMode() === "demo" ? <Badge tone="warning">demo data</Badge> : null}
      </div>

      {projectsError ? (
        <p className="text-xs text-danger">{projectsError}</p>
      ) : projects === null ? (
        <div className="space-y-2"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="size-5" />}
          title="No projects yet"
          description="Generate a website first — Motion Lab assigns presets to real blocks in your projects."
          action={
            <Link to="/generate" className="inline-flex h-8 items-center rounded-md border border-line px-3 text-xs text-ink transition-colors hover:bg-surface-2">
              Open Generate
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {!projectId ? (
            <div>
              <Label>Project</Label>
              <Select value={selectedProject} onChange={(e) => setSelectedProject(e.target.value)} className="text-xs" aria-label="Target project">
                <option value="">Choose a project…</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </Select>
            </div>
          ) : project ? (
            <div className="flex items-center justify-between rounded-lg border border-line bg-surface-2/40 px-3 py-2">
              <span className="min-w-0 truncate text-xs font-medium">{project.name}</span>
              <Badge tone="violet">target</Badge>
            </div>
          ) : null}

          {projectLoading ? (
            <div className="grid place-items-center py-6"><Skeleton className="h-8 w-full" /></div>
          ) : project ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Page</Label>
                  <Select
                    value={pageId}
                    onChange={(e) => { setPageId(e.target.value); setBlockId(""); }}
                    className="text-xs"
                    aria-label="Target page"
                  >
                    {project.manifest.pages.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Block</Label>
                  <Select value={blockId} onChange={(e) => setBlockId(e.target.value)} className="text-xs" aria-label="Target block">
                    <option value="">Choose a block…</option>
                    {(page?.blocks ?? []).map((b) => (
                      <option key={b.id} value={b.id}>{blockMeta(b.type)?.label ?? b.type} · {b.id.slice(-4)}</option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="rounded-lg border border-line bg-surface-2/40 px-3 py-2">
                <p className="text-2xs text-ink-muted">Current animation</p>
                <div className="mt-1 flex items-center gap-2">
                  <Badge tone={currentPreset ? "violet" : "neutral"}>{currentPreset ? currentPreset.label : "None"}</Badge>
                  {block?.animation ? <span className="font-mono text-2xs text-ink-muted">{block.animation}</span> : null}
                </div>
              </div>

              <div className="rounded-lg border border-line bg-surface-2/40 px-3 py-2">
                <p className="text-2xs text-ink-muted">Will assign</p>
                <p className="mt-1 text-xs">
                  <span className="font-medium">{preset?.label ?? presetKey}</span>
                  <span className="text-ink-muted">
                    {" "}· {Math.round(params.duration)}ms · delay {Math.round(params.delay)}ms · stagger {Math.round(params.stagger)}ms
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button loading={busy} disabled={!block} onClick={() => void assign()}>
                  Assign motion
                </Button>
                {project ? (
                  <Link
                    to={`/studio/${project.id}`}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-sm text-ink transition-colors hover:bg-surface-2"
                  >
                    Open in Studio
                    <ExternalLink className="size-3.5" />
                  </Link>
                ) : null}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2 py-4 text-xs text-ink-muted">
              <RefreshCw className="size-3.5 animate-spin" />
              Loading project…
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
