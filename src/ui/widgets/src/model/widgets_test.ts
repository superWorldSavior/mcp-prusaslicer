import { assert, assertEquals } from "@std/assert";
import { SLICER_WIDGETS } from "../../../../widgets.ts";
import { projectEstimate } from "./estimate.ts";
import { errorResult, estimateResult, longOverriddenResult } from "./fixtures.ts";
import { projectProfile } from "./profile.ts";
import {
  displayStateFromToolResult,
  formatDuration,
  formatNumber,
  type SliceRun,
} from "./run.ts";
import { type WidgetSize, widgetSize } from "./size.ts";

const SIZES: readonly WidgetSize[] = ["sm", "md", "lg"];

function runOf(structuredContent: unknown): SliceRun {
  const state = displayStateFromToolResult({ structuredContent });
  assert(state.kind === "result", `expected a result, got ${state.kind}`);
  return state.result;
}

Deno.test("widget catalog: unique keys and URIs, three ascending widths each", () => {
  assertEquals(new Set(SLICER_WIDGETS.map((w) => w.key)).size, SLICER_WIDGETS.length);
  assertEquals(new Set(SLICER_WIDGETS.map((w) => w.uri)).size, SLICER_WIDGETS.length);
  for (const widget of SLICER_WIDGETS) {
    assertEquals(widget.uri, `ui://mcp-prusaslicer/${widget.key}`);
    const [a, b, c] = widget.supportedWidths;
    assert(a < b && b < c, widget.key);
  }
  assertEquals(SLICER_WIDGETS.map((w) => w.kind), ["stat", "table"]);
});

Deno.test("widgetSize ranks the granted width among the declared ones", () => {
  const widths = [320, 440, 640] as const;
  assertEquals(SIZES.map((_, i) => widgetSize(widths[i] as number, widths)), SIZES);
  assertEquals(widgetSize(300, widths), "sm");
  assertEquals(widgetSize(370, widths), "sm");
  assertEquals(widgetSize(400, widths), "md");
  assertEquals(widgetSize(1200, widths), "lg");
  assertEquals(widgetSize(null, widths), "lg");
});

Deno.test("formatting is deterministic", () => {
  assertEquals(formatNumber(1234.56789), "1,234.5679");
  assertEquals(formatDuration(45), "45s");
  assertEquals(formatDuration(1190), "19m 50s");
  assertEquals(formatDuration(3750), "1h 2m 30s");
  assertEquals(formatDuration(3600), "1h 0m 0s");
});

Deno.test("run parsing: structuredContent, snippet envelope, JSON text, error, empty", () => {
  const run = runOf(estimateResult());
  assertEquals(run.printTimeS, 1190);
  assertEquals(run.engine, "PrusaSlicer 2.9.1");
  assertEquals(run.config.layer_height, "0.2");
  assertEquals(runOf({ value: estimateResult() }).printTimeS, 1190);
  const fromText = displayStateFromToolResult({
    content: [{ type: "text", text: "summary" }, {
      type: "text",
      text: JSON.stringify(estimateResult()),
    }],
  });
  assertEquals(fromText.kind, "result");
  const error = displayStateFromToolResult(errorResult());
  assertEquals(error, {
    kind: "error",
    message: "UPSTREAM_ERROR: prusa-slicer binary not found",
  });
  assertEquals(displayStateFromToolResult(null).kind, "empty");
  assertEquals(displayStateFromToolResult({ structuredContent: {} }).kind, "empty");
  assertEquals(
    displayStateFromToolResult({ structuredContent: { foo: 1 } }).kind,
    "error",
  );
});

Deno.test("absent mass stays absent, null config keys stay null", () => {
  const run = runOf(longOverriddenResult());
  assertEquals(run.filamentMassG, undefined);
  assertEquals(run.printTimeSilent, undefined);
  assertEquals(run.config.filament_density, null);
});

Deno.test("estimate: one stat per size, 2 then 3 then 4 numbers", () => {
  const run = runOf(estimateResult());
  const sm = projectEstimate(run, "sm");
  assertEquals(sm.hero.value, "19m 50s");
  assertEquals(sm.hero.detail, undefined);
  assertEquals(sm.readings.map((r) => [r.id, r.value, r.unit]), [[
    "mass",
    "3.68",
    "g",
  ]]);
  assertEquals(sm.provenance, []);
  const md = projectEstimate(run, "md");
  assertEquals(md.hero.detail, "1,190 s");
  assertEquals(md.readings.map((r) => r.id), ["length", "mass"]);
  assertEquals(md.readings[0]?.value, "1,234.5678");
  assertEquals(md.subtitle, "cube_20mm.stl · layer 0.2 mm");
  assertEquals(md.provenance, []);
  const lg = projectEstimate(run, "lg");
  assertEquals(lg.hero.detail, "1,190 s");
  assertEquals(lg.readings.map((r) => r.id), ["length", "volume", "mass"]);
  assertEquals(lg.provenance.map((f) => f.id), ["engine", "gcode", "stl", "profile"]);
  // stat purity: headline plus at most three numbers, nothing else stacked under it
  assertEquals(Object.keys(lg).sort(), [
    "hero",
    "provenance",
    "readings",
    "size",
    "subtitle",
    "title",
  ]);
  assert(lg.readings.length <= 3);
});

Deno.test("estimate without density: mass is never invented", () => {
  const run = runOf(longOverriddenResult());
  const sm = projectEstimate(run, "sm");
  assertEquals(sm.readings.map((r) => r.id), ["length"]);
  assertEquals(projectEstimate(run, "md").readings.map((r) => r.id), [
    "length",
    "volume",
  ]);
  const lg = projectEstimate(run, "lg");
  const mass = lg.readings.find((r) => r.id === "mass");
  assertEquals(mass?.value, "n/a");
  assertEquals(mass?.detail, "no filament density in the profile");
  assertEquals(lg.hero.value, "3h 52m 30s");
  assertEquals(lg.hero.detail, "13,950 s");
});

Deno.test("estimate with only seconds: duration is formatted, not guessed", () => {
  const run = runOf({ print_time_s: 3750, filament_length_mm: 10 });
  assertEquals(projectEstimate(run, "sm").hero.value, "1h 2m 30s");
  assertEquals(projectEstimate(run, "sm").subtitle, "FFF slice");
});

Deno.test("profile: 4, 8 then 14 rows, unit and key columns grow with the size", () => {
  const run = runOf(estimateResult());
  const sm = projectProfile(run, "sm");
  assertEquals(sm.rows.map((r) => r.id), [
    "layer_height",
    "fill_density",
    "nozzle_diameter",
    "perimeters",
  ]);
  assertEquals([sm.showUnit, sm.showKey], [false, false]);
  const md = projectProfile(run, "md");
  assertEquals(md.rows.length, 8);
  assertEquals([md.showUnit, md.showKey], [true, false]);
  const lg = projectProfile(run, "lg");
  assertEquals(lg.rows.length, 14);
  assertEquals(lg.showKey, true);
  assertEquals(lg.provenance.map((f) => f.id), ["config", "profile", "engine"]);
  assertEquals(sm.provenance, []);
});

Deno.test("profile: overrides are marked from md, null keys read not emitted", () => {
  const run = runOf(longOverriddenResult());
  const sm = projectProfile(run, "sm");
  assertEquals(sm.rows.some((r) => r.overridden), false);
  const md = projectProfile(run, "md");
  assertEquals(
    md.rows.filter((r) => r.overridden).map((r) => [r.id, r.value]),
    [["layer_height", "0.15"], ["fill_density", "20%"]],
  );
  const density = md.rows.find((r) => r.id === "filament_density");
  assertEquals([density?.value, density?.unit], ["not emitted", ""]);
});

Deno.test("profile: a result without an emitted config has no rows", () => {
  const run = runOf({ print_time_s: 10 });
  assertEquals(projectProfile(run, "lg").rows, []);
});
