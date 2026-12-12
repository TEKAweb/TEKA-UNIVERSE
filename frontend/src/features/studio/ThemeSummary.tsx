import { Badge, Card } from "@/components/ui/primitives";
import type { Theme } from "@/lib/manifest";
import { computeCapabilitiesClient } from "@/lib/capabilities";
import type { Manifest } from "@/lib/manifest";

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
        <p className="text-2xs leading-relaxed text-ink-muted">
          Theme editing ships with the Design Universe milestone — read-only here for now.
        </p>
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
