import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronUp, Copy, KeyRound, Plus, Trash2, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { blockMeta, DEFAULT_THEME, findBlock, type Block, type BlockItem, type ComponentDef } from "@/lib/manifest";
import { instanceCount, isStructurallyLocked, resolveNodeRef } from "@/lib/tree";
import { MOTION_PRESETS, presetByKey } from "@/lib/manifestToHtml";
import { selectedBlock, useEditor } from "@/stores/editor";
import { toast } from "@/stores/toast";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Input";
import { Badge, Slider } from "@/components/ui/primitives";
import type { PushLog } from "./shared";
import { shortId } from "./shared";
import ThemeSummary from "./ThemeSummary";
import { useT, useLocale } from "@/i18n";
import { StyleControls } from "./StyleControls";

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

/* ── Iran-native block fields (inspector) ─────────────────────────────── */

type FieldType = "text" | "tel" | "textarea" | "select" | "color";

interface FieldDef {
  key: string;
  label: string;
  type?: FieldType;
  dir?: "ltr" | "rtl";
  hint?: string;
  options?: { value: string; label: string }[];
}

const BLOCK_FIELDS: Partial<Record<string, FieldDef[]>> = {
  whatsapp: [
    { key: "phone", label: "شماره واتساپ", type: "tel", dir: "ltr", hint: "مثل ۰۹۱۲۱۲۳۴۵۶۷" },
    { key: "message", label: "متن پیش‌فرض پیام", type: "textarea" },
    { key: "position", label: "موقعیت دکمه", type: "select", options: [{ value: "bottom-right", label: "پایین راست" }, { value: "bottom-left", label: "پایین چپ" }] },
    { key: "color", label: "رنگ دکمه", type: "color" },
    { key: "cta", label: "متن دکمه" },
  ],
  telegram: [
    { key: "username", label: "نام کاربری کانال", dir: "ltr", hint: "بدون @" },
    { key: "phone", label: "یا شماره تماس", type: "tel", dir: "ltr" },
    { key: "message", label: "متن پیش‌فرض پیام", type: "textarea" },
    { key: "position", label: "موقعیت دکمه", type: "select", options: [{ value: "bottom-right", label: "پایین راست" }, { value: "bottom-left", label: "پایین چپ" }] },
    { key: "color", label: "رنگ دکمه", type: "color" },
    { key: "cta", label: "متن دکمه" },
  ],
  contactForm: [
    { key: "headline", label: "تیتر" },
    { key: "subline", label: "زیرتیتر" },
    { key: "channel", label: "روش دریافت پیام", type: "select", options: [{ value: "whatsapp", label: "ارسال به واتساپ" }, { value: "telegram", label: "ارسال به تلگرام" }, { value: "none", label: "فقط نمایش شماره تماس" }] },
    { key: "phone", label: "شماره تماس", type: "tel", dir: "ltr" },
    { key: "submitLabel", label: "متن دکمه ارسال" },
    { key: "successMessage", label: "پیام پس از ارسال", type: "textarea" },
    { key: "namePlaceholder", label: "جایگزین فیلد نام" },
    { key: "phonePlaceholder", label: "جایگزین فیلد شماره" },
    { key: "messagePlaceholder", label: "جایگزین فیلد پیام" },
  ],
  enamad: [
    { key: "headline", label: "عنوان نشان" },
    { key: "imageUrl", label: "تصویر نشان", hint: "لینک تصویر اینماد" },
    { key: "code", label: "کد اینماد", dir: "ltr" },
    { key: "script", label: "اسکریپت اینماد", type: "textarea", hint: "فقط لینک و تصویر آن استفاده می‌شود؛ اسکریپت در ویرایشگر اجرا نمی‌شود." },
    { key: "subline", label: "توضیح", type: "textarea" },
  ],
};

/** Store-backed field: drafts locally, commits on blur/Enter. */
function BlockField({ def, value, onCommit }: { def: FieldDef; value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setDraft(value); }, [value, focused]);

  const commit = (v: string) => { if (v !== value) onCommit(v); };

  if (def.type === "select" && def.options) {
    return (
      <div>
        <Label>{def.label}</Label>
        <select
          value={value}
          onChange={(e) => commit(e.target.value)}
          className="flex h-8 w-full cursor-pointer appearance-none rounded-lg border border-line bg-bg-2 px-2.5 text-xs text-ink focus:border-violet/60 focus:outline-none"
          aria-label={def.label}
        >
          {def.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
    );
  }

  if (def.type === "color") {
    return (
      <div className="flex items-center justify-between gap-2">
        <Label>{def.label}</Label>
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#25D366"}
          onChange={(e) => commit(e.target.value)}
          className="h-7 w-12 cursor-pointer rounded border border-line bg-transparent"
          aria-label={def.label}
        />
      </div>
    );
  }

  const shared = {
    value: draft,
    placeholder: def.hint,
    "aria-label": def.label,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onFocus: () => setFocused(true),
    onBlur: () => { setFocused(false); commit(draft); },
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => { if (e.key === "Enter" && def.type !== "textarea") e.currentTarget.blur(); },
  };

  if (def.type === "textarea") {
    return (
      <div>
        <Label>{def.label}</Label>
        <textarea
          {...shared}
          rows={3}
          dir={def.dir}
          className="w-full resize-y rounded-lg border border-line bg-bg-2 px-2.5 py-2 text-xs leading-relaxed text-ink focus:border-violet/60 focus:outline-none"
        />
      </div>
    );
  }

  return (
    <div>
      <Label>{def.label}</Label>
      <Input {...shared} dir={def.dir} className="h-8 text-xs" type={def.type === "tel" ? "tel" : "text"} />
    </div>
  );
}

/** Creates a Telegram channel without the token ever touching the manifest. */
function TelegramChannelSection({ block, onLog }: { block: Block; onLog: PushLog }) {
  const t = useT();
  const [botToken, setBotToken] = useState("");
  const [chatId, setChatId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [channelId, setChannelId] = useState(String(block.props.channelId ?? ""));
  const projectId = useEditor((s) => s.projectId);

  const save = async () => {
    if (!botToken.trim() || !chatId.trim()) {
      setError("توکن ربات و شناسه چت هر دو لازم است.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const channel = await api.createContactChannel({
        kind: "telegram",
        chatId: chatId.trim(),
        botToken: botToken.trim(),
        label: block.props.headline ? String(block.props.headline) : "فرم تماس",
        projectId,
      });
      useEditor.getState().updateProps(block.id, { channelId: channel.id });
      setChannelId(channel.id);
      setBotToken("");
      toast("success", t("studio.tg.connectedToast"), t("studio.tg.connectedToastBody"));
      onLog("telegram channel connected (token encrypted server-side)", "success");
    } catch (e) {
      const message = e instanceof ApiError ? e.message : t("studio.tg.connectFailed");
      setError(message);
      onLog(`telegram channel failed — ${message}`, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-line bg-surface-2/40 p-3 space-y-2">
      <p className="flex items-center gap-1.5 text-2xs font-semibold text-ink">
        <KeyRound className="size-3.5 text-violet-soft" /> {t("studio.tg.title")}
      </p>
      {channelId ? (
        <p className="text-2xs leading-relaxed text-success">
          {t("studio.tg.connected")}
        </p>
      ) : (
        <p className="text-2xs leading-relaxed text-ink-muted">
          {t("studio.tg.hint")}
        </p>
      )}
      <Input
        value={botToken}
        onChange={(e) => setBotToken(e.target.value)}
        placeholder="123456789:AAH…"
        dir="ltr"
        className="h-8 text-xs"
        aria-label={t("studio.tg.botToken")}
        autoComplete="off"
      />
      <Input
        value={chatId}
        onChange={(e) => setChatId(e.target.value)}
        placeholder="@channel یا -100123456789"
        dir="ltr"
        className="h-8 text-xs"
        aria-label={t("studio.tg.chatId")}
      />
      {error ? <p className="text-2xs text-danger">{error}</p> : null}
      <div className="flex gap-2">
        <Button size="sm" className="flex-1" loading={busy} onClick={() => void save()}>
          {t("studio.tg.save")}
        </Button>
        {channelId ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              await api.deleteContactChannel(channelId).catch(() => undefined);
              useEditor.getState().updateProps(block.id, { channelId: "" });
              setChannelId("");
              onLog("telegram channel disconnected", "warn");
            }}
          >
            {t("studio.tg.disconnect")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Component instance controls: edit the definition, detach, exposed properties, variant. */
function InstanceSection({ instance, def, onLog }: { instance: Block; def: ComponentDef; onLog: PushLog }) {
  const t = useT();
  const store = useEditor.getState();
  return (
    <Section title={t("studio.instance.badge")}>
      <p className="truncate text-xs font-medium">{def.name}</p>
      <p className="text-2xs leading-relaxed text-ink-muted">{t("studio.instance.hint", { count: instanceCount(useEditor.getState().manifest ?? emptyManifest(), def.id) })}</p>
      <div className="flex gap-1.5">
        <Button variant="outline" size="sm" className="flex-1" onClick={() => { store.setEditingComponent(def.id); onLog(`edit component ${def.name}`); }}>{t("studio.instance.editDef")}</Button>
        <Button variant="ghost" size="sm" className="flex-1" onClick={() => { if (store.detachInstance(instance.id)) { toast("info", t("studio.instance.detached"), t("studio.instance.detachedBody")); onLog(`detach ${def.name}`, "warn"); } }}>{t("studio.instance.detach")}</Button>
      </div>
      {def.variants && def.variants.length ? (
        <div>
          <p className="mb-1 text-2xs font-medium text-ink-muted">{t("studio.instance.variant")}</p>
          <Select value={instance.variant ?? ""} onChange={(e) => store.setInstanceVariant(instance.id, e.target.value || undefined)} aria-label={t("studio.instance.variant")} className="h-8 text-xs">
            <option value="">{t("studio.none")}</option>
            {def.variants.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
          </Select>
        </div>
      ) : null}
      {def.props?.length ? (
        <div>
          <p className="mb-1 text-2xs font-medium text-ink-muted">{t("studio.instance.props")}</p>
          {def.props.map((p) => (
            <TextField
              key={p.key}
              label={p.label}
              value={String(instance.props?.[p.key] ?? p.defaultValue ?? "")}
              onCommit={(v) => store.setInstanceProp(instance.id, p.key, v)}
            />
          ))}
        </div>
      ) : null}
    </Section>
  );
}

const emptyManifest = () => ({ version: 1 as const, theme: DEFAULT_THEME, pages: [], assets: [] });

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
  { field: "imageUrl", label: "Image URL" },
];

const ITEM_FIELDS: { key: keyof BlockItem; label: string }[] = [
  { key: "title", label: "Title" },
  { key: "description", label: "Description" },
  { key: "value", label: "Value" },
  { key: "label", label: "Label" },
];

/* ─────────────────────────── inspector ─────────────────────────── */

export default function Inspector({ onLog }: { onLog: PushLog }) {
  const t = useT();
  const locale = useLocale();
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

  if (!manifest) return <aside className="h-full w-full border-s border-line tk-chrome" />;

  if (!block) {
    return (
      <aside className="tk-chrome h-full w-full overflow-y-auto border-s border-line">
        <Section title={t("studio.section.theme")}>
          <ThemeSummary theme={manifest.theme} manifest={manifest} />
          <p className="text-2xs leading-relaxed text-ink-muted">{t("studio.selectBlockHint")}</p>
        </Section>
      </aside>
    );
  }

  const meta = blockMeta(block.type);
  const items: BlockItem[] = Array.isArray(block.props.items) ? block.props.items : [];
  const loc = findBlock(manifest, block.id);
  const index = loc?.index ?? -1;
  const selectedRef = selectedId ? resolveNodeRef(manifest, selectedId) : undefined;
  const insideInstance = selectedRef?.kind === "instance-node";
  const editable = selectedId ? !isStructurallyLocked(manifest, selectedId) : false;
  const instanceDef = block.type === "component" ? manifest.components?.find((c) => c.id === block.ref) : undefined;
  const path = loc ? [...loc.ancestors, loc.block] : [];
  const nodeLabel = (b: Block) => b.name || (() => { const m = blockMeta(b.type); return m ? (locale === "fa" ? m.labelFa : m.label) : b.type; })();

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
    <aside className="tk-chrome h-full w-full overflow-y-auto border-s border-line">
      {/* header */}
      <div className="flex items-start justify-between gap-2 border-b border-line px-3 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold">{block.name || (meta ? (locale === "fa" ? meta.labelFa : meta.label) : block.type)}</p>
          {/* breadcrumb: ancestors → this node; click to select */}
          <nav aria-label={t("studio.breadcrumb")} className="flex flex-wrap items-center gap-0.5 text-2xs text-ink-muted">
            {path.map((n, i) => (
              <span key={n.id} className="flex items-center gap-0.5">
                {i > 0 ? <ChevronLeft className="size-2.5 opacity-60" aria-hidden /> : null}
                {i === path.length - 1
                  ? <span className="max-w-[9rem] truncate text-ink">{nodeLabel(n)}</span>
                  : <button type="button" className="max-w-[7rem] truncate hover:text-ink hover:underline" onClick={() => store.select(n.id)} title={nodeLabel(n)}>{nodeLabel(n)}</button>}
              </span>
            ))}
            {insideInstance ? <span className="ms-1 rounded bg-violet/15 px-1.5 py-0.5 text-violet-soft">{t("studio.instance.badge")}</span> : null}
          </nav>
        </div>
        <div className="flex items-center gap-0.5">
          <Button variant="ghost" size="icon" className="size-7" disabled={!editable || index <= 0} aria-label={t("studio.moveUp")}
            onClick={() => { store.nudgeBlock(selectedId!, -1); onLog(`move ${block.type} up`); }}>
            <ChevronUp className="size-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="size-7" disabled={!editable || index < 0 || (loc && index >= loc.siblings.length - 1)} aria-label={t("studio.moveDown")}
            onClick={() => { store.nudgeBlock(selectedId!, 1); onLog(`move ${block.type} down`); }}>
            <ChevronDown className="size-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="size-7" disabled={!editable} aria-label={t("studio.duplicateBlock")}
            onClick={() => { store.duplicateBlock(selectedId!); toast("success", t("studio.duplicated")); onLog(`duplicate ${block.type}`, "success"); }}>
            <Copy className="size-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="size-7" disabled={!editable} aria-label={t("studio.deleteBlock")}
            onClick={() => { store.removeBlock(selectedId!); toast("info", t("studio.removed"), t("studio.removedBody")); onLog(`delete ${block.type}`, "warn"); }}>
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>

      {instanceDef ? <InstanceSection instance={block} def={instanceDef} onLog={onLog} /> : null}
      {insideInstance && selectedRef ? (
        <Section title={t("studio.instance.badge")}>
          <p className="text-2xs leading-relaxed text-ink-muted">{t("studio.instance.insideHint", { name: selectedRef.def.name })}</p>
          <Button variant="outline" size="sm" className="mt-2 w-full" onClick={() => { store.setEditingComponent(selectedRef.def.id); onLog(`edit component ${selectedRef.def.name}`); }}>
            {t("studio.instance.editDef")}
          </Button>
        </Section>
      ) : null}

      {/* content */}
      <Section title={t("studio.section.content")}>
        {BLOCK_FIELDS[block.type] ? (
          <>
            {BLOCK_FIELDS[block.type]!.map((def) => (
              <BlockField
                key={def.key}
                def={def}
                value={String(block.props[def.key] ?? "")}
                onCommit={(v) => {
                  store.updateProps(block.id, { [def.key]: v });
                  onLog(`${block.type}: ${def.key} updated`);
                }}
              />
            ))}
            {block.type === "contactForm" && block.props.channel === "telegram" ? (
              <TelegramChannelSection block={block} onLog={onLog} />
            ) : null}
          </>
        ) : (
          <>
        {TEXT_FIELDS.filter((f) => typeof block.props[f.field] === "string").map((f) => (
          <TextField
            key={f.field}
            label={t(`studio.field.${f.field}` as "studio.field.title")}
            value={String(block.props[f.field] ?? "")}
            onCommit={(v) => store.updateProps(block.id, { [f.field]: v })}
          />
        ))}
        {TEXT_FIELDS.every((f) => typeof block.props[f.field] !== "string") ? (
          <p className="text-2xs text-ink-muted">{t("studio.noTextProps")}</p>
        ) : null}
          </>
        )}

        {Array.isArray(block.props.items) ? (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-2xs text-ink-muted">{t("studio.itemsCount", { count: items.length, max: 8 })}</span>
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
                    placeholder={t(`studio.field.${f.key}` as "studio.field.title")}
                    ariaLabel={`${t("studio.itemsCount", { count: i + 1, max: items.length })} — ${t(`studio.field.${f.key}` as "studio.field.title")}`}
                    onCommit={(v) => setItems(items.map((it, n) => (n === i ? { ...it, [f.key]: v } : it)))}
                  />
                ))}
              </div>
            ))}
          </div>
        ) : null}
      </Section>

      {/* styles */}
      <StyleControls block={block} onLog={onLog} />

      {/* motion */}
      <Section title={t("studio.section.motion")}>
        <div>
          <Label>{t("studio.preset")}</Label>
          <select
            value={block.animation ?? ""}
            onChange={(e) => onPresetChange(e.target.value)}
            className="flex h-8 w-full cursor-pointer appearance-none rounded-lg border border-line bg-bg-2 px-2.5 text-xs text-ink focus:border-violet/60 focus:outline-none"
            aria-label={t("studio.motionPreset")}
          >
            <option value="">{t("studio.none")}</option>
            {MOTION_PRESETS.map((p) => (
              <option key={p.key} value={p.key}>{p.label}</option>
            ))}
          </select>
        </div>
        {preset ? (
          <>
            <SliderRow
              label={t("studio.duration")} value={Number(anim.duration ?? 700)} min={300} max={2000} step={50} suffix="ms"
              onChange={(v) => commitAnim({ ...anim, duration: v })}
            />
            <SliderRow
              label={t("studio.delay")} value={Number(anim.delay ?? 0)} min={0} max={1000} step={25} suffix="ms"
              onChange={(v) => commitAnim({ ...anim, delay: v })}
            />
            <SliderRow
              label={t("studio.stagger")} value={Number(anim.stagger ?? 0)} min={0} max={300} step={5} suffix="ms"
              onChange={(v) => commitAnim({ ...anim, stagger: v })}
            />
            <p className="text-2xs leading-relaxed text-ink-muted">
              {t("studio.animNote")}
            </p>
          </>
        ) : (
          <p className="text-2xs text-ink-muted">{t("studio.noMotion")}</p>
        )}
      </Section>
    </aside>
  );
}
