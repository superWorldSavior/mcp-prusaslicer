/**
 * Registration of the built widgets (`ui://mcp-prusaslicer/<widget>`, see `widgets.ts`) for
 * Deno, JSR and Node. Each widget is one self-contained HTML file: `src/ui/dist/<widget>/` next
 * to `server.ts` under Deno (checkout or JSR) and `ui-dist/<widget>/` next to the Node bundle.
 *
 * @module
 */

import { readFile } from "node:fs/promises";
import { statSync } from "node:fs";
import type { McpApp, RegisterViewersSummary } from "@mcpview/server";
import { isNotFound } from "./platform.ts";
import { SLICER_WIDGETS, slicerWidgetByKey } from "./widgets.ts";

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
        `Unable to fetch the PrusaSlicer widget from ${path}: HTTP ${response.status}.`,
      );
    }
    return await response.text();
  },
};

/**
 * Register every widget resource; `moduleUrl` is the `import.meta.url` of `server.ts`. A widget
 * whose HTML is absent is skipped with a warning and is missing from `registered`; callers must
 * only advertise the URIs that were registered.
 */
export function registerSlicerWidgets(
  app: McpApp,
  moduleUrl: string,
  fileSystem: ViewerFileSystem = defaultViewerFileSystem,
): RegisterViewersSummary {
  return app.registerViewers({
    prefix: "mcp-prusaslicer",
    viewers: SLICER_WIDGETS.map((widget) => widget.key),
    moduleUrl,
    exists: fileSystem.exists,
    readFile: fileSystem.readFile,
    humanName: (name) =>
      `PrusaSlicer ${slicerWidgetByKey(name)?.title.toLowerCase() ?? name}`,
  });
}
