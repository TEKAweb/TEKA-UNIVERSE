import { Badge, Card } from "@/components/ui/primitives";
import type { Theme } from "@/lib/manifest";

/** Read-only theme summary shown in the Inspector while no block is selected.
    Honest scope: theme editing ships with the Design Universe milestone. */
export default function ThemeSummary({ theme }: { theme: Theme }) {
  const swatches = [
    { name: "bg", value: theme.palette.bg },
    { name: "surface", value: theme.palette.surface },
    { name: "text", value: theme.palette.text },
    { name: "muted", value: theme.palette.muted },
    { name: "accent", value: theme.palette.accent },
    { name: "accent2", value: theme.palette.accent2 },
  ];
  return (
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
  );
}
