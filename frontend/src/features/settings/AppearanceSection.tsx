import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Check, Gauge, Minus, Palette, Sparkles, Type, Zap } from "lucide-react";
import { ApiError, api } from "@/lib/api";
import { useUi } from "@/stores/ui";
import { useAuth } from "@/stores/auth";
import { toast } from "@/stores/toast";
import type { Density, MotionLevel, ThemePreset } from "@/design-system/themes";
import { THEME_FAMILIES, presetsForMode } from "@/design-system/themes";
import { useMotion } from "@/design-system/motion";
import { Card } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

/**
 * AppearanceSection — the Personalization Studio (v1.5).
 * A searchable-free, scrollable gallery of 32 color presets grouped by
 * family, plus the three UI preference domains (density, font scale, motion).
 * Every change applies instantly (token variables) and persists to the
 * server so the workspace follows the user across devices.
 */

const DENSITY_OPTIONS: { value: Density; label: string }[] = [
  { value: "compact", label: "Compact" },
  { value: "comfortable", label: "Comfortable" },
  { value: "spacious", label: "Spacious" },
];

const MOTION_OPTIONS: { value: MotionLevel; label: string; hint: string }[] = [
  { value: "minimal", label: "Minimal", hint: "Animations off — calm and instant" },
  { value: "calm", label: "Calm", hint: "Ambient motion rests, entrances stay" },
  { value: "standard", label: "Standard", hint: "The balanced TEKA experience" },
  { value: "vivid", label: "Vivid", hint: "Extra life on hover and entrances" },
];

const FONT_STEPS = [0.85, 0.9, 1, 1.1, 1.2, 1.35];

function Swatch({ preset, active, onPick, index = 0 }: { preset: ThemePreset; active: boolean; onPick: () => void; index?: number }) {
  const motionKit = useMotion();
  return (
    <motion.button
      type="button"
      onClick={onPick}
      aria-pressed={active}
      initial={motionKit.still ? false : { opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileHover={motionKit.still ? undefined : { y: -3 }}
      whileTap={{ scale: 0.98 }}
      transition={{ duration: motionKit.duration, delay: index * 0.015, ease: [0.16, 1, 0.3, 1] }}
      className={cn(
        "group relative flex flex-col gap-2 rounded-xl border p-2.5 text-start transition-colors duration-300",
        active
          ? "border-violet/70 bg-violet/10 shadow-glow-violet"
          : "border-line hover:border-ink-muted/50",
      )}
      title={`${preset.name} — ${preset.mode}`}
    >
      {/* live preview: exactly how the theme colors the app */}
      <span
        className="block h-12 w-full overflow-hidden rounded-lg border border-black/10 dark:border-white/10"
        style={{ background: preset.bg }}
        aria-hidden
      >
        <span className="flex h-full items-center gap-1.5 px-2">
          <span className="h-6 w-6 rounded-md" style={{ background: preset.primary }} />
          <span className="h-6 w-6 rounded-md" style={{ background: preset.secondary }} />
          <span className="h-6 w-6 rounded-md" style={{ background: preset.accent }} />
          <span className="ms-auto flex flex-col gap-1">
            <span className="h-1.5 w-8 rounded-full" style={{ background: preset.ink }} />
            <span className="h-1.5 w-6 rounded-full" style={{ background: preset.inkMuted }} />
          </span>
        </span>
      </span>
      <span className="flex items-center justify-between gap-1">
        <span className={cn("truncate text-2xs font-medium", active ? "text-ink" : "text-ink-muted group-hover:text-ink")}>
          {preset.name}
        </span>
        {active ? <Check className="size-3 shrink-0 text-violet-soft" aria-hidden /> : null}
      </span>
    </motion.button>
  );
}

export function AppearanceSection() {
  const { themePreset, themeMode, setThemePreset, setUiPrefs, uiPrefs } = useUi();
  const user = useAuth((s) => s.user);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const mode = themeMode === "system" ? (typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : themeMode;
  const presets = useMemo(() => presetsForMode(mode), [mode]);
  const families = useMemo(() => THEME_FAMILIES.filter((f) => presets.some((p) => p.family === f)), [presets]);

  const persist = async (key: string, patch: Parameters<typeof api.updateProfile>[0]) => {
    setSavingKey(key);
    try {
      await api.updateProfile(patch);
    } catch (e) {
      toast("error", "Could not save appearance", e instanceof ApiError ? e.message : undefined);
    } finally {
      setSavingKey(null);
    }
  };

  const pickPreset = (id: string) => {
    setThemePreset(id); // instant visual feedback via the token runtime
    void persist("preset", { theme_preset: id });
  };

  const pickDensity = (density: Density) => {
    setUiPrefs({ density });
    void persist("density", { ui_prefs: { density } });
  };

  const pickMotion = (motion: MotionLevel) => {
    setUiPrefs({ motion });
    void persist("motion", { ui_prefs: { motion } });
  };

  const pickFontScale = (font_scale: number) => {
    setUiPrefs({ font_scale });
    void persist("font", { ui_prefs: { font_scale } });
  };

  return (
    <div className="space-y-4">
      {/* mode + preset gallery */}
      <Card className="p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Palette className="size-4 text-violet-soft" aria-hidden />
            <h3 className="text-sm font-semibold">Color themes</h3>
            <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-2xs text-ink-muted">
              {presets.length} for {mode} mode
            </span>
          </div>
          {savingKey ? <span className="text-2xs text-ink-muted animate-pulse">saving…</span> : null}
        </div>

        {families.map((family) => (
          <div key={family} className="mb-4 last:mb-0">
            <p className="mb-2 text-2xs font-semibold uppercase tracking-widest text-ink-muted">{family}</p>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {presets.filter((p) => p.family === family).map((p, i) => (
                <Swatch key={p.id} preset={p} active={themePreset === p.id} onPick={() => pickPreset(p.id)} index={i} />
              ))}
            </div>
          </div>
        ))}
        <p className="mt-3 text-2xs text-ink-muted">
          Presets follow the current {themeMode === "system" ? "system" : themeMode} mode — switch it in Profile to see the other palette.
        </p>
      </Card>

      {/* density + font scale + motion */}
      <Card className="p-5">
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <div className="mb-3 flex items-center gap-2">
              <Gauge className="size-4 text-violet-soft" aria-hidden />
              <h3 className="text-sm font-semibold">Layout density</h3>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {DENSITY_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => pickDensity(o.value)}
                  aria-pressed={(uiPrefs.density ?? "comfortable") === o.value}
                  className={cn(
                    "rounded-lg border px-2 py-2 text-xs transition-colors",
                    (uiPrefs.density ?? "comfortable") === o.value
                      ? "border-violet/60 bg-violet/10 text-ink"
                      : "border-line text-ink-muted hover:text-ink",
                  )}
                >
                  {o.label}
                </button>
              ))}
            </div>

            <div className="mt-5 mb-2 flex items-center gap-2">
              <Type className="size-4 text-violet-soft" aria-hidden />
              <h3 className="text-sm font-semibold">Text size</h3>
            </div>
            <div className="flex items-center gap-1.5">
              <Minus className="size-3.5 text-ink-muted" aria-hidden />
              {FONT_STEPS.map((step) => {
                const active = Math.abs((uiPrefs.font_scale ?? 1) - step) < 0.001;
                return (
                  <button
                    key={step}
                    type="button"
                    onClick={() => pickFontScale(step)}
                    aria-pressed={active}
                    aria-label={`Text size ${Math.round(step * 100)}%`}
                    className={cn(
                      "h-8 flex-1 rounded-lg border text-2xs transition-colors",
                      active ? "border-violet/60 bg-violet/10 text-ink" : "border-line text-ink-muted hover:text-ink",
                    )}
                    style={{ fontSize: `${step * 11}px` }}
                  >
                    Aa
                  </button>
                );
              })}
              <Sparkles className="size-3.5 text-ink-muted" aria-hidden />
            </div>
            <p className="mt-1.5 text-2xs text-ink-muted">{Math.round((uiPrefs.font_scale ?? 1) * 100)}%</p>
          </div>

          <div>
            <div className="mb-3 flex items-center gap-2">
              <Zap className="size-4 text-violet-soft" aria-hidden />
              <h3 className="text-sm font-semibold">Motion</h3>
            </div>
            <div className="space-y-2">
              {MOTION_OPTIONS.map((o) => {
                const active = (uiPrefs.motion ?? "standard") === o.value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => pickMotion(o.value)}
                    aria-pressed={active}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-start transition-colors",
                      active ? "border-violet/60 bg-violet/10" : "border-line hover:border-ink-muted/40",
                    )}
                  >
                    <span>
                      <span className={cn("block text-xs font-medium", active ? "text-ink" : "text-ink-muted")}>{o.label}</span>
                      <span className="block text-2xs text-ink-muted">{o.hint}</span>
                    </span>
                    {active ? <Check className="size-3.5 text-violet-soft" aria-hidden /> : null}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-2xs text-ink-muted">
              Minimal also honors your system's reduced-motion preference automatically.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
