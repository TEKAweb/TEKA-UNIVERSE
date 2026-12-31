/**
 * Design System panel (v5) — global design tokens.
 * Tokens are named values (`$group.name`) that node styles reference; the
 * renderer resolves them at render time, so editing a token re-themes every
 * element that uses it. Renaming rewrites every reference; deleting first
 * replaces references by their resolved literal value (nothing changes look).
 */

import { useState } from "react";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { TOKEN_GROUPS, type DesignTokens, type TokenGroup } from "@/lib/manifest";
import { useEditor } from "@/stores/editor";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { Badge } from "@/components/ui/primitives";
import { useT, formatNumber } from "@/i18n";
import { cn } from "@/lib/utils";
import type { PushLog } from "./shared";

const NUMERIC: Record<TokenGroup, boolean> = { color: false, font: false, fontSize: true, fontWeight: true, space: true, radius: true, shadow: false, container: true };

export function DesignSystemPanel({ onLog }: { onLog: PushLog }) {
  const t = useT();
  const manifest = useEditor((s) => s.manifest);
  const activePageId = useEditor((s) => s.activePageId);
  const [scope, setScope] = useState<"global" | "page">("global");
  const [adding, setAdding] = useState<TokenGroup | null>(null);
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<{ group: TokenGroup; name: string; value: string } | null>(null);
  const [draftValue, setDraftValue] = useState("");

  const page = manifest?.pages.find((p) => p.id === activePageId);
  const tokens: DesignTokens = scope === "page" ? (page?.tokens ?? {}) : (manifest?.theme.tokens ?? {});
  const store = useEditor.getState();

  const setValue = (group: TokenGroup, name: string, raw: string) => {
    const value = NUMERIC[group] ? Number(raw) : raw;
    if (NUMERIC[group] && !Number.isFinite(value)) return;
    store.setToken(group, name, value, scope === "page");
    onLog(`${scope} token ${group}.${name} → ${String(value)}`);
  };
  const addToken = () => {
    if (!adding) return;
    const name = newName.trim().replace(/[^\w-]/g, "-").slice(0, 32);
    if (!name || tokens[adding]?.[name] !== undefined) return;
    const fallback = NUMERIC[adding] ? 16 : adding === "color" ? "#8657FF" : "";
    store.setToken(adding, name, NUMERIC[adding] ? Number(fallback) : fallback, scope === "page");
    onLog(`add ${scope} token ${adding}.${name}`);
    setAdding(null);
    setNewName("");
  };
  const startRename = (group: TokenGroup, name: string) => { setRenaming({ group, name, value: name }); setDraftValue(name); };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="tk-segment flex items-center rounded-lg p-0.5" role="group" aria-label={t("studio.ds.scope")}>
          {(["global", "page"] as const).map((s) => (
            <button key={s} type="button" aria-pressed={scope === s} onClick={() => setScope(s)} className={cn("rounded-md px-2 py-1 text-2xs font-medium transition-colors", scope === s ? "bg-surface text-ink shadow-e1" : "text-ink-muted hover:text-ink")}>
              {t(s === "global" ? "studio.ds.global" : "studio.ds.page")}
            </button>
          ))}
        </div>
        <Select value={adding ?? ""} onChange={(e) => { setAdding(e.target.value ? (e.target.value as TokenGroup) : null); setNewName(""); }} aria-label={t("studio.ds.addToken")} className="h-7 w-28 text-2xs">
          <option value="">{t("studio.ds.addToken")}</option>
          {TOKEN_GROUPS.map((g) => <option key={g} value={g}>{t(`studio.ds.group.${g}`)}</option>)}
        </Select>
      </div>
      <p className="text-2xs leading-relaxed text-ink-muted">{scope === "page" ? t("studio.ds.pageHint", { page: page?.name ?? "" }) : t("studio.ds.globalHint")}</p>

      {adding ? (
        <div className="flex gap-1.5">
          <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t("studio.ds.tokenName")} className="h-8 text-xs" dir="ltr" onKeyDown={(e) => { if (e.key === "Enter") addToken(); }} />
          <Button variant="primary" size="sm" onClick={addToken} disabled={!newName.trim()} icon={<Plus className="size-3" />}>{t("studio.ds.add")}</Button>
        </div>
      ) : null}

      {TOKEN_GROUPS.map((group) => {
        const entries = Object.entries(tokens[group] ?? {});
        if (!entries.length) return null;
        return (
          <div key={group} className="space-y-1">
            <p className="text-2xs font-semibold uppercase tracking-wider text-ink-muted">{t(`studio.ds.group.${group}`)}</p>
            {entries.map(([name, value]) => {
              const usage = store.tokenUsage(group, name);
              const isRenaming = renaming?.group === group && renaming.name === name;
              const isColor = group === "color" || (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value));
              return (
                <div key={name} className="flex items-center gap-1.5 rounded-lg border border-line bg-surface/70 px-2 py-1">
                  {isColor ? <span className="size-4 shrink-0 rounded border border-line" style={{ background: String(value) }} aria-hidden /> : null}
                  {isRenaming ? (
                    <Input autoFocus value={draftValue} onChange={(e) => setDraftValue(e.target.value)} onBlur={() => setRenaming(null)} onKeyDown={(e) => { if (e.key === "Enter") { if (store.renameToken(group, name, draftValue)) onLog(`rename token ${group}.${name} → ${draftValue}`); setRenaming(null); } if (e.key === "Escape") setRenaming(null); }} className="h-6 min-w-0 flex-1 text-2xs" dir="ltr" aria-label={t("studio.ds.rename")} />
                  ) : (
                    <button type="button" onClick={() => startRename(group, name)} className="min-w-0 flex-1 truncate text-start text-xs text-ink hover:underline" title={t("studio.ds.rename")} dir="ltr">{name}</button>
                  )}
                  {usage ? <Badge tone="violet">{formatNumber(usage)}</Badge> : null}
                  <Input
                    dir="ltr"
                    value={isRenaming ? String(value) : String(value)}
                    onChange={(e) => setValue(group, name, e.target.value)}
                    aria-label={`${name} value`}
                    className={cn("h-6 w-24 text-2xs", isColor && "font-mono")}
                  />
                  <Button variant="ghost" size="sm" className="h-6 px-1.5 text-2xs text-danger hover:bg-danger/10" onClick={() => { const n = store.deleteToken(group, name, scope === "page"); onLog(`delete token ${group}.${name} (${n} references unlinked)`, "warn"); }} aria-label={t("studio.ds.delete")}>
                    <Trash2 className="size-3" />
                  </Button>
                </div>
              );
            })}
          </div>
        );
      })}

      <p className="flex items-start gap-1 text-2xs leading-relaxed text-ink-muted/80">
        <RotateCcw className="mt-0.5 size-3 shrink-0" />
        {t("studio.ds.deleteHint")}
      </p>
    </div>
  );
}

