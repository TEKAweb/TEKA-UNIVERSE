import { useState } from "react";
import { RotateCcw } from "lucide-react";
import type { Block, BlockStyles, Breakpoint } from "@/lib/manifest";
import { BREAKPOINTS } from "@/lib/manifest";
import { useEditor, hasOverride } from "@/stores/editor";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { useT, formatNumber } from "@/i18n";
import { cn } from "@/lib/utils";
import type { PushLog } from "./shared";

type Bp = "desktop" | Breakpoint;

/**
 * Style controls for one block. Every control writes a BlockStyles key that
 * manifestToHtml renders — on the desktop base style, or (when a narrower
 * breakpoint is active) only into that breakpoint's override object, so a
 * mobile edit never touches the desktop values.
 */
export function StyleControls({ block, onLog }: { block: Block; onLog: PushLog }) {
  const t = useT();
  const device = useEditor((s) => s.device);
  const [bp, setBp] = useState<Bp>(device === "tablet" || device === "mobile" ? device : "desktop");
  const overrides = bp === "desktop" ? {} : (block.responsive?.[bp] ?? {});
  const styles: BlockStyles = { ...block.styles, ...overrides };

  const set = (key: keyof BlockStyles, value: number | string | undefined) => {
    useEditor.getState().updateStyles(block.id, { [key]: value } as Partial<BlockStyles>, bp === "desktop" ? undefined : bp);
    onLog(`${bp} ${key} on ${block.type}`);
  };
  const overridden = (key: keyof BlockStyles) => bp !== "desktop" && hasOverride(block, bp, key);

  return (
    <>
      <Section title={t("studio.section.layout")}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="tk-segment flex items-center rounded-lg p-0.5" role="group" aria-label={t("studio.editingFor")}>
            {(["desktop", ...BREAKPOINTS] as Bp[]).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBp(b)}
                aria-pressed={bp === b}
                className={cn("rounded-md px-2 py-1 text-2xs font-medium transition-colors", bp === b ? "bg-surface text-ink shadow-e1" : "text-ink-muted hover:text-ink")}
              >
                {t(b === "desktop" ? "studio.device.desktop" : b === "tablet" ? "studio.device.tablet" : "studio.device.mobile")}
              </button>
            ))}
          </div>
          {bp !== "desktop" ? <span className="text-2xs text-ink-muted">{t("studio.overrideHint")}</span> : null}
        </div>

        <NumberRow label={t("studio.maxWidth")} value={styles.maxWidth} fallback={t("studio.fullWidth")} min={240} max={1600} step={8} overridden={overridden("maxWidth")} onChange={(v) => set("maxWidth", v)} />
        <NumberRow label={t("studio.paddingY")} value={styles.paddingY} fallback={72} min={0} max={400} step={8} overridden={overridden("paddingY")} onChange={(v) => set("paddingY", v)} />
        <NumberRow label={t("studio.paddingX")} value={styles.paddingX} fallback={0} min={0} max={200} step={8} overridden={overridden("paddingX")} onChange={(v) => set("paddingX", v)} />
        <NumberRow label={t("studio.minHeight")} value={styles.minHeight} fallback={t("studio.auto")} min={0} max={1200} step={8} overridden={overridden("minHeight")} onChange={(v) => set("minHeight", v)} />
        <NumberRow label={t("studio.marginTop")} value={styles.marginTop} fallback={0} min={0} max={200} step={4} overridden={overridden("marginTop")} onChange={(v) => set("marginTop", v)} />
        <NumberRow label={t("studio.marginBottom")} value={styles.marginBottom} fallback={0} min={0} max={200} step={4} overridden={overridden("marginBottom")} onChange={(v) => set("marginBottom", v)} />

        <div className="mt-1">
          <p className="mb-1 text-2xs font-medium text-ink-muted">{t("studio.align")}</p>
          <div className="grid grid-cols-3 gap-1" role="group" aria-label={t("studio.align")}>
            {(["start", "center", "end"] as const).map((a) => (
              <button
                key={a}
                type="button"
                aria-pressed={(styles.textAlign ?? styles.align) === a}
                onClick={() => set("textAlign", a)}
                className={cn("rounded-md border px-2 py-1 text-2xs transition-colors", (styles.textAlign ?? styles.align) === a ? "border-violet/50 bg-violet/15 text-ink" : "border-line text-ink-muted hover:text-ink")}
              >
                {t(a === "start" ? "studio.alignStart" : a === "center" ? "studio.alignCenter" : "studio.alignEnd")}
              </button>
            ))}
          </div>
        </div>
      </Section>

      <Section title={t("studio.section.appearance")}>
        <ColorRow label={t("studio.background")} value={styles.background} overridden={overridden("background")} onChange={(v) => set("background", v)} />
        <ColorRow label={t("studio.textColor")} value={styles.textColor} overridden={overridden("textColor")} onChange={(v) => set("textColor", v)} />
        <NumberRow label={t("studio.radius")} value={styles.radius} fallback={0} min={0} max={64} step={2} overridden={overridden("radius")} onChange={(v) => set("radius", v)} />
        <div className="mt-1">
          <p className="mb-1 text-2xs font-medium text-ink-muted">{t("studio.shadow")}</p>
          <Select
            value={styles.shadow ?? ""}
            onChange={(e) => set("shadow", e.target.value || undefined)}
            aria-label={t("studio.shadow")}
            className="h-8 text-xs"
          >
            <option value="">{t("studio.none")}</option>
            {SHADOWS.map(([key, value]) => (
              <option key={key} value={value}>{t(key)}</option>
            ))}
            {styles.shadow && !SHADOWS.some(([, v]) => v === styles.shadow) ? <option value={styles.shadow}>{t("studio.custom")}</option> : null}
          </Select>
        </div>
        <div className="mt-2">
          <label className="mb-1 block text-2xs font-medium text-ink-muted" htmlFor={`teka-border-${block.id}`}>{t("studio.border")}</label>
          <Input
            id={`teka-border-${block.id}`}
            dir="ltr"
            className="h-8 text-xs"
            placeholder="1px solid #333"
            value={styles.border ?? ""}
            onChange={(e) => set("border", e.target.value || undefined)}
            onBlur={(e) => { if (e.target.value && !/^\d+px\s+(solid|dashed|dotted)\s+\S+$/i.test(e.target.value.trim())) set("border", undefined); }}
          />
        </div>
        <div className="mt-2">
          <p className="mb-1 text-2xs font-medium text-ink-muted">{t("studio.opacity")}</p>
          <input
            type="range" min={0.2} max={1} step={0.05}
            value={styles.opacity ?? 1}
            aria-label={t("studio.opacity")}
            onChange={(e) => set("opacity", Number(e.target.value))}
            onMouseUp={(e) => { if (Number((e.target as HTMLInputElement).value) >= 1) set("opacity", undefined); }}
            className="w-full accent-violet"
          />
          <p className="text-2xs text-ink-muted" dir="ltr">{formatNumber(Math.round((styles.opacity ?? 1) * 100))}%</p>
        </div>
      </Section>

      <Section title={t("studio.section.responsive")}>
        {BREAKPOINTS.map((b) => {
          const hidden = block.hiddenOn?.includes(b) ?? false;
          return (
            <label key={b} className="flex items-center justify-between rounded-lg px-1 py-1.5 text-xs">
              <span className="text-ink-muted">{t("studio.hideOn", { device: t(b === "tablet" ? "studio.device.tablet" : "studio.device.mobile") })}</span>
              <input type="checkbox" className="size-4 accent-violet" checked={hidden} onChange={(e) => useEditor.getState().setHiddenOn(block.id, b, e.target.checked)} />
            </label>
          );
        })}
        {bp !== "desktop" && block.responsive?.[bp] && Object.keys(block.responsive[bp]!).length ? (
          <Button
            variant="outline"
            size="sm"
            className="mt-2 h-7 w-full text-2xs"
            icon={<RotateCcw className="size-3" />}
            onClick={() => { useEditor.getState().clearBreakpoint(block.id, bp as Breakpoint); onLog(`clear ${bp} overrides on ${block.type}`); }}
          >
            {t("studio.clearOverrides", { device: t(bp === "tablet" ? "studio.device.tablet" : "studio.device.mobile") })}
          </Button>
        ) : null}
      </Section>
    </>
  );
}

const SHADOWS: ReadonlyArray<["studio.shadowSm" | "studio.shadowMd" | "studio.shadowLg", string]> = [
  ["studio.shadowSm", "0 2px 8px rgba(0,0,0,.12)"],
  ["studio.shadowMd", "0 8px 24px rgba(0,0,0,.18)"],
  ["studio.shadowLg", "0 20px 48px rgba(0,0,0,.28)"],
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line px-3 py-3">
      <h3 className="pb-2 text-2xs font-semibold uppercase tracking-wider text-ink-muted">{title}</h3>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function OverriddenDot({ on }: { on: boolean }) {
  if (!on) return null;
  return <span className="ms-1 inline-block size-1.5 rounded-full bg-violet align-middle" title="override" aria-label="overridden" />;
}

/** Number + slider pair; an empty value means "not set" (falls back to the renderer default). */
function NumberRow({ label, value, fallback, min, max, step, overridden, onChange }: {
  label: string; value?: number; fallback: number | string; min: number; max: number; step: number; overridden: boolean; onChange: (v: number | undefined) => void;
}) {
  const t = useT();
  const set = (raw: string) => {
    const n = Number(raw);
    if (!raw) { onChange(undefined); return; }
    if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, Math.round(n / step) * step)));
  };
  return (
    <div>
      <div className="mb-0.5 flex items-center justify-between">
        <p className="text-2xs font-medium text-ink-muted">{label}<OverriddenDot on={overridden} /></p>
        <div className="flex items-center gap-1">
          <input
            type="number"
            value={value ?? ""}
            placeholder={String(fallback)}
            min={min}
            max={max}
            step={step}
            onChange={(e) => set(e.target.value)}
            aria-label={label}
            className="h-6 w-16 rounded border border-line bg-bg-2 px-1.5 text-2xs text-ink"
          />
          {!value && typeof fallback === "string" ? <button type="button" onClick={() => onChange(min)} className="rounded px-1 text-2xs text-violet-soft hover:underline">{t("studio.set")}</button> : null}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value ?? min}
        aria-label={label}
        onChange={(e) => set(e.target.value)}
        className="w-full accent-violet"
      />
    </div>
  );
}

function ColorRow({ label, value, overridden, onChange }: { label: string; value?: string; overridden: boolean; onChange: (v: string | undefined) => void }) {
  const t = useT();
  const solid = value && /^#[0-9a-fA-F]{6}$/.test(value) ? value : "";
  return (
    <div>
      <p className="mb-0.5 text-2xs font-medium text-ink-muted">{label}<OverriddenDot on={overridden} /></p>
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          value={solid ?? "#000000"}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
          className="h-7 w-9 cursor-pointer rounded border border-line bg-transparent p-0.5"
        />
        <Input
          dir="ltr"
          className="h-7 flex-1 text-2xs"
          placeholder="#0b0c10 · linear-gradient(…)"
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value || undefined)}
          aria-label={`${label} (text)`}
        />
        {value ? <button type="button" onClick={() => onChange(undefined)} className="text-2xs text-ink-muted hover:text-danger" aria-label={t("common.delete")}>✕</button> : null}
      </div>
    </div>
  );
}
