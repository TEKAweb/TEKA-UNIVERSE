import { useCallback, useState } from "react";
import { useParams } from "react-router-dom";
import { Accessibility } from "lucide-react";
import { apiMode } from "@/lib/api";
import { presetByKey } from "@/lib/manifestToHtml";
import { Badge } from "@/components/ui/primitives";
import PresetLab from "./PresetLab";
import AssignPanel from "./AssignPanel";
import type { AnimParams } from "./motionUtils";

export default function MotionLabPage() {
  // The route provides an optional project id; preset + params are shared
  // between the lab and the assign panel so "what you see is what you assign".
  const { projectId } = useParams();

  const [presetKey, setPresetKey] = useState<string>(() => presetByKey("revealUp")?.key ?? "revealUp");
  const [params, setParams] = useState<AnimParams>(() => {
    const d = presetByKey("revealUp")?.defaults;
    return { duration: d?.duration ?? 700, delay: d?.delay ?? 0, distance: d?.distance ?? 26, blur: d?.blur ?? 0, easing: d?.easing ?? "cubic-bezier(0.16,1,0.3,1)", stagger: d?.stagger ?? 90 };
  });

  const pick = useCallback((key: string, override?: Partial<AnimParams>) => {
    const p = presetByKey(key);
    if (!p) return;
    setPresetKey(p.key);
    setParams({ ...p.defaults, ...(override ?? {}) });
  }, []);

  const patch = useCallback((p: Partial<AnimParams>) => {
    setParams((prev) => ({ ...prev, ...p }));
  }, []);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1500px] px-5 py-6">
        <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">Motion Laboratory</h1>
            <p className="mt-1 max-w-2xl text-sm text-ink-muted">
              Design entrance motion against a live sample, then assign the preset to real blocks in your projects.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {apiMode() === "demo" ? <Badge tone="warning">demo data</Badge> : null}
            <Badge tone="neutral">
              <Accessibility className="size-3" />
              prefers-reduced-motion respected
            </Badge>
          </div>
        </header>

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
          <PresetLab presetKey={presetKey} params={params} onPick={pick} onPatch={patch} />
          <AssignPanel projectId={projectId} presetKey={presetKey} params={params} />
        </div>
      </div>
    </div>
  );
}
