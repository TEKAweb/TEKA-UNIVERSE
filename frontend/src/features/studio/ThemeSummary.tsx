import { Check } from "lucide-react";
import { Badge, Card } from "@/components/ui/primitives";
import type { Theme } from "@/lib/manifest";
import { computeCapabilitiesClient } from "@/lib/capabilities";
import type { Manifest } from "@/lib/manifest";
import { useEditor } from "@/stores/editor";
import { FONT_CHOICES } from "@/lib/engine/registry";
import { cn } from "@/lib/utils";

/** Font picker — every family a generated site can use, with a live Persian sample. */
function FontPicker({ theme }: { theme: Theme }) {
  const updateTheme = (fonts: Theme["fonts"]) => {
    const manifest = useEditor.getState().manifest;
    if (!manifest) return;
    useEditor.setState({ manifest: { ...manifest, theme: { ...manifest.theme, fonts } }, dirty: true });
  };
  return (
    <div className="space-y-2">
      <p className="text-2xs font-semibold uppercase tracking-wider text-ink-muted">فونت سایت</p>
      <div className="grid gap-1.5">
        {FONT_CHOICES.map((font) => {
          const active = theme.fonts.display === font.display && theme.fonts.body === font.body;
          return (
            <button
              key={font.key}
              type="button"
              onClick={() => updateTheme({ display: font.display, body: font.body })}
              aria-pressed={active}
              className={cn(
                "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-start transition-colors",
                active ? "border-violet/60 bg-violet/10" : "border-line hover:border-ink-muted/40",
              )}
            >
              <span className="min-w-0">
                <span className="block text-2xs text-ink">{font.label}</span>
                <span
                  className="block truncate text-sm text-ink-muted"
                  style={{ fontFamily: `'${font.display}', Vazirmatn, sans-serif` }}
                >
                  {font.persian ? "سلام، دنیا" : "The quick brown fox"}
                </span>
              </span>
              {active ? <Check className="size-3.5 shrink-0 text-violet-soft" /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Read-only theme summary + honest capability manifest (spec §4) shown in the
    Inspector while no block is selected. */
export default function ThemeSummary({ theme, manifest }: { theme: Theme; manifest: Manifest }) {
  const swatches = [
    { name: "bg", value: theme.palette.bg },
    { name: "surface", value: theme.palette.surface },
    { name: "text", value: theme.palette.text },
    { name: "muted", value: theme.palette.muted },
    { name: "accent", value: theme.palette.accent },
    { name: "accent2", value: theme.palette.accent2 },
  ];
  const cap = computeCapabilitiesClient(manifest);
  const missing = Object.entries(cap.backend_features).filter(([, v]) => !v.supported);

  return (
    <div className="space-y-3">
      <Card className="space-y-3 p-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium capitalize">{theme.direction}</span>
          <Badge tone={theme.mode === "dark" ? "violet" : "warning"}>{theme.mode}</Badge>
        </div>
        <div className="flex gap-1.5">
          {swatches.map((s) => (
            <span key={s.name} title={`${s.name} ${s.value}`} className="size-5 rounded-md border border-line" style={{ background: s.value }} />
          ))}
        </div>
        <p className="text-2xs leading-relaxed text-ink-muted">
          display <span className="font-mono text-ink">{theme.fonts.display}</span> · body{" "}
          <span className="font-mono text-ink">{theme.fonts.body}</span> · radius {theme.radius}px
          {theme.dir ? ` · dir ${theme.dir}` : ""}
        </p>
      </Card>

      <Card className="p-3">
        <FontPicker theme={theme} />
      </Card>

      <Card className="space-y-2.5 p-3">
        <div className="flex items-center justify-between">
          <span className="text-2xs font-semibold uppercase tracking-wider text-ink-muted">Capabilities</span>
          <Badge tone="gold">{cap.product_type.replace(/_/g, " ")}</Badge>
        </div>
        <ul className="space-y-1 text-2xs text-ink-muted">
          <li className="flex items-center justify-between">
            <span>Pages</span>
            <span className="font-mono text-ink">{cap.pages} · {cap.structure.sections} blocks</span>
          </li>
          <li className="flex items-center justify-between">
            <span>Navigation</span>
            <span className="font-mono text-ink">{cap.navigation.kind} ({cap.navigation.entries})</span>
          </li>
          <li className="flex items-center justify-between">
            <span>Animations</span>
            <span className="font-mono text-ink">{cap.interactions.animation_blocks} block(s)</span>
          </li>
          <li className="flex items-center justify-between">
            <span>Responsive preview</span>
            <span className="font-mono text-ink">desktop · tablet · mobile</span>
          </li>
          <li className="flex items-center justify-between">
            <span>Layout</span>
            <span className="font-mono text-ink">{cap.i18n.direction === "rtl" ? "RTL · فارسی" : "LTR · EN"}</span>
          </li>
          <li className="flex items-center justify-between">
            <span>Hosting</span>
            <span className="font-mono text-ink">TEKA Cloud · static</span>
          </li>
          <li className="flex items-center justify-between">
            <span>Export</span>
            <span className="font-mono text-ink">single-file html</span>
          </li>
        </ul>
        <p className="border-t border-line pt-2 text-2xs leading-relaxed text-ink-muted">
          <span className="font-medium text-ink">Not included (honest scope):</span>{" "}
          {missing.map(([key]) => key.replace(/_/g, " ")).join(", ")}. This site is a real static product —
          backend features arrive only when the platform ships them.
        </p>
      </Card>
    </div>
  );
}
