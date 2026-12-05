import { assert, assertEquals } from "@std/assert";
import { SLICER_WIDGETS } from "../../../../widgets.ts";
import {
  applyComposeFocusEvent,
  buildComposeEventMessage,
  EMPTY_COMPOSE_FOCUS,
  focusedLayerIndex,
  matchesArtifactFocus,
  matchesFeatureFocus,
  matchesItemFocus,
  matchesPartFocus,
  parseComposeFocusMessage,
  partNameForRun,
  sha256ForFact,
} from "./compose.ts";
import { projectBreakdown } from "./breakdown.ts";
import { projectEstimate } from "./estimate.ts";
import {
  analyzedBracketResult,
  errorResult,
  estimateResult,
  longOverriddenResult,
} from "./fixtures.ts";
import { projectProfile } from "./profile.ts";
import {
  displayStateFromToolResult,
  formatDuration,
  formatNumber,
  type SliceRun,
} from "./run.ts";
import { type WidgetSize, widgetSize } from "./size.ts";
import {
  closestSampleIndexForLayer,
  computeToolpathCanvas,
  defaultSampleLayerIndex,
  projectToolpath,
} from "./toolpath.ts";

const SIZES: readonly WidgetSize[] = ["sm", "md", "lg"];

function runOf(structuredContent: unknown): SliceRun {
  const state = displayStateFromToolResult({ structuredContent });
  assert(state.kind === "result", `expected a result, got ${state.kind}`);
  return state.result;
}

Deno.test("widget catalog: unique keys and URIs, three ascending widths each", () => {
  assertEquals(
    new Set(SLICER_WIDGETS.map((w) => w.key)).size,
    SLICER_WIDGETS.length,
  );
  assertEquals(
    new Set(SLICER_WIDGETS.map((w) => w.uri)).size,
    SLICER_WIDGETS.length,
  );
  for (const widget of SLICER_WIDGETS) {
    assertEquals(widget.uri, `ui://mcp-prusaslicer/${widget.key}`);
    const [a, b, c] = widget.supportedWidths;
    assert(a < b && b < c, widget.key);
  }
  assertEquals(SLICER_WIDGETS.map((w) => w.kind), [
    "stat",
    "table",
    "chart",
    "chart",
  ]);
});

Deno.test("widgetSize ranks the granted width among the declared ones", () => {
  const widths = [320, 440, 640] as const;
  assertEquals(
    SIZES.map((_, i) => widgetSize(widths[i] as number, widths)),
    SIZES,
  );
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
  assertEquals(
    displayStateFromToolResult({ structuredContent: {} }).kind,
    "empty",
  );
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
  assertEquals(lg.provenance.map((f) => f.id), [
    "engine",
    "gcode",
    "stl",
    "profile",
  ]);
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

Deno.test("compose: outgoing ui/compose/event envelope matches JSON-RPC 2.0", () => {
  const msg = buildComposeEventMessage("slicer-ev-1", "part.selected", {
    part: "cube_20mm.stl",
    id: "cube_20mm.stl",
  });
  assertEquals(msg, {
    jsonrpc: "2.0",
    id: "slicer-ev-1",
    method: "ui/compose/event",
    params: {
      event: "part.selected",
      data: { part: "cube_20mm.stl", id: "cube_20mm.stl" },
    },
  });
});

Deno.test("compose: incoming focus parsing supports action and event fields", () => {
  assertEquals(
    parseComposeFocusMessage({
      jsonrpc: "2.0",
      method: "ui/compose/event",
      params: { action: "part.focus", data: { part: "cube_20mm.stl" } },
    }),
    { kind: "part", target: "cube_20mm.stl" },
  );
  assertEquals(
    parseComposeFocusMessage({
      jsonrpc: "2.0",
      method: "ui/compose/event",
      params: {
        event: "requirement.focus",
        data: { requirement: "layer_height:cube_20mm.stl" },
      },
    }),
    { kind: "requirement", target: "layer_height:cube_20mm.stl" },
  );
  assertEquals(
    parseComposeFocusMessage({
      jsonrpc: "2.0",
      method: "ui/compose/event",
      params: { action: "artifact.focus", data: { artifact: "abc123def456" } },
    }),
    { kind: "artifact", target: "abc123def456" },
  );
  assertEquals(
    parseComposeFocusMessage({
      jsonrpc: "2.0",
      method: "ui/notifications/tool-result",
      params: {},
    }),
    null,
  );
});

Deno.test("compose: focus state matching covers part, item, and artifact targets", () => {
  const run = runOf(estimateResult());
  const part = partNameForRun(run);
  assertEquals(part, "cube_20mm.stl");

  let state = EMPTY_COMPOSE_FOCUS;
  state = applyComposeFocusEvent(state, { kind: "part", target: "cube_20mm" });
  assert(matchesPartFocus(state, part));
  assertEquals(state.active, { kind: "part", target: "cube_20mm" });

  state = applyComposeFocusEvent(state, {
    kind: "requirement",
    target: "layer_height:cube_20mm.stl",
  });
  assert(matchesItemFocus(state, "layer_height", part));
  assert(!matchesItemFocus(state, "fill_density", part));

  const gcodeSha = sha256ForFact(run, "gcode");
  assert(typeof gcodeSha === "string" && gcodeSha.length > 10);
  state = applyComposeFocusEvent(state, {
    kind: "artifact",
    target: gcodeSha.slice(0, 10),
  });
  assert(matchesArtifactFocus(state, "gcode", gcodeSha));
  assert(!matchesArtifactFocus(state, "stl", sha256ForFact(run, "stl")));

  state = applyComposeFocusEvent(state, { kind: "artifact", target: null });
  assertEquals(state.focusedArtifact, null);
  assertEquals(state.active, null);
});

Deno.test("compose: feature and layer focus helpers match cross-widget events", () => {
  let state = applyComposeFocusEvent(EMPTY_COMPOSE_FOCUS, {
    kind: "requirement",
    target: "feature:support:aerospace_l_bracket.stl",
  });
  assert(matchesFeatureFocus(state, "support", "aerospace_l_bracket.stl", "Support"));
  assert(!matchesFeatureFocus(state, "infill", "aerospace_l_bracket.stl", "Infill"));
  assertEquals(focusedLayerIndex(state), null);

  state = applyComposeFocusEvent(state, {
    kind: "requirement",
    target: "layer:41:aerospace_l_bracket.stl",
  });
  assertEquals(focusedLayerIndex(state), 41);
});

Deno.test("toolpath projection: Y-up transform, painter order, default layer, and toggles", () => {
  // Backwards compatibility: estimate without gcodeAnalysis returns undefined.
  assertEquals(projectToolpath(runOf(estimateResult()), "lg", undefined), undefined);

  const run = runOf(analyzedBracketResult());
  assert(run.gcodeAnalysis !== undefined);

  const { mapY } = computeToolpathCanvas(run.gcodeAnalysis.boundingBoxMm);
  assert(mapY(124) < mapY(80), "build-plate +Y must map upward (smaller SVG Y)");

  // Default layer prefers rich interior support+infill layer (sample index 1, layer 25).
  const defaultIdx = defaultSampleLayerIndex(run.gcodeAnalysis);
  assertEquals(defaultIdx, 1);

  const lg = projectToolpath(run, "lg", undefined);
  assert(lg !== undefined);
  assertEquals(lg.activeLayer.index, 25);
  assertEquals(lg.metrics.length, 4);
  assertEquals(lg.firstSupportSampleIndex, 1);
  assertEquals(lg.firstBridgeSampleIndex, 2);
  // Painter's order places external-perimeter last (on top).
  assertEquals(
    lg.paths[lg.paths.length - 1]?.category,
    "external-perimeter",
  );
  // Ghost footprint from layer 0 is present on elevated layers.
  assert(lg.ghostPaths.length > 0);

  // Hiding support removes support paths cleanly while keeping legend entry toggled off.
  const filtered = projectToolpath(run, "md", 1, new Set(["support"]));
  assert(filtered !== undefined);
  assertEquals(filtered.metrics.length, 3);
  assert(!filtered.paths.some((p) => p.category === "support"));
  assertEquals(
    filtered.legend.find((item) => item.category === "support")?.visible,
    false,
  );
  assertEquals(closestSampleIndexForLayer(run.gcodeAnalysis.sampleLayers, 42), 2);
});

Deno.test("breakdown projection: stacked bars, SeriesChart modes, companion sparkline, and table", () => {
  assertEquals(projectBreakdown(runOf(estimateResult()), "lg"), undefined);

  const run = runOf(analyzedBracketResult());
  const lg = projectBreakdown(run, "lg", "extrusion", 8.15);
  assert(lg !== undefined);
  assertEquals(lg.metrics.length, 4);
  assertEquals(lg.hasSupport, true);
  assertEquals(lg.metrics[0]?.tone, "warning");
  assert(lg.timeSegments.length >= 6);
  assert(lg.filamentSegments.every((seg) => seg.category !== "travel"));
  assert(lg.chart !== undefined);
  assertEquals(lg.chart.mode, "extrusion");
  assertEquals(lg.chart.series.map((s) => s.id), [
    "support-filament",
    "total-filament",
  ]);
  assertEquals(lg.chart.cursor?.layerIndex, 41);
  assert(lg.companionSparkline !== undefined);
  assertEquals(lg.companionSparkline.tone, "brand");
  assertEquals(lg.showFilamentColumns, true);
  assertEquals(lg.showMoveColumn, true);

  const timeMode = projectBreakdown(run, "sm", "time");
  assert(timeMode !== undefined);
  assertEquals(timeMode.metrics.length, 2);
  assertEquals(timeMode.chart?.mode, "time");
  assertEquals(timeMode.companionSparkline, undefined);
  assertEquals(timeMode.showFilamentColumns, false);
  assertEquals(timeMode.showMoveColumn, false);
});
