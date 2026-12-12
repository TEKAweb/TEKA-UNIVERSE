import { Coins, Globe, ImagePlus, Lightbulb, Sparkles, Star, Wand2, X } from "lucide-react";
import { useRef, useState } from "react";
import type { GenerationMode } from "@/lib/types";
import { STYLE_DIRECTIONS } from "@/lib/engine/registry";
import { Button } from "@/components/ui/Button";
import { Label, Select, Textarea } from "@/components/ui/Input";
import { Badge, Card } from "@/components/ui/primitives";
import { formatNumber } from "@/lib/utils";
import { StarGateCard } from "@/features/settings/StarGateCard";
import { EXAMPLE_PROMPTS, MODE_COSTS, MODE_OPTIONS } from "./pipeline";

const MAX_CHARS = 4000;
const MAX_IMAGE_BYTES = 2_000_000;
const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];

interface Props {
  prompt: string;
  onPromptChange: (v: string) => void;
  genMode: GenerationMode;
  onGenModeChange: (m: GenerationMode) => void;
  styleDirection: string;
  onStyleDirectionChange: (v: string) => void;
  balance: number;
  starLocked: boolean;
  onRun: (referenceImage: string | null) => void;
}

export function BriefStep({
  prompt, onPromptChange, genMode, onGenModeChange,
  styleDirection, onStyleDirectionChange, balance, starLocked, onRun,
}: Props) {
  const cost = MODE_COSTS[genMode];
  const insufficient = balance < cost;
  const isVision = genMode === "screenshot_to_website";
  const [referenceImage, setReferenceImage] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const canRun = prompt.trim().length > 0 && !insufficient && (!isVision || Boolean(referenceImage));

  const pickImage = (file: File | undefined) => {
    setImageError(null);
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      setImageError("Only PNG, JPEG or WebP images are accepted.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError(`The image is ${Math.round(file.size / 1024)} KB — 2 MB maximum.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setReferenceImage(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => setImageError("The file could not be read.");
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="flex items-center justify-between gap-3">
          <Label>Describe what to build</Label>
          <span className="font-mono text-2xs text-ink-muted">{prompt.length} / {MAX_CHARS}</span>
        </div>
        <Textarea
          value={prompt}
          maxLength={MAX_CHARS}
          onChange={(e) => onPromptChange(e.target.value)}
          placeholder="A portfolio for a photographer with a gallery, about page and contact form…"
          className="min-h-32"
        />
        <p className="mt-2 flex items-center gap-1.5 text-2xs text-ink-muted">
          <Globe className="size-3 shrink-0" aria-hidden />
          Persian prompts automatically get RTL + Vazirmatn typography.
        </p>

        {isVision ? (
          <div className="mt-4 rounded-xl border border-dashed border-violet/40 bg-violet/5 p-4">
            <Label hint="png · jpeg · webp · ≤ 2 MB">Reference screenshot</Label>
            {referenceImage ? (
              <div className="mt-2 flex items-center gap-3">
                <img src={referenceImage} alt="Reference to imitate" className="h-24 w-40 rounded-lg border border-line object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs">Image attached — the vision model reads its layout, palette and industry cues.</p>
                  <button
                    type="button"
                    className="mt-1.5 inline-flex items-center gap-1 text-2xs text-danger hover:underline"
                    onClick={() => { setReferenceImage(null); if (fileRef.current) fileRef.current.value = ""; }}
                  >
                    <X className="size-3" /> Remove image
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="mt-2 flex w-full flex-col items-center gap-1.5 rounded-lg px-4 py-6 text-2xs text-ink-muted transition-colors hover:border-violet/60 hover:text-ink"
              >
                <ImagePlus className="size-5 text-violet-soft" aria-hidden />
                Drop a screenshot of a site you like — the pipeline imitates its structure and mood.
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              aria-label="Reference screenshot"
              onChange={(e) => pickImage(e.target.files?.[0])}
            />
            {imageError ? <p className="mt-2 text-2xs text-danger">{imageError}</p> : null}
          </div>
        ) : null}

        <div className="mt-4">
          <Label hint="click to fill">Examples</Label>
          <div className="flex flex-wrap gap-2">
            {EXAMPLE_PROMPTS.map((ex) => (
              <button
                key={ex.tag}
                type="button"
                onClick={() => onPromptChange(ex.text)}
                className="group inline-flex max-w-full items-center gap-1.5 rounded-lg border border-dashed border-line px-2.5 py-1.5 text-start text-2xs text-ink-muted transition-colors hover:border-violet/50 hover:text-ink"
              >
                <Lightbulb className="size-3 shrink-0 text-violet-soft" aria-hidden />
                <span className="truncate">{ex.text}</span>
                <span className="shrink-0 rounded bg-surface-2 px-1 font-mono text-2xs">{ex.tag}</span>
              </button>
            ))}
          </div>
        </div>
      </Card>

      <Card className="grid gap-4 p-5 sm:grid-cols-2">
        <div>
          <Label hint="credit cost shown per option">Mode</Label>
          <Select value={genMode} onChange={(e) => onGenModeChange(e.target.value as GenerationMode)}>
            {MODE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} · {MODE_COSTS[opt.value]} cr
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label hint="optional">Style direction</Label>
          <Select value={styleDirection} onChange={(e) => onStyleDirectionChange(e.target.value)}>
            <option value="auto">Auto — engine decides</option>
            {Object.entries(STYLE_DIRECTIONS).map(([key, def]) => (
              <option key={key} value={key}>{def.label}</option>
            ))}
          </Select>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Badge tone="violet"><Coins className="size-3" aria-hidden /> {cost} credits per run</Badge>
            <span className="text-xs text-ink-muted">{formatNumber(balance)} available</span>
          </div>
          {insufficient && !starLocked ? (
            <p className="text-xs text-warning">
              Not enough credits for a {cost}-credit run — {cost - balance} more needed.
            </p>
          ) : null}
          {starLocked ? (
            <p className="flex items-center gap-1.5 text-xs text-gold">
              <Star className="size-3.5 fill-gold/40" aria-hidden />
              Your Free plan is one GitHub star away — verify below and {cost}+ credits land on the wallet instantly.
            </p>
          ) : null}
        </div>
        <Button size="lg" icon={<Sparkles className="size-4" />} disabled={!canRun} onClick={() => onRun(referenceImage)}>
          Run generation
        </Button>
      </div>

      {starLocked ? <StarGateCard compact className="mt-2" /> : null}
      <p className="flex items-center gap-1.5 text-2xs text-ink-muted">
        <Wand2 className="size-3 shrink-0" aria-hidden />
        The 10-stage pipeline runs live on the TEKA backend — every run is a real AI job you can inspect.
      </p>
    </div>
  );
}
