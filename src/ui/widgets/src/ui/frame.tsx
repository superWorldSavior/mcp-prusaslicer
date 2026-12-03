/** @jsxImportSource preact */

import { useViewerLayout } from "@mcpview/components/layout";
import type { ComponentChildren } from "preact";
import type { SlicerWidgetSpec } from "../../../../widgets.ts";
import { type WidgetSize, widgetSize } from "../model/size.ts";
import type { WidgetProps } from "./app.ts";

export interface WidgetFrameProps {
  readonly spec: SlicerWidgetSpec;
  readonly context: WidgetProps["context"];
  /** Receives the size judged from the granted width; return the widget body. */
  readonly children: (size: WidgetSize) => ComponentChildren;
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
    <div
      ref={ref}
      class="slicer-widget"
      data-widget={spec.key}
      data-kind={spec.kind}
      data-size={size}
      data-layout={layout}
      style={boundsStyle}
    >
      {children(size)}
    </div>
  );
}

/** Small caption naming the single reading and its source. */
export function WidgetCaption(
  { spec, detail }: { readonly spec: SlicerWidgetSpec; readonly detail?: string },
) {
  return (
    <p class="slicer-widget-caption">
      <span>PrusaSlicer · {spec.title}</span>
      {detail && <span class="slicer-widget-caption-detail">{detail}</span>}
    </p>
  );
}
