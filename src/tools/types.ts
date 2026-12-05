/**
 * Shared types for mcp-prusaslicer tools.
 *
 * One file per category; all categories export SlicerTool instances registered
 * via SlicerToolsClient.
 */

import type { GcodeAnalysis } from "../api/gcode-analysis.ts";

export type {
  GcodeAnalysis,
  GcodeBoundingBoxMm,
  GcodeFeatureBreakdownItem,
  GcodeFeatureCategory,
  GcodeLayerPath,
  GcodeLayerProfilePoint,
  GcodeSampleLayer,
} from "../api/gcode-analysis.ts";

export type SlicerToolCategory = "estimation";

export type SlicerToolHandler = (
  args: Record<string, unknown>,
) => Promise<unknown> | unknown;

/** Optional G-code telemetry attachment shared across estimation tools and snippets. */
export interface WithOptionalGcodeAnalysis {
  readonly gcodeAnalysis?: GcodeAnalysis;
}

export interface SlicerTool {
  name: string;
  description: string;
  category: SlicerToolCategory;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
  handler: SlicerToolHandler;
}
