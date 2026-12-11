import { Coins, Globe, Lightbulb, Sparkles, Wand2 } from "lucide-react";
import type { GenerationMode } from "@/lib/types";
import { STYLE_DIRECTIONS } from "@/lib/engine/registry";
import { Button } from "@/components/ui/Button";
import { Label, Select, Textarea } from "@/components/ui/Input";
import { Badge, Card } from "@/components/ui/primitives";
import { formatNumber } from "@/lib/utils";
import { EXAMPLE_PROMPTS, MODE_COSTS, MODE_OPTIONS } from "./pipeline";

const MAX_CHARS = 4000;

interface Props {
  prompt: string;
  onPromptChange: (v: string) => void;
  genMode: GenerationMode;
  onGenModeChange: (m: GenerationMode) => void;
  styleDirection: string;
  onStyleDirectionChange: (v: string) => void;
  balance: number;
  demo: boolean;
  onRun: () => void;
}

export function BriefStep({
  prompt, onPromptChange, genMode, onGenModeChange,
  styleDirection, onStyleDirectionChange, balance, demo, onRun,
}: Props) {
  const cost = MODE_COSTS[genMode];
  const insufficient = balance < cost;
  const canRun = prompt.trim().length > 0 && !insufficient;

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
          {insufficient ? (
            <p className="text-xs text-warning">
              Not enough credits for a {cost}-credit run{demo ? " in the demo wallet" : ""} — {cost - balance} more needed.
            </p>
          ) : null}
        </div>
        <Button size="lg" icon={<Sparkles className="size-4" />} disabled={!canRun} onClick={onRun}>
          Run generation
        </Button>
      </div>
      <p className="flex items-center gap-1.5 text-2xs text-ink-muted">
        <Wand2 className="size-3 shrink-0" aria-hidden />
        The pipeline runs live against the TEKA backend; when the backend is unreachable you will see a clearly-labelled local engine run.
      </p>
    </div>
  );
}
