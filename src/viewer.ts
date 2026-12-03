/** Registration of the built results viewer (MCP App) for Deno, JSR and Node. */

import { readFile } from "node:fs/promises";
import { statSync } from "node:fs";
import type { McpApp, RegisterViewersSummary } from "@mcpview/server";
import { isNotFound } from "./platform.ts";

export const RESULTS_VIEWER_URI = "ui://mcp-prusaslicer/results-viewer";

export interface ViewerFileSystem {
  exists(path: string): boolean;
  readFile(path: string): string | Promise<string>;
}

function isRemote(path: string): boolean {
  return path.startsWith("https://") || path.startsWith("http://");
}

/** Local files, plus HTTPS URLs when the package is imported from JSR. */
export const defaultViewerFileSystem: ViewerFileSystem = {
  exists(path) {
    if (isRemote(path)) return true;
    try {
      return statSync(path).isFile();
    } catch (error) {
      if (isNotFound(error)) return false;
      const { code, name } = (error ?? {}) as { code?: unknown; name?: unknown };
      if (
        code === "EACCES" || code === "EPERM" || name === "PermissionDenied" ||
        name === "NotCapable"
      ) return false;
      throw error;
    }
  },
  async readFile(path) {
    if (!isRemote(path)) return await readFile(path, "utf8");
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(
        `Unable to fetch the results viewer from ${path}: HTTP ${response.status}.`,
      );
    }
    return await response.text();
  },
};

/** Register the viewer; `moduleUrl` is the `import.meta.url` of `server.ts`. */
export function registerResultsViewer(
  app: McpApp,
  moduleUrl: string,
  fileSystem: ViewerFileSystem = defaultViewerFileSystem,
): RegisterViewersSummary {
  return app.registerViewers({
    prefix: "mcp-prusaslicer",
    viewers: ["results-viewer"],
    moduleUrl,
    exists: fileSystem.exists,
    readFile: fileSystem.readFile,
    humanName: () => "PrusaSlicer print estimate",
  });
}
