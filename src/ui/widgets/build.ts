import { dirname, fromFileUrl, join } from "@std/path";
import { SLICER_WIDGETS, type SlicerWidgetSpec } from "../../widgets.ts";

const here = dirname(fromFileUrl(import.meta.url));
const DIST = join(here, "..", "dist");
/** Committed lockfile: the bundle resolves exactly the audited dependency graph. */
export const WIDGETS_LOCK = join(here, "deno.lock");

/** Where the committed single-file HTML of one widget lives (`src/ui/dist/<key>/index.html`). */
export function versionedWidgetPath(widget: SlicerWidgetSpec): string {
  return join(DIST, widget.key, "index.html");
}

/** Bundle `src/entries/<key>.ts` and inline it with the CSS into one self-contained HTML file. */
export async function buildWidget(
  widget: SlicerWidgetSpec,
  output: string,
): Promise<void> {
  const temporaryDirectory = await Deno.makeTempDir({
    prefix: `mcp-prusaslicer-${widget.key}-`,
  });
  const bundlePath = join(temporaryDirectory, "widget.js");
  try {
    const result = await new Deno.Command(Deno.execPath(), {
      args: [
        "bundle",
        "--config",
        join(here, "deno.json"),
        `--lock=${WIDGETS_LOCK}`,
        "--frozen",
        "--check",
        "--platform=browser",
        "--minify",
        join(here, "src", "entries", `${widget.key}.ts`),
        "--output",
        bundlePath,
      ],
      stdout: "piped",
      stderr: "piped",
    }).output();
    if (!result.success) throw new Error(new TextDecoder().decode(result.stderr));
    const template = await Deno.readTextFile(join(here, "index.html"));
    const css = await Deno.readTextFile(join(here, "src", "styles.css"));
    const js = await Deno.readTextFile(bundlePath);
    const html = template
      .replace(
        "/* TITLE_PLACEHOLDER */",
        () => `PrusaSlicer ${widget.title.toLowerCase()}`,
      )
      .replace("/* STYLES_PLACEHOLDER */", () => css)
      .replace(
        "/* BUNDLE_PLACEHOLDER */",
        () => js.replaceAll("</script", "<\\/script"),
      )
      .replaceAll(/[ \t]+(?=\r?\n)/g, "");
    await Deno.mkdir(dirname(output), { recursive: true });
    await Deno.writeTextFile(output, html);
  } finally {
    await Deno.remove(temporaryDirectory, { recursive: true });
  }
  console.log(`[widget] wrote ${output}`);
}

/** Build every widget into `src/ui/dist/`, or into `outputRoot/<key>/index.html`. */
export async function buildWidgets(outputRoot = DIST): Promise<void> {
  for (const widget of SLICER_WIDGETS) {
    await buildWidget(widget, join(outputRoot, widget.key, "index.html"));
  }
}

if (import.meta.main) {
  await buildWidgets();
}
