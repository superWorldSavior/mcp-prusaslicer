/**
 * @module @casys/mcp-prusaslicer
 *
 * FDM slicing estimation MCP server.
 * Slice an STL with a PrusaSlicer INI profile; get print-time and
 * material-consumption measurements from the real G-code.
 */

export { createSlicerServer } from "./server.ts";
export type { CreateSlicerServerOptions, SlicerServerRuntime } from "./server.ts";

export {
  PRINT_ESTIMATE_WIDGET,
  SLICER_DEFAULT_WIDGET,
  SLICER_WIDGETS,
  slicerWidgetByKey,
  type SlicerWidgetKind,
  type SlicerWidgetSpec,
  type SlicerWidgetWidths,
  SLICING_PROFILE_WIDGET,
} from "./src/widgets.ts";

export { SlicerToolsClient } from "./src/client.ts";
export { allTools, getToolByName, toolsByCategory } from "./src/tools/mod.ts";
export type {
  SlicerTool,
  SlicerToolCategory,
  SlicerToolHandler,
} from "./src/tools/types.ts";
export {
  parseGcodeStats,
  parsePrusaTime,
  sliceFff,
  SlicerNotFoundError,
  SlicingError,
} from "./src/api/prusa-slicer.ts";
export type {
  AppliedOverrides,
  GcodeStats,
  SliceOptions,
  SliceResult,
} from "./src/api/prusa-slicer.ts";
export {
  InputArtifactError,
  snapshotIniArtifact,
  snapshotStlArtifact,
} from "./src/api/input-artifact.ts";
