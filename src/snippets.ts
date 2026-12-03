/**
 * Level-2 `@mcpview/compose` Code Mode snippets for mcp-prusaslicer.
 *
 * Every registered tool is replayable as a snippet (`list_snippets` /
 * `run_snippet`) under its short name (`prusaslicer_estimate_fff` →
 * `estimate_fff`). The snippet runs the exact same handler as the tool, so a
 * Code Mode hub consumes real PrusaSlicer measurements without a bespoke bridge.
 *
 * @module
 */

import { registerSnippetProvider } from "@mcpview/compose/code-mode";
import type { McpApp } from "@mcpview/server";
import type { SlicerTool } from "./tools/types.ts";
import {
  DECLARED_VIEWS_META_KEY,
  type DeclaredView,
  declaredViews,
} from "./widgets.ts";

const TOOL_PREFIX = "prusaslicer_";

/** Snippet name derived from a tool name (`prusaslicer_estimate_fff` → `estimate_fff`). */
export function snippetNameFor(toolName: string): string {
  return toolName.startsWith(TOOL_PREFIX)
    ? toolName.slice(TOOL_PREFIX.length)
    : toolName;
}

function failure(code: string, message: string): Record<string, unknown> {
  return {
    isError: true,
    content: [{ type: "text", text: message }],
    structuredContent: { error: { code, message } },
  };
}

/**
 * Tool handlers return an MCP envelope (`{ content, structuredContent }`);
 * a snippet must return the measurement itself, so unwrap the envelope.
 */
export function snippetValue(result: unknown): unknown {
  if (
    result !== null && typeof result === "object" &&
    "structuredContent" in result
  ) {
    return (result as { structuredContent: unknown }).structuredContent;
  }
  return result;
}

/**
 * Register `list_snippets` / `run_snippet` replaying each tool handler. Every successful run
 * declares in `_meta["io.mcpview/views"]` the widgets able to render its result, so a board
 * can show one snippet result in several widgets (`api.panel(id, { view })`);
 * `runResourceUri` stays the default widget.
 */
export function registerSlicerSnippets(
  app: McpApp,
  tools: readonly SlicerTool[],
  runResourceUri?: string,
  views: readonly DeclaredView[] = declaredViews(),
): void {
  registerSnippetProvider(app, {
    ...(runResourceUri ? { runResourceUri } : {}),
    runAnnotations: {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
      idempotentHint: true,
    },
    snippets: tools.map((tool) => ({
      name: snippetNameFor(tool.name),
      description: tool.description,
      inputSchema: tool.inputSchema,
      async run(input: Record<string, unknown>) {
        try {
          const value = snippetValue(await tool.handler(input));
          return {
            content: [{ type: "text", text: JSON.stringify(value) }],
            structuredContent: { value },
            _meta: {
              ...(views.length > 0 ? { [DECLARED_VIEWS_META_KEY]: views } : {}),
              ...(runResourceUri ? { ui: { resourceUri: runResourceUri } } : {}),
              "io.casys/provenance": "verified-solver",
              "io.casys/engine": "mcp-prusaslicer/prusa-slicer",
            },
          };
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const code = error instanceof TypeError ? "INVALID_INPUT" : "UPSTREAM_ERROR";
          return failure(code, message);
        }
      },
    })),
  });
}
