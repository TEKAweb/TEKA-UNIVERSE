import { useMemo, useState } from "react";
import { Link2, RotateCcw } from "lucide-react";
import { BREAKPOINTS, type Block, type BlockStyles, type Breakpoint, type DesignTokens, type TokenGroup } from "@/lib/manifest";
import { parseTokenRef, tokensFor } from "@/lib/manifest";
import { useEditor, hasOverride, inheritedFrom, stylesAt } from "@/stores/editor";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { useT, formatNumber } from "@/i18n";
import { cn } from "@/lib/utils";
import type { PushLog } from "./shared";

type Bp = "desktop" | Breakpoint;
type StyleKey = keyof BlockStyles;

/** Which token group a style key can reference. */
const TOKEN_GROUP: Partial<Record<string, TokenGroup>> = {
  background: "color", textColor: "color", border: "color", radius: "radius", shadow: "shadow",
  paddingY: "space", paddingX: "space", gap: "space", marginTop: "space", marginBottom: "space", minHeight: "space", width: "space", height: "space", maxWidth: "container",
  fontFamily: "font", fontSize: "fontSize", fontWeight: "fontWeight",
};

/** Token groups whose values are numbers with a unit for the picker label. */
const PX_GROUPS = new Set<TokenGroup>(["space", "radius", "fontSize", "container"]);

function isPxKey(key: string): boolean {
  return ["paddingY", "paddingX", "maxWidth", "minHeight", "marginTop", "marginBottom", "radius", "gap", "width", "height", "fontSize"].includes(key);
}

const TEXT_TYPES = new Set(["heading", "text", "button", "container", "component"]);

/**
 * Style controls for one node. Every control writes a BlockStyles key that
 * manifestToHtml renders — on the desktop base style, or (when a narrower
 * breakpoint is active) only into that breakpoint's override object, so a
 * mobile edit never touches the desktop values.
 *
 * Inheritance is explicit: at a breakpoint every control shows whether the value
 * is overridden there or inherited from a wider breakpoint, and offers "inherit
 * again" to drop the override. Values may reference a design token
 * ("$group.name"); the picker links a token, the text input edits a custom value.
 */
export function StyleControls({ block, onLog }: { block: Block; onLog: PushLog }) {
  const t = useT();
  const manifest = useEditor((s) => s.manifest);
  const activePageId = useEditor((s) => s.activePageId);
  const editingComponentId = useEditor((s) => s.editingComponentId);
  const device = useEditor((s) => s.device);
  const [bp, setBp] = useState<Bp>(device === "tablet" || device === "mobile" || device === "laptop" ? device : "desktop");
  const styles: BlockStyles = useMemo(() => stylesAt(block, bp === "desktop" ? undefined : bp), [block, bp]);
  const tokens: DesignTokens = useMemo(() => {
    if (!manifest) return {};
    const page = manifest.pages.find((p) => p.id === activePageId);
    const comp = editingComponentId ? manifest.components?.find((c) => c.id === editingComponentId) : undefined;
    return tokensFor(manifest, page, comp?.tokens);
  }, [manifest, activePageId, editingComponentId]);

  const set = (key: StyleKey, value: number | string | undefined) => {
    useEditor.getState().updateStyles(block.id, { [key]: value } as Partial<BlockStyles>, bp === "desktop" ? undefined : bp);
    onLog(`${bp} ${key} on ${block.type}`);
  };
  const overridden = (key: StyleKey) => bp !== "desktop" && hasOverride(block, bp, key);
  const source = (key: StyleKey): string => {
    if (bp === "desktop") return "";
    const from = inheritedFrom(block, bp, key);
    return from === bp ? t("studio.overrideHere") : t("studio.inheritedFrom", { source: t(from === "desktop" ? "studio.device.desktop" : `studio.device.${from}`) });
  };
  const clear = (key: StyleKey) => { if (bp !== "desktop") { useEditor.getState().clearStyleOverride(block.id, bp, key); onLog(`inherit ${key} on ${bp}`); } };
  const resolve = (v: number | string | undefined): string | number | undefined => {
    const r = parseTokenRef(v);
    if (!r) return v;
    const g = tokens[r.group as TokenGroup] as Record<string, string | number> | undefined;
    return g?.[r.name];
  };

  const showLayout = block.type === "container" || (block.styles?.direction !== undefined);
  const showTypography = TEXT_TYPES.has(block.type);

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
                className={cn("rounded-md px-1.5 py-1 text-2xs font-medium transition-colors", bp === b ? "bg-surface text-ink shadow-e1" : "text-ink-muted hover:text-ink")}
              >
                {t(b === "desktop" ? "studio.device.desktop" : `studio.device.${b}`)}
              </button>
            ))}
          </div>
        </div>
        {bp !== "desktop" ? <p className="mb-2 text-2xs leading-relaxed text-ink-muted">{t("studio.overrideHint")}</p> : null}

        <NumberRow label={t("studio.maxWidth")} value={styles.maxWidth} fallback={t("studio.fullWidth")} min={240} max={1600} step={8} tokens={tokens} tokenGroup="container" source={source("maxWidth")} overridden={overridden("maxWidth")} resolve={resolve} onClear={() => clear("maxWidth")} onChange={(v) => set("maxWidth", v)} />
        <NumberRow label={t("studio.paddingY")} value={styles.paddingY} fallback={block.type === "hero" ? 96 : 72} min={0} max={400} step={8} tokens={tokens} tokenGroup="space" source={source("paddingY")} overridden={overridden("paddingY")} resolve={resolve} onClear={() => clear("paddingY")} onChange={(v) => set("paddingY", v)} />
        <NumberRow label={t("studio.paddingX")} value={styles.paddingX} fallback={0} min={0} max={200} step={8} tokens={tokens} tokenGroup="space" source={source("paddingX")} overridden={overridden("paddingX")} resolve={resolve} onClear={() => clear("paddingX")} onChange={(v) => set("paddingX", v)} />
        <NumberRow label={t("studio.minHeight")} value={styles.minHeight} fallback={t("studio.auto")} min={0} max={1200} step={8} tokens={tokens} tokenGroup="space" source={source("minHeight")} overridden={overridden("minHeight")} resolve={resolve} onClear={() => clear("minHeight")} onChange={(v) => set("minHeight", v)} />
        <NumberRow label={t("studio.marginTop")} value={styles.marginTop} fallback={0} min={0} max={200} step={4} tokens={tokens} tokenGroup="space" source={source("marginTop")} overridden={overridden("marginTop")} resolve={resolve} onClear={() => clear("marginTop")} onChange={(v) => set("marginTop", v)} />
        <NumberRow label={t("studio.marginBottom")} value={styles.marginBottom} fallback={0} min={0} max={200} step={4} tokens={tokens} tokenGroup="space" source={source("marginBottom")} overridden={overridden("marginBottom")} resolve={resolve} onClear={() => clear("marginBottom")} onChange={(v) => set("marginBottom", v)} />

        {showLayout ? (
          <>
            <p className="pt-1 text-2xs font-semibold uppercase tracking-wider text-ink-muted">{t("studio.flexbox")}</p>
            <SegmentRow label={t("studio.direction")} value={styles.direction ?? "column"} options={["column", "row", "column-reverse", "row-reverse"]} labelOf={(v) => t(`studio.direction.${v}`)} onChange={(v) => set("direction", v)} />
            <SegmentRow label={t("studio.justify")} value={styles.justify ?? "start"} options={["start", "center", "end", "space-between", "space-around"]} labelOf={(v) => t(`studio.justify.${v}`)} onChange={(v) => set("justify", v)} />
            <SegmentRow label={t("studio.alignItems")} value={styles.alignItems ?? "stretch"} options={["start", "center", "end", "stretch"]} labelOf={(v) => t(`studio.alignItems.${v}`)} onChange={(v) => set("alignItems", v)} />
            <SegmentRow label={t("studio.wrap")} value={styles.wrap ?? "nowrap"} options={["nowrap", "wrap"]} labelOf={(v) => t(`studio.wrap.${v}`)} onChange={(v) => set("wrap", v === "nowrap" && bp === "desktop" ? undefined : v)} />
            <NumberRow label={t("studio.gap")} value={styles.gap} fallback={0} min={0} max={200} step={4} tokens={tokens} tokenGroup="space" source={source("gap")} overridden={overridden("gap")} resolve={resolve} onClear={() => clear("gap")} onChange={(v) => set("gap", v)} />
            <p className="pt-1 text-2xs font-semibold uppercase tracking-wider text-ink-muted">{t("studio.grid")}</p>
            <NumberRow label={t("studio.columns")} value={styles.columns} fallback={t("studio.flex")} min={2} max={12} step={1} tokens={tokens} tokenGroup={undefined} source={source("columns")} overridden={overridden("columns")} resolve={resolve} onClear={() => clear("columns")} onChange={(v) => set("columns", v)} />
          </>
        ) : null}

        <div className={cn(showLayout ? "mt-1" : "mt-1")}>
          <p className="mb-1 text-2xs font-medium text-ink-muted">{t("studio.align")}</p>
          <div className="grid grid-cols-3 gap-1" role="group" aria-label={t("studio.align")}>
            {(["start", "center", "end"] as const).map((a) => (
              <button
                key={a}
                type="button"
                aria-pressed={(styles.textAlign ?? styles.align) === a}
                onClick={() => set("textAlign", (styles.textAlign ?? styles.align) === a && bp === "desktop" ? undefined : a)}
                className={cn("rounded-md border px-2 py-1 text-2xs transition-colors", (styles.textAlign ?? styles.align) === a ? "border-violet/50 bg-violet/15 text-ink" : "border-line text-ink-muted hover:text-ink")}
              >
                {t(a === "start" ? "studio.alignStart" : a === "center" ? "studio.alignCenter" : "studio.alignEnd")}
              </button>
            ))}
          </div>
        </div>
      </Section>

      <Section title={t("studio.section.size")}>
        <NumberRow label={t("studio.width")} value={styles.width} fallback={t("studio.auto")} min={24} max={1920} step={8} tokens={tokens} tokenGroup="space" source={source("width")} overridden={overridden("width")} resolve={resolve} onClear={() => clear("width")} onChange={(v) => set("width", v)} />
        <NumberRow label={t("studio.height")} value={styles.height} fallback={t("studio.auto")} min={0} max={1920} step={8} tokens={tokens} tokenGroup="space" source={source("height")} overridden={overridden("height")} resolve={resolve} onClear={() => clear("height")} onChange={(v) => set("height", v)} />
      </Section>

      {showTypography ? (
        <Section title={t("studio.section.typography")}>
          <TokenRow label={t("studio.fontFamily")} value={styles.fontFamily} tokens={tokens} tokenGroup="font" placeholder={manifest?.theme.fonts.body ?? "Inter"} source={source("fontFamily")} overridden={overridden("fontFamily")} resolve={resolve} onClear={() => clear("fontFamily")} onChange={(v) => set("fontFamily", v)} />
          <NumberRow label={t("studio.fontSize")} value={styles.fontSize} fallback={16} min={8} max={120} step={1} tokens={tokens} tokenGroup="fontSize" source={source("fontSize")} overridden={overridden("fontSize")} resolve={resolve} onClear={() => clear("fontSize")} onChange={(v) => set("fontSize", v)} />
          <SelectRow label={t("studio.fontWeight")} value={styles.fontWeight} fallback={400} options={[300, 400, 500, 600, 700, 800]} tokens={tokens} source={source("fontWeight")} overridden={overridden("fontWeight")} onChange={(v) => set("fontWeight", v)} onClear={() => clear("fontWeight")} />
          <NumberRow label={t("studio.lineHeight")} value={styles.lineHeight} fallback={1.6} min={0.8} max={3} step={0.05} unit="" tokens={tokens} tokenGroup={undefined} source={source("lineHeight")} overridden={overridden("lineHeight")} resolve={resolve} onClear={() => clear("lineHeight")} onChange={(v) => set("lineHeight", v)} />
          <NumberRow label={t("studio.letterSpacing")} value={styles.letterSpacing} fallback={0} min={-0.1} max={0.5} step={0.01} unit="em" tokens={tokens} tokenGroup={undefined} source={source("letterSpacing")} overridden={overridden("letterSpacing")} resolve={resolve} onClear={() => clear("letterSpacing")} onChange={(v) => set("letterSpacing", v)} />
        </Section>
      ) : null}

      <Section title={t("studio.section.appearance")}>
        <ColorRow label={t("studio.background")} value={styles.background} tokens={tokens} source={source("background")} overridden={overridden("background")} resolve={resolve} onClear={() => clear("background")} onChange={(v) => set("background", v)} />
        <ColorRow label={t("studio.textColor")} value={styles.textColor} tokens={tokens} source={source("textColor")} overridden={overridden("textColor")} resolve={resolve} onClear={() => clear("textColor")} onChange={(v) => set("textColor", v)} />
        <NumberRow label={t("studio.radius")} value={styles.radius} fallback={0} min={0} max={64} step={2} tokens={tokens} tokenGroup="radius" source={source("radius")} overridden={overridden("radius")} resolve={resolve} onClear={() => clear("radius")} onChange={(v) => set("radius", v)} />
        <ShadowRow label={t("studio.shadow")} value={styles.shadow} tokens={tokens} source={source("shadow")} overridden={overridden("shadow")} onChange={(v) => set("shadow", v)} onClear={() => clear("shadow")} />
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
            value={typeof styles.opacity === "number" ? styles.opacity : 1}
            aria-label={t("studio.opacity")}
            onChange={(e) => set("opacity", Number(e.target.value))}
            onMouseUp={(e) => { if (Number((e.target as HTMLInputElement).value) >= 1) set("opacity", undefined); }}
            className="w-full accent-violet"
          />
          <p className="text-2xs text-ink-muted" dir="ltr">{formatNumber(Math.round((typeof styles.opacity === "number" ? styles.opacity : 1) * 100))}%</p>
        </div>
      </Section>

      <Section title={t("studio.section.responsive")}>
        {BREAKPOINTS.map((b) => {
          const hidden = block.hiddenOn?.includes(b) ?? false;
          return (
            <label key={b} className="flex items-center justify-between rounded-lg px-1 py-1.5 text-xs">
              <span className="text-ink-muted">{t("studio.hideOn", { device: t(`studio.device.${b}`) })}</span>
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
            {t("studio.clearOverrides", { device: t(`studio.device.${bp}`) })}
          </Button>
        ) : null}
      </Section>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line px-3 py-3">
      <h3 className="pb-2 text-2xs font-semibold uppercase tracking-wider text-ink-muted">{title}</h3>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

/* ── shared bits ─────────────────────────────────────────────────────────── */

interface ControlMeta {
  /** Inheritance text ("from laptop" / "overridden here") — empty on desktop. */
  source: string;
  overridden: boolean;
  onClear: () => void;
}

/** Inheritance line under a control: a dot when overridden here, otherwise where the value comes from. */
function Inheritance({ source, overridden, onClear }: ControlMeta) {
  const t = useT();
  if (!source) return null;
  return (
    <div className="flex items-center gap-1 text-2xs text-ink-muted">
      <span className={cn("inline-block size-1.5 rounded-full", overridden ? "bg-violet" : "bg-ink-muted/40")} aria-hidden />
      <span className="min-w-0 flex-1 truncate">{source}</span>
      {overridden ? (
        <button type="button" onClick={onClear} className="rounded p-0.5 text-ink-muted hover:text-ink" title={t("studio.inheritAgain")} aria-label={t("studio.inheritAgain")}>
          <RotateCcw className="size-3" />
        </button>
      ) : null}
    </div>
  );
}

/** Links a control to a design token of its group, or unlinks back to a custom value. */
function TokenPicker({ tokens, group, value, onLink, onUnlink }: {
  tokens: DesignTokens; group: TokenGroup | undefined; value: unknown; onLink: (name: string) => void; onUnlink: () => void;
}) {
  const t = useT();
  const ref = parseTokenRef(value);
  if (!group) return null;
  const entries = Object.entries(tokens[group] ?? {});
  if (ref) {
    return (
      <button type="button" onClick={onUnlink} className="inline-flex max-w-[9rem] items-center gap-1 rounded bg-violet/15 px-1.5 py-0.5 font-mono text-2xs text-violet-soft hover:bg-violet/25" title={t("studio.token.unlink")} aria-label={t("studio.token.unlink")}>
        <Link2 className="size-3 shrink-0" /><span className="truncate">{ref.name}</span>
      </button>
    );
  }
  if (!entries.length) return null;
  return (
    <select
      value=""
      onChange={(e) => { if (e.target.value) onLink(e.target.value); }}
      aria-label={t("studio.token.link")}
      className="h-6 max-w-[6rem] rounded border border-line bg-bg-2 px-1 text-2xs text-ink-muted hover:text-ink"
    >
      <option value="">$</option>
      {entries.map(([name, v]) => (
        <option key={name} value={name}>{name}{PX_GROUPS.has(group) ? ` (${String(v)}px)` : ""}</option>
      ))}
    </select>
  );
}

/** Number + slider pair; an empty value means "not set" (falls back to the renderer default).
 *  Values may be token references — shown as the resolved number with the token chip. */
function NumberRow({ label, value, fallback, min, max, step, unit = "px", tokens, tokenGroup, source, overridden, resolve, onClear, onChange }: {
  label: string; value?: number | string; fallback: number | string; min: number; max: number; step: number; unit?: string;
  tokens: DesignTokens; tokenGroup: TokenGroup | undefined; source: string; overridden: boolean; resolve: (v: number | string | undefined) => string | number | undefined;
  onClear: () => void; onChange: (v: number | string | undefined) => void;
}) {
  const t = useT();
  const linked = typeof value === "string";
  const shown = linked ? Number(resolve(value)) : value;
  const set = (raw: string) => {
    const n = Number(raw);
    if (!raw) { onChange(undefined); return; }
    if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, Math.round(n / step) * step)));
  };
  return (
    <div>
      <div className="mb-0.5 flex items-center justify-between gap-1">
        <p className="min-w-0 truncate text-2xs font-medium text-ink-muted">{label}</p>
        <div className="flex items-center gap-1">
          <TokenPicker tokens={tokens} group={tokenGroup} value={value} onLink={(name) => onChange(`$${tokenGroup}.${name}`)} onUnlink={() => onChange(shown !== undefined && Number.isFinite(Number(shown)) ? Number(shown) : undefined)} />
          <input
            type="number"
            dir="ltr"
            value={shown ?? ""}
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
        dir="ltr"
        min={min}
        max={max}
        step={step}
        value={Number.isFinite(Number(shown)) ? Number(shown) : min}
        aria-label={label}
        onChange={(e) => set(e.target.value)}
        className="w-full accent-violet"
      />
      <p className="text-2xs text-ink-muted/70" dir="ltr">{formatNumber(Number.isFinite(Number(shown)) ? Math.round(Number(shown) * 100) / 100 : Number(fallback))}{Number.isFinite(Number(fallback)) ? unit : ""}</p>
      <Inheritance source={source} overridden={overridden} onClear={onClear} />
    </div>
  );
}

function ColorRow({ label, value, tokens, source, overridden, resolve, onClear, onChange }: {
  label: string; value?: string; tokens: DesignTokens; source: string; overridden: boolean; resolve: (v: number | string | undefined) => string | number | undefined; onClear: () => void; onChange: (v: string | undefined) => void;
}) {
  const t = useT();
  const resolved = typeof value === "string" ? String(resolve(value) ?? "") : "";
  const solid = /^#[0-9a-fA-F]{6}$/.test(resolved) ? resolved : "";
  return (
    <div>
      <p className="mb-0.5 text-2xs font-medium text-ink-muted">{label}</p>
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          value={solid || "#000000"}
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
        <TokenPicker tokens={tokens} group="color" value={value} onLink={(name) => onChange(`$color.${name}`)} onUnlink={() => onChange(resolved || undefined)} />
        {value ? <button type="button" onClick={() => onChange(undefined)} className="text-2xs text-ink-muted hover:text-danger" aria-label={t("common.delete")}>✕</button> : null}
      </div>
      <Inheritance source={source} overridden={overridden} onClear={onClear} />
    </div>
  );
}

function ShadowRow({ label, value, tokens, source, overridden, onChange, onClear }: {
  label: string; value?: string; tokens: DesignTokens; source: string; overridden: boolean; onChange: (v: string | undefined) => void; onClear: () => void;
}) {
  const t = useT();
  return (
    <div>
      <p className="mb-0.5 text-2xs font-medium text-ink-muted">{label}</p>
      <div className="flex items-center gap-1.5">
        <Select value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)} aria-label={label} className="h-8 flex-1 text-xs">
          <option value="">{t("studio.none")}</option>
          {SHADOWS.map(([key, v]) => (
            <option key={key} value={v}>{t(key)}</option>
          ))}
          {value && !SHADOWS.some(([, v]) => v === value) && !parseTokenRef(value) ? <option value={value}>{t("studio.custom")}</option> : null}
        </Select>
        <TokenPicker tokens={tokens} group="shadow" value={value} onLink={(name) => onChange(`$shadow.${name}`)} onUnlink={() => onChange(undefined)} />
      </div>
      <Inheritance source={source} overridden={overridden} onClear={onClear} />
    </div>
  );
}

function SelectRow({ label, value, fallback, options, tokens, source, overridden, onChange, onClear }: {
  label: string; value?: number | string; fallback: number; options: number[]; tokens: DesignTokens; source: string; overridden: boolean; onChange: (v: number | string | undefined) => void; onClear: () => void;
}) {
  const t = useT();
  const shown = typeof value === "string" ? undefined : value;
  return (
    <div>
      <p className="mb-0.5 text-2xs font-medium text-ink-muted">{label}</p>
      <div className="flex items-center gap-1.5">
        <Select value={shown ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : undefined)} aria-label={label} className="h-8 flex-1 text-xs">
          <option value="">{t("studio.inherit")} ({fallback})</option>
          {options.map((o) => <option key={o} value={o}>{o}</option>)}
        </Select>
        <TokenPicker tokens={tokens} group="fontWeight" value={value} onLink={(name) => onChange(`$fontWeight.${name}`)} onUnlink={() => onChange(undefined)} />
      </div>
      <Inheritance source={source} overridden={overridden} onClear={onClear} />
    </div>
  );
}

function TokenRow({ label, value, tokens, tokenGroup, placeholder, source, overridden, resolve, onClear, onChange }: {
  label: string; value?: string; tokens: DesignTokens; tokenGroup: TokenGroup; placeholder: string; source: string; overridden: boolean; resolve: (v: number | string | undefined) => string | number | undefined; onClear: () => void; onChange: (v: string | undefined) => void;
}) {
  return (
    <div>
      <p className="mb-0.5 text-2xs font-medium text-ink-muted">{label}</p>
      <div className="flex items-center gap-1.5">
        <Input dir="ltr" className="h-7 flex-1 text-2xs" placeholder={placeholder} value={typeof value === "string" && parseTokenRef(value) ? String(resolve(value) ?? "") : value ?? ""} onChange={(e) => onChange(e.target.value || undefined)} aria-label={label} />
        <TokenPicker tokens={tokens} group={tokenGroup} value={value} onLink={(name) => onChange(`$${tokenGroup}.${name}`)} onUnlink={() => onChange(String(resolve(value) ?? "") || undefined)} />
      </div>
      <Inheritance source={source} overridden={overridden} onClear={onClear} />
    </div>
  );
}

function SegmentRow<T extends string>({ label, value, options, labelOf, onChange }: {
  label: string; value: T; options: readonly T[]; labelOf: (v: T) => string; onChange: (v: T) => void;
}) {
  return (
    <div>
      <p className="mb-0.5 text-2xs font-medium text-ink-muted">{label}</p>
      <div className="flex flex-wrap gap-1" role="group" aria-label={label}>
        {options.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={value === o}
            onClick={() => onChange(o)}
            className={cn("rounded-md border px-1.5 py-0.5 text-2xs transition-colors", value === o ? "border-violet/50 bg-violet/15 text-ink" : "border-line text-ink-muted hover:text-ink")}
          >
            {labelOf(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

const SHADOWS: ReadonlyArray<["studio.shadowSm" | "studio.shadowMd" | "studio.shadowLg", string]> = [
  ["studio.shadowSm", "0 2px 8px rgba(0,0,0,.12)"],
  ["studio.shadowMd", "0 8px 24px rgba(0,0,0,.18)"],
  ["studio.shadowLg", "0 20px 48px rgba(0,0,0,.28)"],
];

