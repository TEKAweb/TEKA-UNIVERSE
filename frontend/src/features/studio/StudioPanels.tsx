import { Fragment, type ReactNode } from "react";
import { Group, Panel, Separator, useDefaultLayout } from "react-resizable-panels";
import { studio } from "@/design-system/tokens";
import { useEditor } from "@/stores/editor";
import { useT } from "@/i18n";
import type { StudioPanelId } from "./studioPrefs";

/**
 * StudioPanels — the resizable workspace.
 *
 * Left (pages / layers / blocks / assets) · Canvas · Inspector. Sizes are
 * persisted by react-resizable-panels under `teka-studio-layout`, so a user
 * who prefers a narrow inspector keeps it on the next visit and on another
 * device with the same profile. Density (compact / comfortable / spacious)
 * rescales the whole rhythm through the root font-size, so the px values here
 * stay the user's *intent* rather than a per-density fork.
 *
 * Panels the user hid are not rendered at all; the visible set is passed to
 * `useDefaultLayout` so each combination remembers its own sizes, and the
 * group is keyed by that set (plus the reset counter) so it always mounts
 * with a layout that matches what is on screen.
 */

type SlotId = "left" | "canvas" | "inspector";

interface StudioPanelsProps {
  left: ReactNode;
  center: ReactNode;
  right: ReactNode;
}

export function StudioPanels({ left, center, right }: StudioPanelsProps) {
  const t = useT();
  const hiddenPanels = useEditor((s) => s.hiddenPanels);
  const layoutEpoch = useEditor((s) => s.layoutEpoch);

  const visible: SlotId[] = (["left", "canvas", "inspector"] as SlotId[]).filter(
    (id) => id === "canvas" || !hiddenPanels.includes(id as StudioPanelId),
  );
  const layout = useDefaultLayout({ id: "teka-studio-layout", panelIds: visible });

  const panels: Record<SlotId, ReactNode> = {
    left: (
      <Panel id="left" defaultSize={studio.panel.leftWidth} minSize={studio.panel.leftMin} maxSize={440} className="min-h-0">
        <div className="h-full min-h-0">{left}</div>
      </Panel>
    ),
    canvas: (
      <Panel id="canvas" minSize={studio.panel.canvasMin} className="min-h-0">
        <div className="flex h-full min-h-0 min-w-0 flex-col">{center}</div>
      </Panel>
    ),
    inspector: (
      <Panel id="inspector" defaultSize={studio.panel.inspectorWidth} minSize={studio.panel.inspectorMin} maxSize={520} className="min-h-0">
        <div className="h-full min-h-0">{right}</div>
      </Panel>
    ),
  };

  const resizerLabel = (before: SlotId) =>
    before === "left" ? t("studio.resizeLeft") : t("studio.resizeInspector");

  return (
    <Group
      key={`${visible.join("|")}#${layoutEpoch}`}
      orientation="horizontal"
      className="h-full min-h-0 w-full"
      defaultLayout={layout.defaultLayout}
      onLayoutChanged={layout.onLayoutChanged}
    >
      {visible.map((id, index) => (
        <Fragment key={id}>
          {index > 0 ? <Separator className="tk-resizer w-2 shrink-0" aria-label={resizerLabel(visible[index - 1]!)} /> : null}
          {panels[id]}
        </Fragment>
      ))}
    </Group>
  );
}
