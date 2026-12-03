import { assert, assertEquals } from "@std/assert";
import { createSlicerServer } from "../server.ts";
import { snippetNameFor, snippetValue } from "../src/snippets.ts";

const PROTOCOL = "2026-07-28";

async function call(name: string, args: Record<string, unknown>) {
  const { app } = createSlicerServer({ logger: () => {} });
  const handler = await app.getFetchHandler();
  const response = await handler(
    new Request("http://127.0.0.1/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": PROTOCOL,
        "Mcp-Method": "tools/call",
        "Mcp-Name": name,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name,
          arguments: args,
          _meta: {
            "io.modelcontextprotocol/protocolVersion": PROTOCOL,
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      }),
    }),
  );
  const body = await response.json();
  return body.result as Record<string, unknown> & {
    structuredContent?: Record<string, unknown>;
  };
}

Deno.test("snippetNameFor strips the prusaslicer_ prefix", () => {
  assertEquals(snippetNameFor("prusaslicer_estimate_fff"), "estimate_fff");
  assertEquals(snippetNameFor("other_tool"), "other_tool");
});

Deno.test("server registers the Level-2 snippet protocol next to the tools", () => {
  const { app } = createSlicerServer({ logger: () => {} });
  const names = app.getToolNames();
  assert(names.includes("prusaslicer_estimate_fff"));
  assert(names.includes("list_snippets"));
  assert(names.includes("run_snippet"));
});

Deno.test("list_snippets exposes estimate_fff with the tool input schema", async () => {
  const result = await call("list_snippets", {});
  const snippets = result.structuredContent?.snippets as Array<
    { name: string; inputSchema: { required?: string[] } }
  >;
  const estimate = snippets.find((s) => s.name === "estimate_fff");
  assert(estimate, "estimate_fff must be listed");
  assertEquals(estimate.inputSchema.required, ["stl_path", "profile_ini_path"]);
});

Deno.test("run_snippet rejects a missing STL before invoking PrusaSlicer", async () => {
  const result = await call("run_snippet", {
    name: "estimate_fff",
    input: {
      stl_path: "/nonexistent/part.stl",
      profile_ini_path: "/nonexistent/p.ini",
    },
  });
  assertEquals(result.isError, true);
});

Deno.test("snippetValue unwraps the tool envelope to the measurement", () => {
  const measurement = { print_time_s: 120, filament_mass_g: 3.2 };
  assertEquals(
    snippetValue({ content: "x", structuredContent: measurement }),
    measurement,
  );
  assertEquals(snippetValue(measurement), measurement);
  assertEquals(snippetValue(null), null);
});
