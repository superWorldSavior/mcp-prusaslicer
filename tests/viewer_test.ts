import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import { createSlicerServer } from "../server.ts";
import { SLICER_DEFAULT_WIDGET, SLICER_WIDGETS } from "../src/widgets.ts";

const PROTOCOL = "2026-07-28";

async function rpc(method: string, params: Record<string, unknown>, name?: string) {
  const { app } = createSlicerServer({ logger: () => {} });
  const handler = await app.getFetchHandler();
  const response = await handler(
    new Request("http://127.0.0.1/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": PROTOCOL,
        "Mcp-Method": method,
        ...(name ? { "Mcp-Name": name } : {}),
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method,
        params: {
          ...params,
          _meta: {
            "io.modelcontextprotocol/protocolVersion": PROTOCOL,
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      }),
    }),
  );
  return await response.json();
}

type ToolWithUi = { name: string; _meta?: { ui?: { resourceUri?: string } } };

Deno.test("every widget is registered by the server", () => {
  const { registeredWidgets, hasDefaultWidget } = createSlicerServer({
    logger: () => {},
  });
  assertEquals(registeredWidgets, SLICER_WIDGETS.map((widget) => widget.key));
  assert(hasDefaultWidget);
});

Deno.test("tools/list advertises the default widget on the estimate tool", async () => {
  const body = await rpc("tools/list", {});
  const tools = body.result.tools as ToolWithUi[];
  const tool = tools.find((item) => item.name === "prusaslicer_estimate_fff");
  assertEquals(tool?._meta?.ui?.resourceUri, SLICER_DEFAULT_WIDGET.uri);
  const run = tools.find((item) => item.name === "run_snippet");
  assertEquals(run?._meta?.ui?.resourceUri, SLICER_DEFAULT_WIDGET.uri);
});

Deno.test("resources/list exposes one resource per widget", async () => {
  const body = await rpc("resources/list", {});
  const uris = (body.result.resources as { uri: string }[]).map((item) => item.uri);
  for (const widget of SLICER_WIDGETS) assert(uris.includes(widget.uri), widget.uri);
  assertEquals(
    uris.filter((uri) => uri.startsWith("ui://mcp-prusaslicer/")).length,
    SLICER_WIDGETS.length,
  );
});

for (const widget of SLICER_WIDGETS) {
  Deno.test(`resources/read serves the built ${widget.key} HTML`, async () => {
    const body = await rpc("resources/read", { uri: widget.uri }, widget.uri);
    const content = body.result.contents[0];
    assertEquals(content.uri, widget.uri);
    assert(content.mimeType.startsWith("text/html"));
    assertStringIncludes(content.text, '<main id="root"');
    assertStringIncludes(content.text, `PrusaSlicer ${widget.title.toLowerCase()}`);
  });
}

Deno.test("the retired monolithic viewer is gone", async () => {
  const body = await rpc("resources/list", {});
  const uris = (body.result.resources as { uri: string }[]).map((item) => item.uri);
  assert(!uris.includes("ui://mcp-prusaslicer/results-viewer"));
});
