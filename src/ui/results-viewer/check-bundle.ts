import { join } from "@std/path";
import { buildResultsViewer, VERSIONED_RESULTS_VIEWER } from "./build.ts";

const temporaryDirectory = await Deno.makeTempDir({ prefix: "mcp-prusaslicer-fresh-" });
const rebuiltPath = join(temporaryDirectory, "index.html");
try {
  await buildResultsViewer(rebuiltPath);
  const [versioned, rebuilt] = await Promise.all([
    Deno.readTextFile(VERSIONED_RESULTS_VIEWER),
    Deno.readTextFile(rebuiltPath),
  ]);
  if (versioned !== rebuilt) {
    throw new Error("The versioned viewer is stale. Run deno task build:ui.");
  }
  console.log("[result-viewer] versioned bundle is current");
} finally {
  await Deno.remove(temporaryDirectory, { recursive: true });
}
