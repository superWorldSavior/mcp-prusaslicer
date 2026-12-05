/**
 * The widget catalog of `@casys/mcp-prusaslicer`: one small MCP App per reading.
 *
 * Each widget is its own `ui://mcp-prusaslicer/<key>` resource that shows ONE thing (a stat or
 * a table) and adapts to the width its host grants. This file is the single source of truth
 * for the resource URIs and for the widths each widget supports: the server registers the
 * resources, the widget bundles read their width tiers from here, and a Compose board reads
 * `supportedWidths` to offer its resize handle.
 *
 * Dependency-free on purpose: the browser widget bundles import this file.
 *
 * @module
 */

/** What a widget shows. A widget never mixes kinds. */
export type SlicerWidgetKind = "stat" | "table" | "chart";

/** The three widths (CSS pixels) a widget supports, narrowest first. */
export type SlicerWidgetWidths = readonly [number, number, number];

/** Static description of one widget. */
export interface SlicerWidgetSpec {
  /** Viewer directory name: `src/ui/dist/<key>/index.html`. */
  readonly key: string;
  /** MCP App resource URI served by the server. */
  readonly uri: string;
  readonly kind: SlicerWidgetKind;
  /** Short human name, also the panel title on a board. */
  readonly title: string;
  /** What the single reading is, one sentence. */
  readonly description: string;
  /**
   * Widths the host may grant, in CSS pixels. The widget shows the essential at the first, the
   * full detail of its one reading at the last. A Compose board passes this list as
   * `SnippetPanelView.supportedWidths`.
   */
  readonly supportedWidths: SlicerWidgetWidths;
}

/** Stat: print time and filament consumption of the sliced part. */
export const PRINT_ESTIMATE_WIDGET = {
  key: "print-estimate",
  uri: "ui://mcp-prusaslicer/print-estimate",
  kind: "stat",
  title: "Print estimate",
  description: "Print time and filament consumption measured from the produced G-code.",
  supportedWidths: [280, 380, 520],
} as const satisfies SlicerWidgetSpec;

/** Table: the effective slicing parameters read back from the emitted G-code. */
export const SLICING_PROFILE_WIDGET = {
  key: "slicing-profile",
  uri: "ui://mcp-prusaslicer/slicing-profile",
  kind: "table",
  title: "Slicing profile",
  description: "Effective slicing parameters the estimate was produced with.",
  supportedWidths: [320, 440, 640],
} as const satisfies SlicerWidgetSpec;

/** Chart: interactive 2D layer-by-layer G-code extrusion cross-section viewer. */
export const LAYER_TOOLPATH_WIDGET = {
  key: "layer-toolpath",
  uri: "ui://mcp-prusaslicer/layer-toolpath",
  kind: "chart",
  title: "Layer toolpath",
  description:
    "Interactive 2D layer cross-section viewer with Z-height slider and feature toggles.",
  supportedWidths: [360, 520, 740],
} as const satisfies SlicerWidgetSpec;

/** Chart: stacked feature overhead bars, Z-height layer profile, and breakdown table. */
export const PRINT_BREAKDOWN_WIDGET = {
  key: "print-breakdown",
  uri: "ui://mcp-prusaslicer/print-breakdown",
  kind: "chart",
  title: "Feature & Z-profile",
  description:
    "Time and filament distribution by extrusion feature with Z-height layer profile.",
  supportedWidths: [360, 520, 740],
} as const satisfies SlicerWidgetSpec;

/** Every widget, in the order a board should offer them. */
export const SLICER_WIDGETS = [
  PRINT_ESTIMATE_WIDGET,
  SLICING_PROFILE_WIDGET,
  LAYER_TOOLPATH_WIDGET,
  PRINT_BREAKDOWN_WIDGET,
] as const;

/** Widget shown by tools and by `run_snippet` that do not name a more specific one. */
export const SLICER_DEFAULT_WIDGET = PRINT_ESTIMATE_WIDGET;

/** Look a widget up by its viewer key; `undefined` when unknown. */
export function slicerWidgetByKey(key: string): SlicerWidgetSpec | undefined {
  return SLICER_WIDGETS.find((widget) => widget.key === key);
}

/** One entry of `_meta["io.mcpview/views"]`: a widget able to render a snippet result. */
export interface DeclaredView {
  /** Widget key; matches `^[a-z0-9][a-z0-9-]{0,63}$`. */
  readonly name: string;
  readonly resourceUri: string;
  /** At most 120 characters. */
  readonly title: string;
  readonly supportedWidths: readonly number[];
}

/** `_meta` key under which a snippet result lists the widgets able to render it. */
export const DECLARED_VIEWS_META_KEY = "io.mcpview/views";

/**
 * The views to declare on a snippet result, derived from the catalog so that URIs and widths
 * have one source of truth. `registeredKeys` restricts the list to widgets whose HTML is
 * actually served (a widget that is not built must not be advertised).
 */
export function declaredViews(
  registeredKeys?: readonly string[],
): DeclaredView[] {
  return SLICER_WIDGETS
    .filter((widget) =>
      registeredKeys === undefined || registeredKeys.includes(widget.key)
    )
    .map((widget) => ({
      name: widget.key,
      resourceUri: widget.uri,
      title: widget.title.slice(0, 120),
      supportedWidths: [...widget.supportedWidths],
    }));
}
