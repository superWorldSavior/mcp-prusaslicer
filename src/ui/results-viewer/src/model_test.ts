import { assertEquals } from "@std/assert";
import { displayStateFromToolResult } from "./model.ts";

const SAMPLE = {
  print_time_s: 1190,
  print_time_normal_mode: "19m 50s",
  print_time_silent_mode: null,
  filament_length_mm: 1234.5,
  filament_volume_mm3: 2969.2,
  filament_mass_g: 3.68,
  gcode_sha256: "a".repeat(64),
  engine_name: "PrusaSlicer",
  engine_version: "2.9.1",
  effective_config_sha256: "b".repeat(64),
  effective_config_summary: {
    config_sha256: "b".repeat(64),
    values: { layer_height: "0.2", nozzle_diameter: "0.4", fill_pattern: null },
  },
  overrides_applied: { infill_percent: 20 },
  not_checked: ["Warping risk is not assessed."],
  stl_artifact: { sha256: "c".repeat(64), bytes: 684, source_path: "/tmp/cube.stl" },
  profile_artifact: { sha256: "d".repeat(64), bytes: 120, source_path: "/tmp/p.ini" },
};

Deno.test("estimate result: headline cards, table, provenance, not-checked", () => {
  const state = displayStateFromToolResult({ structuredContent: SAMPLE });
  if (state.kind !== "result") throw new Error("expected result");
  assertEquals(state.view.metrics.map((m) => [m.id, m.value, m.unit]), [
    ["print-time", 1190, "s"],
    ["length", 1234.5, "mm"],
    ["volume", 2969.2, "mm³"],
    ["mass", 3.68, "g"],
  ]);
  assertEquals(state.view.metrics[0].detail, "19m 50s");
  assertEquals(state.view.provenance[0], {
    label: "Engine",
    value: "PrusaSlicer 2.9.1",
  });
  assertEquals(state.view.provenance.length, 7);
  assertEquals(state.view.notChecked, ["Warping risk is not assessed."]);
  const paths = state.view.rows.map((r) => r.path);
  assertEquals(paths.includes("effective_config_summary.values.layer_height"), true);
  assertEquals(paths.includes("print_time_silent_mode"), true);
  assertEquals(
    state.view.rows.find((r) => r.path.endsWith("fill_pattern"))?.value,
    "null",
  );
  assertEquals(state.view.chips, []);
});

Deno.test("absent mass stays absent: no mass card is invented", () => {
  const { filament_mass_g: _mass, ...withoutMass } = SAMPLE;
  const state = displayStateFromToolResult({ structuredContent: withoutMass });
  if (state.kind !== "result") throw new Error("expected result");
  assertEquals(state.view.metrics.some((m) => m.id === "mass"), false);
});

Deno.test("verdict fields become pass/fail chips", () => {
  const state = displayStateFromToolResult({
    structuredContent: {
      print_time_s: 1,
      checks: { within_limits: false, status: "pass" },
    },
  });
  if (state.kind !== "result") throw new Error("expected result");
  assertEquals(state.view.chips, [
    { path: "checks.within_limits", status: "fail" },
    { path: "checks.status", status: "pass" },
  ]);
});

Deno.test("snippet envelope and JSON text fallback are unwrapped", () => {
  const wrapped = displayStateFromToolResult({ structuredContent: { value: SAMPLE } });
  assertEquals(wrapped.kind, "result");
  const text = displayStateFromToolResult({
    content: [{ type: "text", text: "summary" }, {
      type: "text",
      text: JSON.stringify(SAMPLE),
    }],
  });
  assertEquals(text.kind, "result");
});

Deno.test("empty and error results", () => {
  assertEquals(displayStateFromToolResult(undefined).kind, "empty");
  assertEquals(displayStateFromToolResult({}).kind, "empty");
  assertEquals(displayStateFromToolResult({ structuredContent: {} }).kind, "empty");
  assertEquals(
    displayStateFromToolResult({
      isError: true,
      content: [{ type: "text", text: "prusa-slicer not found" }],
    }),
    { kind: "error", message: "prusa-slicer not found" },
  );
  assertEquals(displayStateFromToolResult({ isError: true }), {
    kind: "error",
    message: "The slicer reported an error.",
  });
});
