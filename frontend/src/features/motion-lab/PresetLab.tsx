import { useMemo, useRef, useState } from "react";
import { ClipboardCopy, Download, Play, RotateCcw, Wand2 } from "lucide-react";
import { parseMotionInstruction } from "@/lib/engine/generator";
import { MOTION_PRESETS, presetByKey } from "@/lib/manifestToHtml";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Input";
import { Badge, Card, Slider } from "@/components/ui/primitives";
import { cn, download } from "@/lib/utils";
import {
  buildExportCss, EASING_OPTIONS, isKnownEasing, motionPreviewHtml,
  type AnimParams,
} from "./motionUtils";

interface PresetLabProps {
  presetKey: string;
  params: AnimParams;
  onPick: (key: string, override?: Partial<AnimParams>) => void;
  onPatch: (patch: Partial<AnimParams>) => void;
}

const NUM_FIELDS: { key: keyof Omit<AnimParams, "easing">; label: string; min: number; max: number; step: number; suffix: string }[] = [
  { key: "duration", label: "Duration", min: 300, max: 2000, step: 50, suffix: "ms" },
  { key: "delay", label: "Delay", min: 0, max: 1000, step: 25, suffix: "ms" },
  { key: "distance", label: "Distance", min: 0, max: 80, step: 2, suffix: "px" },
  { key: "blur", label: "Blur", min: 0, max: 24, step: 1, suffix: "px" },
  { key: "stagger", label: "Stagger", min: 0, max: 300, step: 5, suffix: "ms" },
];

/* Miniature keyframes — one approximating animation per preset, rendered on a dot. */
const DOT_CSS = `
.tk-dot{width:16px;height:16px;border-radius:9999px;background:linear-gradient(135deg,#8657FF,#4B9DFF);box-shadow:0 0 14px rgb(134 87 255 / .45)}
@keyframes tkdUp{0%,100%{transform:translateY(8px);opacity:.25}55%{transform:translateY(0);opacity:1}}
.tk-dot-revealUp{animation:tkdUp 1.5s cubic-bezier(.16,1,.3,1) infinite}
@keyframes tkdBlur{0%,100%{opacity:.15;filter:blur(5px);transform:translateY(4px)}55%{opacity:1;filter:blur(0);transform:none}}
.tk-dot-blurReveal{animation:tkdBlur 1.8s ease-in-out infinite}
@keyframes tkdChar{0%,100%{transform:translateY(5px) rotate(6deg);opacity:.2}45%{transform:none;opacity:1}}
.tk-dot-charStagger{animation:tkdChar 1.1s steps(5,end) infinite}
@keyframes tkdSlide{0%,100%{transform:translateX(-9px);opacity:.2}55%{transform:none;opacity:1}}
.tk-dot-slideSwap{animation:tkdSlide 1.3s cubic-bezier(.2,.8,.2,1) infinite}
@keyframes tkdGlow{0%,100%{transform:scale(.82);box-shadow:0 0 0 rgb(134 87 255 / 0)}55%{transform:scale(1);box-shadow:0 0 22px rgb(134 87 255 / .8)}}
.tk-dot-scaleGlow{animation:tkdGlow 1.6s cubic-bezier(.34,1.56,.64,1) infinite}
@keyframes tkdDrift{0%,100%{transform:translate3d(0,10px,0) scale(1.05);opacity:.2}60%{transform:none;opacity:1}}
.tk-dot-parallaxDrift{animation:tkdDrift 2.2s cubic-bezier(.16,1,.3,1) infinite}
@keyframes tkdPop{0%{opacity:0;transform:scale(.55)}55%{opacity:1;transform:scale(1.12)}75%{transform:scale(.95)}100%{transform:scale(1)}}
.tk-dot-elasticPop{animation:tkdPop 1.7s cubic-bezier(.34,1.56,.64,1) infinite}
@keyframes tkdOrbit{0%,100%{transform:translateY(0)}30%{transform:translateY(-7px)}60%{transform:translateY(3px)}}
.tk-dot-orbitFloat{animation:tkdOrbit 2.4s cubic-bezier(.2,.8,.2,1) infinite}
@keyframes tkdType{0%{clip-path:inset(0 100% 0 0)}55%,100%{clip-path:inset(0 -2% 0 0)}}
.tk-dot-typewriter{animation:tkdType 1.6s steps(14,end) infinite}
.tk-dot-gradientShift{background:linear-gradient(90deg,#8657FF,#4B9DFF,#8657FF);background-size:200% 100%}
@keyframes tkdGrad{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}
.tk-dot-gradientShift{animation:tkdGrad 3s linear infinite}
@keyframes tkdFade{0%,100%{opacity:.15}50%{opacity:1}}
.tk-dot-fadeIn{animation:tkdFade 1.2s ease-out infinite}
@keyframes tkdCinema{0%{opacity:0;transform:scale(1.15) translateY(6px);filter:blur(4px)}100%{opacity:1;transform:none;filter:blur(0)}}
.tk-dot-cinematic{animation:tkdCinema 2.1s cubic-bezier(.16,1,.3,1) infinite}
@media(prefers-reduced-motion:reduce){.tk-dot{animation:none!important;transition:none!important}}
`;

export default function PresetLab({ presetKey, params, onPick, onPatch }: PresetLabProps) {
  const preset = presetByKey(presetKey);
  const previewFrame = useRef<HTMLIFrameElement | null>(null);

  const [instruction, setInstruction] = useState("");
  const [notes, setNotes] = useState<string[]>([]);

  const previewHtml = useMemo(() => (preset ? motionPreviewHtml(preset, params) : ""), [preset, params]);
  const exportCss = useMemo(() => (preset ? buildExportCss(preset, params) : ""), [preset, params]);

  const replay = () => {
    previewFrame.current?.contentWindow?.postMessage({ type: "teka-play" }, "*");
  };

  const applyInstruction = () => {
    const text = instruction.trim();
    if (!text) return;
    const result = parseMotionInstruction(text, MOTION_PRESETS);
    const target = presetByKey(result.preset);
    onPick(result.preset, result.params as Partial<AnimParams>);
    setNotes(target ? [`preset: ${target.label}`, ...result.notes.slice(1)] : result.notes);
    setInstruction("");
  };

  const copyCss = async () => {
    try {
      await navigator.clipboard.writeText(exportCss);
      toast("success", "CSS copied", `${preset?.label ?? "Preset"} snippet is ready to paste.`);
    } catch {
      toast("error", "Clipboard unavailable", "Use Download .css instead.");
    }
  };

  if (!preset) return null;

  return (
    <div className="space-y-5">
      <style>{DOT_CSS}</style>

      {/* preset gallery */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold">Preset gallery</h2>
          <Badge tone="neutral">{MOTION_PRESETS.length} presets</Badge>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {MOTION_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => onPick(p.key)}
              aria-pressed={p.key === presetKey}
              className={cn(
                "tk-panel flex flex-col gap-1.5 p-3 text-start transition-all hover:border-violet/50",
                p.key === presetKey && "border-violet/70 shadow-glow-violet",
              )}
            >
              <span className={cn("tk-dot", `tk-dot-${p.key}`)} aria-hidden />
              <span className="text-xs font-medium">{p.label}</span>
              <span className="text-2xs text-ink-muted" dir="rtl">{p.labelFa}</span>
            </button>
          ))}
        </div>
      </section>

      {/* preview stage */}
      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold">Preview stage</h2>
          <Button variant="outline" size="sm" icon={<Play className="size-3.5" />} onClick={replay}>
            Replay
          </Button>
        </div>
        <div className="overflow-hidden rounded-xl border border-line bg-obsidian/60 shadow-e2">
          <iframe
            ref={previewFrame}
            title="Motion preview stage"
            sandbox="allow-scripts allow-same-origin"
            srcDoc={previewHtml}
            className="h-72 w-full"
          />
        </div>
        <p className="mt-1.5 text-2xs text-ink-muted">
          Sample hero rendered with the real renderer — animations respect <span className="font-mono">prefers-reduced-motion</span>.
        </p>
      </section>

      {/* parameters */}
      <section>
        <h2 className="mb-2 font-display text-sm font-semibold">Parameters</h2>
        <Card className="p-4">
          <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {NUM_FIELDS.map((f) => (
              <div key={f.key}>
                <div className="flex items-center justify-between">
                  <span className="text-2xs text-ink-muted">{f.label}</span>
                  <span className="font-mono text-2xs text-ink">{Math.round(params[f.key])}{f.suffix}</span>
                </div>
                <Slider
                  value={Math.min(Math.max(params[f.key], f.min), f.max)}
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  onChange={(v) => onPatch({ [f.key]: v } as Partial<AnimParams>)}
                />
              </div>
            ))}
            <div>
              <Label>Easing</Label>
              <Select
                value={isKnownEasing(params.easing) ? params.easing : "__custom"}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v !== "__custom") onPatch({ easing: v });
                }}
                className="h-8 text-xs"
                aria-label="Easing"
              >
                {EASING_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
                {!isKnownEasing(params.easing) ? <option value="__custom">{params.easing}</option> : null}
              </Select>
              <p className="mt-1 font-mono text-2xs text-ink-muted/70">{params.easing}</p>
            </div>
          </div>
        </Card>
      </section>

      {/* natural-language instruction */}
      <section>
        <h2 className="mb-2 font-display text-sm font-semibold">Describe the motion</h2>
        <div className="flex gap-2">
          <Input
            value={instruction}
            placeholder='e.g. "cinematic and slow" · "ظهور محو و آهسته"'
            onChange={(e) => setInstruction(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") applyInstruction(); }}
            aria-label="Motion instruction"
          />
          <Button icon={<Wand2 className="size-4" />} onClick={applyInstruction} disabled={!instruction.trim()}>
            Apply
          </Button>
        </div>
        {notes.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-2xs text-ink-muted">understood:</span>
            {notes.map((n, i) => (
              <Badge key={`${n}-${i}`} tone="violet">{n}</Badge>
            ))}
            <Button
              variant="ghost"
              size="icon"
              className="size-6"
              aria-label="Clear mappings"
              onClick={() => setNotes([])}
            >
              <RotateCcw className="size-3" />
            </Button>
          </div>
        ) : (
          <p className="mt-1.5 text-2xs text-ink-muted">Plain English or Farsi — the parser maps words to presets and parameters transparently.</p>
        )}
      </section>

      {/* export */}
      <section>
        <h2 className="mb-2 font-display text-sm font-semibold">Export</h2>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" icon={<ClipboardCopy className="size-3.5" />} onClick={() => void copyCss()}>
            Copy CSS
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={<Download className="size-3.5" />}
            onClick={() => {
              download("teka-motion.css", exportCss, "text/css");
              toast("success", "Download started", "teka-motion.css saved.");
            }}
          >
            Download .css
          </Button>
        </div>
      </section>
    </div>
  );
}
