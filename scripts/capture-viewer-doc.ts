/// <reference lib="deno.ns" />

/**
 * Capture docs/assets/<view>.png for every documented widget from the committed view
 * bundles through a documentation host, so the README images are reproducible: same
 * recorded tool result, same handshake, same viewport, headless Chrome.
 *
 * The recorded result is docs/fixtures/bracket.estimate.json: the real output of
 * `prusaslicer_estimate_fff` for docs/fixtures/bracket.stl with
 * docs/fixtures/pla_0.4_0.2.ini (input in docs/fixtures/bracket.estimate.input.json).
 *
 * Usage: deno task capture:docs
 *   CHROME_BIN  headless-capable Chrome binary (default: local Chrome / shell)
 *   FFMPEG_BIN  optional ffmpeg; when found the PNG is re-encoded deterministically
 */

import { dirname, fromFileUrl, join } from "@std/path";

const root = dirname(dirname(fromFileUrl(import.meta.url)));
const fixturePath = join(root, "docs/fixtures/bracket.estimate.json");
/** Same 520 px frame for both widgets; the height stops just under the content. */
const VIEWS = [
  { key: "print-estimate", width: 520, height: 213 },
  { key: "slicing-profile", width: 520, height: 356 },
] as const;
/** Chrome and ffmpeg both finish in seconds; a deadline keeps a stuck one from hanging. */
const TOOL_DEADLINE_MS = 60_000;

for (
  const required of [
    "docs/fixtures/bracket.estimate.json",
    ...VIEWS.map((view) => `src/ui/dist/${view.key}/index.html`),
  ]
) {
  await Deno.stat(join(root, required)).catch(() => {
    throw new Error(
      `CAPTURE_INPUT_MISSING ${required} — run deno task build:ui or restore the fixture`,
    );
  });
}

const recorded = JSON.parse(await Deno.readTextFile(fixturePath));

let resolvePort!: (port: number) => void;
const listening = new Promise<number>((resolve) => resolvePort = resolve);
const server = Deno.serve(
  { hostname: "127.0.0.1", port: 0, onListen: ({ port }) => resolvePort(port) },
  async (request) => {
    const { pathname } = new URL(request.url);
    const [, kind, key] = pathname.split("/");
    const view = VIEWS.find((candidate) => candidate.key === key);
    if (!view) return new Response("Not found", { status: 404 });
    const html = kind === "viewer"
      ? await Deno.readTextFile(join(root, `src/ui/dist/${key}/index.html`))
      : kind === "host"
      ? documentationHostHtml(view.key, view.width, view.height, recorded)
      : undefined;
    if (html === undefined) return new Response("Not found", { status: 404 });
    return new Response(html, {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  },
);

const port = await listening;
// The raw frames land in docs/assets so the task only needs that folder writable.
const rawDirectory = join(root, "docs/assets/.raw");
try {
  await Deno.mkdir(rawDirectory, { recursive: true });
  await Deno.mkdir(join(root, "docs/assets"), { recursive: true });
  const chrome = await findExecutable([
    Deno.env.get("CHROME_BIN"),
    "/opt/homebrew/bin/chrome-headless-shell",
    "/usr/local/bin/chrome-headless-shell",
    "/usr/bin/chrome-headless-shell",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ], "CHROME_BIN");
  const ffmpeg = await findExecutable([
    Deno.env.get("FFMPEG_BIN"),
    "/opt/homebrew/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
    "/usr/bin/ffmpeg",
  ]).catch(() => undefined);
  for (const view of VIEWS) {
    const outputPath = join(root, `docs/assets/${view.key}.png`);
    const rawScreenshot = join(rawDirectory, `${view.key}.png`);
    await run(chrome, [
      "--headless=new",
      "--disable-background-networking",
      "--disable-gpu",
      // The sandboxed App frame must share the page's renderer so the handshake
      // round-trip stays inside the virtual-time budget.
      "--disable-features=IsolateSandboxedIframes",
      "--force-color-profile=srgb",
      "--force-device-scale-factor=2",
      "--hide-scrollbars",
      // Locale-sensitive formatting must not follow the capturing machine.
      "--lang=en-US",
      "--run-all-compositor-stages-before-draw",
      "--timeout=8000",
      "--virtual-time-budget=8000",
      `--window-size=${view.width},${view.height}`,
      `--screenshot=${rawScreenshot}`,
      `http://127.0.0.1:${port}/host/${view.key}`,
    ]);
    if (ffmpeg) {
      await run(ffmpeg, [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        rawScreenshot,
        "-compression_level",
        "9",
        "-pred",
        "mixed",
        outputPath,
      ]);
    } else {
      await Deno.copyFile(rawScreenshot, outputPath);
    }
    const { size } = await Deno.stat(outputPath);
    console.log(
      `[capture:docs] wrote ${outputPath} (${(size / 1024).toFixed(1)} KiB)`,
    );
  }
} finally {
  await server.shutdown();
  await Deno.remove(rawDirectory, { recursive: true }).catch(() => {});
}

/** A minimal MCP Apps host: answers ui/initialize and delivers the recorded result. */
function documentationHostHtml(
  key: string,
  width: number,
  height: number,
  result: { content: unknown; structuredContent: unknown },
): string {
  const serialized = JSON.stringify(result).replaceAll("<", "\\u003c");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${key}</title>
    <style>
      html, body { width: 100%; height: 100%; margin: 0; overflow: hidden; background: #ffffff; }
      iframe { display: block; width: 100%; height: 100%; border: 0; background: transparent; }
    </style>
  </head>
  <body>
    <iframe id="viewer" sandbox="allow-scripts" src="/viewer/${key}" title="${key}"></iframe>
    <script>
      const result = ${serialized};
      const frame = document.getElementById("viewer");
      window.addEventListener("message", (event) => {
        if (event.source !== frame.contentWindow || !event.data || event.data.jsonrpc !== "2.0") return;
        const message = event.data;
        const post = (value) => frame.contentWindow.postMessage(value, "*");
        if (message.method === "ui/initialize") {
          post({
            jsonrpc: "2.0",
            id: message.id,
            result: {
              protocolVersion: message.params.protocolVersion,
              hostInfo: { name: "prusaslicer-doc-capture-host", version: "1.0.0" },
              hostCapabilities: {},
              hostContext: {
                theme: "light",
                displayMode: "inline",
                availableDisplayModes: ["inline"],
                locale: "en-US",
                platform: "web",
                containerDimensions: { width: ${width}, maxHeight: ${height} },
              },
            },
          });
          return;
        }
        if (message.method === "ui/notifications/initialized") {
          post({
            jsonrpc: "2.0",
            method: "ui/notifications/tool-result",
            params: result,
          });
          return;
        }
        if (Object.prototype.hasOwnProperty.call(message, "id")) {
          post({ jsonrpc: "2.0", id: message.id, result: {} });
        }
      });
    </script>
  </body>
</html>`;
}

async function findExecutable(
  candidates: readonly (string | undefined)[],
  variable = "FFMPEG_BIN",
): Promise<string> {
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      if ((await Deno.stat(candidate)).isFile) return candidate;
    } catch {
      // Try the next documented local executable.
    }
  }
  throw new Error(`CAPTURE_TOOL_MISSING set ${variable} to a local executable`);
}

async function run(command: string, args: readonly string[]): Promise<void> {
  const result = await new Deno.Command(command, {
    args: [...args],
    stdout: "piped",
    stderr: "piped",
    signal: AbortSignal.timeout(TOOL_DEADLINE_MS),
  }).output();
  if (result.success) return;
  throw new Error(
    `${command} failed (${result.code}): ${
      new TextDecoder().decode(result.stderr).trim()
    }`,
  );
}
