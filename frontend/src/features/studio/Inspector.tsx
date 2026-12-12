import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Copy, Plus, Trash2, X } from "lucide-react";
import { blockMeta, type BlockItem } from "@/lib/manifest";
import { MOTION_PRESETS, presetByKey } from "@/lib/manifestToHtml";
import { selectedBlock, useEditor } from "@/stores/editor";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { Badge, Slider } from "@/components/ui/primitives";
import type { PushLog } from "./shared";
import { shortId } from "./shared";
import ThemeSummary from "./ThemeSummary";

/* ─────────────────────────── small building blocks ─────────────────────────── */

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line px-3 py-3">
      <h3 className="pb-2 text-2xs font-semibold uppercase tracking-wider text-ink-muted">{title}</h3>
      <div className="space-y-2.5">{children}</div>
    </section>
  );
}

/** Store-backed text field: drafts locally, commits on blur/Enter (no per-keystroke undo entries). */
function InlineInput({
  value, onCommit, placeholder, ariaLabel,
}: {
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setDraft(value); }, [value, focused]);
  return (
    <Input
      className="h-7 text-xs"
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={() => setFocused(true)}
      onBlur={() => { setFocused(false); if (draft !== value) onCommit(draft); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
    />
  );
}

function TextField({ label, value, onCommit }: { label: string; value: string; onCommit: (v: string) => void }) {
  return (
    <div>
      <Label>{label}</Label>
      <InlineInput value={value} onCommit={onCommit} ariaLabel={label} />
    </div>
  );
}

function SliderRow({
  label, value, min, max, step, suffix, onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="text-2xs text-ink-muted">{label}</span>
        <span className="font-mono text-2xs text-ink">{value}{suffix}</span>
      </div>
      <Slider value={Math.min(Math.max(value, min), max)} min={min} max={max} step={step} onChange={onChange} />
    </div>
  );
}

/** Debounce slider drags so a single gesture becomes one undo-able commit. */
function useDebouncedCommit(delay = 160) {
  const timer = useRef<number | null>(null);
  const run = useCallback((fn: () => void) => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = null; fn(); }, delay);
  }, [delay]);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  return run;
}

const TEXT_FIELDS: { field: string; label: string }[] = [
  { field: "eyebrow", label: "Eyebrow" },
  { field: "headline", label: "Headline" },
  { field: "subline", label: "Subline" },
  { field: "cta", label: "CTA" },
  { field: "ctaSecondary", label: "Secondary CTA" },
  { field: "quote", label: "Quote" },
  { field: "author", label: "Author" },
  { field: "role", label: "Role" },
  { field: "badge", label: "Badge" },
];

const ITEM_FIELDS: { key: keyof BlockItem; label: string }[] = [
  { key: "title", label: "Title" },
  { key: "description", label: "Description" },
  { key: "value", label: "Value" },
  { key: "label", label: "Label" },
];

/* ─────────────────────────── inspector ─────────────────────────── */

export default function Inspector({ onLog }: { onLog: PushLog }) {
  const manifest = useEditor((s) => s.manifest);
  const selectedId = useEditor((s) => s.selectedId);
  const block = selectedBlock(manifest, selectedId);
  const store = useEditor.getState();

  const commitSlow = useDebouncedCommit();

  /* motion */
  const preset = block?.animation ? presetByKey(block.animation) : undefined;
  const animStored: Record<string, number | string> =
    block && block.props._anim && typeof block.props._anim === "object"
      ? (block.props._anim as Record<string, number | string>)
      : {};
  const mergedAnim: Record<string, number | string> = { ...(preset?.defaults ?? {}), ...animStored };
  const [animDraft, setAnimDraft] = useState<Record<string, number | string> | null>(null);
  useEffect(() => { setAnimDraft(null); }, [block?.id, block?.animation]);
  const anim = animDraft ?? mergedAnim;

  /* styles */
  const [padDraft, setPadDraft] = useState<number | null>(null);
  const [maxDraft, setMaxDraft] = useState<number | null>(null);
  useEffect(() => { setPadDraft(null); setMaxDraft(null); }, [block?.id]);
  const paddingY = padDraft ?? (block && typeof block.styles.paddingY === "number" ? block.styles.paddingY : 72);
  const storedMaxWidth = block && typeof block.styles.maxWidth === "number" ? block.styles.maxWidth : null;
  const hasMaxWidth = storedMaxWidth !== null;
  const maxWidth = maxDraft ?? storedMaxWidth ?? 1120;

  if (!manifest) return <aside className="w-72 shrink-0 border-s border-line bg-bg-2/40" />;

  if (!block) {
    return (
      <aside className="w-72 shrink-0 overflow-y-auto border-s border-line bg-bg-2/40">
        <Section title="Theme">
          <ThemeSummary theme={manifest.theme} manifest={manifest} />
          <p className="text-2xs leading-relaxed text-ink-muted">Select a block on the canvas to edit its content, spacing and motion.</p>
        </Section>
      </aside>
    );
  }

  const meta = blockMeta(block.type);
  const items: BlockItem[] = Array.isArray(block.props.items) ? block.props.items : [];
  const index = manifest.pages.flatMap((p) => p.blocks).findIndex((b) => b.id === block.id);

  const setItems = (next: BlockItem[]) => store.updateProps(block.id, { items: next });

  const commitAnim = (next: Record<string, number | string>) => {
    setAnimDraft(next);
    commitSlow(() => {
      const st = useEditor.getState();
      const b = selectedBlock(st.manifest, st.selectedId);
      if (b && b.animation) st.setBlockAnimation(b.id, b.animation, next);
    });
  };

  const onPresetChange = (key: string) => {
    if (!key) {
      store.setBlockAnimation(block.id, undefined);
      onLog(`clear motion on ${block.type}`);
      return;
    }
    const p = presetByKey(key);
    if (!p) return;
    store.setBlockAnimation(block.id, key, { ...p.defaults, ...animStored });
    onLog(`motion ${key} on ${block.type}`, "success");
  };

  return (
    <aside className="w-72 shrink-0 overflow-y-auto border-s border-line bg-bg-2/40">
      {/* header */}
      <div className="flex items-start justify-between gap-2 border-b border-line px-3 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold">{meta?.label ?? block.type}</p>
          <p className="truncate font-mono text-2xs text-ink-muted">{shortId(block.id)}</p>
        </div>
        <div className="flex items-center gap-0.5">
          <Button variant="ghost" size="icon" className="size-7" disabled={index <= 0} aria-label="Move up"
            onClick={() => { store.nudgeBlock(block.id, -1); onLog(`move ${block.type} up`); }}>
            <ChevronUp className="size-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="size-7" disabled={index < 0} aria-label="Move down"
            onClick={() => { store.nudgeBlock(block.id, 1); onLog(`move ${block.type} down`); }}>
            <ChevronDown className="size-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="size-7" aria-label="Duplicate block"
            onClick={() => { store.duplicateBlock(block.id); toast("success", "Block duplicated"); onLog(`duplicate ${block.type}`, "success"); }}>
            <Copy className="size-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="size-7" aria-label="Delete block"
            onClick={() => { store.removeBlock(block.id); toast("info", "Block removed", "Undo with Ctrl+Z."); onLog(`delete ${block.type}`, "warn"); }}>
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* content */}
      <Section title="Content">
        {TEXT_FIELDS.filter((f) => typeof block.props[f.field] === "string").map((f) => (
          <TextField
            key={f.field}
            label={f.label}
            value={String(block.props[f.field] ?? "")}
            onCommit={(v) => store.updateProps(block.id, { [f.field]: v })}
          />
        ))}
        {TEXT_FIELDS.every((f) => typeof block.props[f.field] !== "string") ? (
          <p className="text-2xs text-ink-muted">This block has no plain-text props — its content lives in items or links.</p>
        ) : null}

        {Array.isArray(block.props.items) ? (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-2xs text-ink-muted">Items ({items.length}/8)</span>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-1.5"
                icon={<Plus className="size-3" />}
                onClick={() => {
                  if (items.length >= 8) {
                    toast("info", "Item limit reached", "A block holds at most 8 items — remove one first.");
                    return;
                  }
                  setItems([...items, { title: "New item" }]);
                  onLog(`add item to ${block.type}`);
                }}
              >
                Add
              </Button>
            </div>
            {items.map((item, i) => (
              <div key={i} className="space-y-1.5 rounded-lg border border-line bg-surface-2/40 p-2">
                <div className="flex items-center justify-between">
                  <span className="text-2xs font-medium text-ink-muted">Item {i + 1}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6"
                    aria-label={`Remove item ${i + 1}`}
                    onClick={() => setItems(items.filter((_, n) => n !== i))}
                  >
                    <X className="size-3" />
                  </Button>
                </div>
                {ITEM_FIELDS.filter((f) => f.key in item || f.key === "title").map((f) => (
                  <InlineInput
                    key={f.key}
                    value={String(item[f.key] ?? "")}
                    placeholder={f.label}
                    ariaLabel={`Item ${i + 1} ${f.label}`}
                    onCommit={(v) => setItems(items.map((it, n) => (n === i ? { ...it, [f.key]: v } : it)))}
                  />
                ))}
              </div>
            ))}
          </div>
        ) : null}
      </Section>

      {/* styles */}
      <Section title="Styles">
        <SliderRow
          label="Padding Y" value={paddingY} min={0} max={160} step={8} suffix="px"
          onChange={(v) => {
            setPadDraft(v);
            commitSlow(() => useEditor.getState().updateStyles(block.id, { paddingY: v }));
          }}
        />
        {hasMaxWidth ? (
          <div className="flex items-end gap-1.5">
            <div className="flex-1">
              <SliderRow
                label="Max width" value={maxWidth} min={640} max={1280} step={40} suffix="px"
                onChange={(v) => {
                  setMaxDraft(v);
                  commitSlow(() => useEditor.getState().updateStyles(block.id, { maxWidth: v }));
                }}
              />
            </div>
            <Button variant="ghost" size="icon" className="size-7" aria-label="Remove max width"
              onClick={() => { setMaxDraft(null); store.updateStyles(block.id, { maxWidth: undefined }); onLog(`remove max width on ${block.type}`); }}>
              <X className="size-3" />
            </Button>
          </div>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-1.5"
            icon={<Plus className="size-3" />}
            onClick={() => { store.updateStyles(block.id, { maxWidth: 1120 }); onLog(`add max width on ${block.type}`); }}
          >
            Add max width
          </Button>
        )}
      </Section>

      {/* motion */}
      <Section title="Motion">
        <div>
          <Label>Preset</Label>
          <select
            value={block.animation ?? ""}
            onChange={(e) => onPresetChange(e.target.value)}
            className="flex h-8 w-full cursor-pointer appearance-none rounded-lg border border-line bg-bg-2 px-2.5 text-xs text-ink focus:border-violet/60 focus:outline-none"
            aria-label="Motion preset"
          >
            <option value="">None</option>
            {MOTION_PRESETS.map((p) => (
              <option key={p.key} value={p.key}>{p.label}</option>
            ))}
          </select>
        </div>
        {preset ? (
          <>
            <SliderRow
              label="Duration" value={Number(anim.duration ?? 700)} min={300} max={2000} step={50} suffix="ms"
              onChange={(v) => commitAnim({ ...anim, duration: v })}
            />
            <SliderRow
              label="Delay" value={Number(anim.delay ?? 0)} min={0} max={1000} step={25} suffix="ms"
              onChange={(v) => commitAnim({ ...anim, delay: v })}
            />
            <SliderRow
              label="Stagger" value={Number(anim.stagger ?? 0)} min={0} max={300} step={5} suffix="ms"
              onChange={(v) => commitAnim({ ...anim, stagger: v })}
            />
            <p className="text-2xs leading-relaxed text-ink-muted">
              Parameters are stored on the block (_anim). Replay from the top bar Play button.
            </p>
          </>
        ) : (
          <p className="text-2xs text-ink-muted">No motion assigned. Pick a preset from Motion Lab or the list above.</p>
        )}
      </Section>
    </aside>
  );
}
