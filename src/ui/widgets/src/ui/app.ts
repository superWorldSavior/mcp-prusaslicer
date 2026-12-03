import { defineComponentRegistry, defineComponentSurface } from "@mcpview/components";
import {
  definePreactComponent,
  type PreactSurfaceAppOptions,
  type PreactSurfaceComponentProps,
  type PreactSurfaceContext,
  renderStatusMessage,
  startPreactSurfaceApp,
  type SurfaceDisplayState,
} from "@mcpview/components/preact";
import { installMcpViewFonts } from "@mcpview/components/fonts";
import type { FunctionComponent } from "preact";
import type { SlicerWidgetSpec } from "../../../../widgets.ts";
import { displayStateFromToolResult, type SliceRun } from "../model/run.ts";

/** Props every PrusaSlicer widget component receives. */
export type WidgetProps = PreactSurfaceComponentProps<SliceRun>;

const APP_VERSION = "0.6.0";
const STATUS_CLASS = "slicer-widget-state";

/**
 * One widget = one single-component registry whose surface is that component. The registry is
 * the lifecycle `startPreactSurfaceApp` mounts; it is not a palette Compose chooses from.
 */
export function widgetRegistry(
  spec: SlicerWidgetSpec,
  component: FunctionComponent<WidgetProps>,
) {
  const componentKey = `slicer.${spec.key}`;
  return defineComponentRegistry<SliceRun, PreactSurfaceContext<SliceRun>>({
    components: {
      [componentKey]: definePreactComponent(
        { title: spec.title, description: spec.description },
        component,
      ),
    },
    defaultSurface: defineComponentSurface({
      layout: { type: "stack", gap: "none" },
      components: [{ id: spec.key, component: componentKey }],
    }),
  });
}

export function widgetAppOptions(
  root: HTMLElement,
  spec: SlicerWidgetSpec,
  component: FunctionComponent<WidgetProps>,
): PreactSurfaceAppOptions<SliceRun, unknown> {
  return {
    root,
    info: { name: `io.casys.mcp-prusaslicer.${spec.key}`, version: APP_VERSION },
    registry: widgetRegistry(spec, component),
    strict: true,
    surfaceClassName: "slicer-widget-surface",
    statusClassName: STATUS_CLASS,
    loadingLabel: "Waiting for a print estimate…",
    emptyLabel: "The slicer returned no result to display.",
    fromToolResult: (result): SurfaceDisplayState<SliceRun> =>
      displayStateFromToolResult(result),
    onError: (error) =>
      console.error(`[mcp-prusaslicer] ${spec.key} projection failed`, error),
  };
}

/** Entry point of one widget bundle: `entries/<key>.ts` calls this and nothing else. */
export function mountWidget(
  spec: SlicerWidgetSpec,
  component: FunctionComponent<WidgetProps>,
): void {
  const root = document.getElementById("root");
  if (!root) throw new Error(`The ${spec.key} widget root is missing.`);
  installMcpViewFonts(root.ownerDocument);
  void startPreactSurfaceApp(widgetAppOptions(root, spec, component)).catch(
    (error: unknown) => {
      root.replaceChildren(
        renderStatusMessage(
          error instanceof Error ? error.message : "The widget could not start.",
          {
            className: STATUS_CLASS,
            title: `${spec.title} unavailable`,
            tone: "danger",
          },
        ),
      );
      root.setAttribute("aria-busy", "false");
      console.error(error);
    },
  );
}
