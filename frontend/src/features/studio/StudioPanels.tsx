import type { ReactNode } from "react";
import { Group, Panel, Separator, useDefaultLayout } from "react-resizable-panels";
import { studio } from "@/design-system/tokens";

/**
 * StudioPanels — the resizable three-column workspace.
 *
 * Left (pages / layers / blocks / assets) · Canvas · Inspector. Sizes are
 * persisted by react-resizable-panels under `teka-studio-layout`, so a user
 * who prefers a narrow inspector keeps it on the next visit and on another
 * device with the same profile. Density (compact / comfortable / spacious)
 * rescales the whole rhythm through the root font-size, so the px values here
 * stay the user's *intent* rather than a per-density fork.
 */

const PANEL_IDS = ["left", "canvas", "inspector"] as const;

interface StudioPanelsProps {
  left: ReactNode;
  center: ReactNode;
  right: ReactNode;
}

export function StudioPanels({ left, center, right }: StudioPanelsProps) {
  const layout = useDefaultLayout({ id: "teka-studio-layout", panelIds: [...PANEL_IDS] });

  return (
    <Group
      orientation="horizontal"
      className="h-full min-h-0 w-full"
      defaultLayout={layout.defaultLayout}
      onLayoutChanged={layout.onLayoutChanged}
    >
      <Panel
        id="left"
        defaultSize={studio.panel.leftWidth}
        minSize={studio.panel.leftMin}
        maxSize={440}
        className="min-h-0"
      >
        <div className="h-full min-h-0">{left}</div>
      </Panel>

      <Separator className="tk-resizer w-2 shrink-0" aria-label="Resize left panel" />

      <Panel id="canvas" minSize={studio.panel.canvasMin} className="min-h-0">
        <div className="flex h-full min-h-0 min-w-0 flex-col">{center}</div>
      </Panel>

      <Separator className="tk-resizer w-2 shrink-0" aria-label="Resize inspector" />

      <Panel
        id="inspector"
        defaultSize={studio.panel.inspectorWidth}
        minSize={studio.panel.inspectorMin}
        maxSize={520}
        className="min-h-0"
      >
        <div className="h-full min-h-0">{right}</div>
      </Panel>
    </Group>
  );
}
