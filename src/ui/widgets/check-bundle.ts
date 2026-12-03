import { join } from "@std/path";
import { SLICER_WIDGETS } from "../../widgets.ts";
import { buildWidgets, versionedWidgetPath } from "./build.ts";

const temporaryDirectory = await Deno.makeTempDir({
  prefix: "mcp-prusaslicer-widget-freshness-",
});
try {
  await buildWidgets(temporaryDirectory);
  const stale: string[] = [];
  for (const widget of SLICER_WIDGETS) {
    const [versioned, rebuilt] = await Promise.all([
      Deno.readTextFile(versionedWidgetPath(widget)).catch(() => ""),
      Deno.readTextFile(join(temporaryDirectory, widget.key, "index.html")),
    ]);
    if (versioned !== rebuilt) stale.push(widget.key);
  }
  if (stale.length > 0) {
    throw new Error(
      `Versioned PrusaSlicer widget bundle(s) stale or missing: ${
        stale.join(", ")
      }. Run deno task build:ui and commit them.`,
    );
  }
  console.log(`[widget] ${SLICER_WIDGETS.length} versioned bundles are current`);
} finally {
  await Deno.remove(temporaryDirectory, { recursive: true });
}
