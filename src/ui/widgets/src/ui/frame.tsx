/** @jsxImportSource preact */

import { useViewerLayout } from "@mcpview/components/layout";
import type { ComponentChildren } from "preact";
import type { SlicerWidgetSpec } from "../../../../widgets.ts";
import { type WidgetSize, widgetSize } from "../model/size.ts";
import type { WidgetProps } from "./app.ts";
import { type ComposeBridge, ComposeSync } from "./compose.tsx";

export interface WidgetFrameProps {
  readonly spec: SlicerWidgetSpec;
  readonly context: WidgetProps["context"];
  /** Receives the size judged from the granted width and the compose sync bridge. */
  readonly children: (size: WidgetSize, compose: ComposeBridge) => ComponentChildren;
}

/**
 * Shell of every widget. The width comes from the host context first (`containerDimensions`,
 * which a Compose board updates when the resize handle moves) and from a measure of this
 * element otherwise; the size is its rank among the widget's declared `supportedWidths`.
 */
export function WidgetFrame({ spec, context, children }: WidgetFrameProps) {
  const { ref, width, layout, boundsStyle } = useViewerLayout<HTMLDivElement>(
    context.hostContext,
  );
  const size = widgetSize(width, spec.supportedWidths);
  return (
    <ComposeSync>
      {(compose) => (
        <div
          ref={ref}
          class="slicer-widget"
          data-widget={spec.key}
          data-kind={spec.kind}
          data-size={size}
          data-layout={layout}
          style={boundsStyle}
        >
          {children(size, compose)}
        </div>
      )}
    </ComposeSync>
  );
}

/** Small caption naming the single reading, its source, and optional compact actions. */
export function WidgetCaption(
  { spec, detail, actions }: {
    readonly spec: SlicerWidgetSpec;
    readonly detail?: string;
    readonly actions?: ComponentChildren;
  },
) {
  return (
    <div class="slicer-widget-caption">
      <span>PrusaSlicer · {spec.title}</span>
      <span class="slicer-widget-caption-right">
        {detail && <span class="slicer-widget-caption-detail">{detail}</span>}
        {actions}
      </span>
    </div>
  );
}
