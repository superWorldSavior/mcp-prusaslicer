/**
 * Pure projection of a `SliceRun` into the graphical widget `ui://mcp-prusaslicer/layer-toolpath`.
 *
 * No Preact or `@mcpview` imports: type-checked and tested under the repository root Deno config.
 * Computes the uniform aspect-preserving CAD (Y-up) -> SVG (Y-down) viewport transform, technical
 * grid intervals, bounding-box dimension callouts, painter's-order polylines, and feature legend.
 *
 * @module
 */

import {
  GCODE_FEATURE_LABELS,
  type GcodeAnalysis,
  type GcodeBoundingBoxMm,
  type GcodeFeatureCategory,
  type GcodeSampleLayer,
} from "../../../../api/gcode-analysis.ts";
import { artifactFact, type FactView, hashFact } from "./facts.ts";
import { formatDuration, formatNumber, type SliceRun } from "./run.ts";
import type { WidgetSize } from "./size.ts";

/** Painter's order (back to front) so outer walls always render razor-sharp on top. */
export const TOOLPATH_DRAW_ORDER: readonly GcodeFeatureCategory[] = [
  "skirt-brim",
  "support",
  "infill",
  "solid-infill",
  "bridge",
  "perimeter",
  "external-perimeter",
] as const;

/** Legend order (most prominent structural features first). */
export const TOOLPATH_LEGEND_ORDER: readonly GcodeFeatureCategory[] = [
  "external-perimeter",
  "perimeter",
  "infill",
  "solid-infill",
  "support",
  "bridge",
  "skirt-brim",
] as const;

export interface ToolpathGridLine {
  readonly position: number;
  readonly worldMm: number;
}

export interface ToolpathSvgPath {
  readonly id: string;
  readonly category: GcodeFeatureCategory;
  readonly pointsAttr: string;
}

export interface ToolpathLegendItem {
  readonly category: GcodeFeatureCategory;
  readonly label: string;
  readonly visible: boolean;
  readonly activeOnLayer: boolean;
  readonly filamentSharePct: number;
}

export interface ToolpathMetricItem {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly unit?: string;
  readonly detail?: string;
  readonly tone?: "neutral" | "info" | "success" | "warning" | "danger";
}

export interface ToolpathCanvasGeometry {
  readonly viewBoxWidth: number;
  readonly viewBoxHeight: number;
  readonly plotLeft: number;
  readonly plotTop: number;
  readonly plotWidth: number;
  readonly plotHeight: number;
  readonly boxLeft: number;
  readonly boxTop: number;
  readonly boxWidth: number;
  readonly boxHeight: number;
  readonly gridStepMm: number;
  readonly gridX: readonly ToolpathGridLine[];
  readonly gridY: readonly ToolpathGridLine[];
  readonly spanXMm: number;
  readonly spanYMm: number;
  readonly spanZMm: number;
  readonly minXLabel: string;
  readonly maxXLabel: string;
  readonly minYLabel: string;
  readonly maxYLabel: string;
  readonly xDimensionLabel: string;
  readonly yDimensionLabel: string;
}

export interface ToolpathView {
  readonly size: WidgetSize;
  readonly layerCount: number;
  readonly maxZMm: number;
  readonly sampleLayers: readonly GcodeSampleLayer[];
  readonly activeSampleIndex: number;
  readonly activeLayer: GcodeSampleLayer;
  readonly sliderHeading: string;
  readonly sliderValueText: string;
  readonly minZLabel: string;
  readonly maxZLabel: string;
  readonly firstSupportSampleIndex: number | null;
  readonly firstBridgeSampleIndex: number | null;
  readonly supportMarkerPositionsPct: readonly number[];
  readonly bridgeMarkerPositionsPct: readonly number[];
  readonly canvas: ToolpathCanvasGeometry;
  readonly ghostPaths: readonly ToolpathSvgPath[];
  readonly paths: readonly ToolpathSvgPath[];
  readonly legend: readonly ToolpathLegendItem[];
  readonly metrics: readonly ToolpathMetricItem[];
  readonly provenance: readonly FactView[];
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function niceGridStep(spanMm: number): number {
  if (!Number.isFinite(spanMm) || spanMm <= 0) return 5;
  const target = spanMm / 6;
  const steps = [1, 2, 5, 10, 20, 25, 50, 100];
  for (const step of steps) {
    if (step >= target) return step;
  }
  return 100;
}

/**
 * Pick the most informative default cross-section on initial open: prefer a mid-height
 * layer combining part structure with support/bridge features rather than a solid base.
 */
export function defaultSampleLayerIndex(analysis: GcodeAnalysis): number {
  const samples = analysis.sampleLayers;
  if (samples.length <= 1) return 0;

  const mid = (samples.length - 1) / 2;
  let bestIdx = Math.floor(mid);
  let bestScore = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < samples.length; i += 1) {
    const layer = samples[i];
    const cats = new Set(layer.paths.map((p) => p.category));
    const isInterior = i > 0 && i < samples.length - 1;
    let score = cats.size * 3;
    if (isInterior) score += 4;
    if (layer.hasSupport && cats.has("infill")) score += 6;
    else if (layer.hasSupport) score += 3;
    if (layer.hasBridge) score += 5;
    if (cats.has("external-perimeter") && cats.has("perimeter")) score += 2;
    // Gently prefer layers near mid-height when feature richness ties.
    const distFromMid = Math.abs(i - mid) / Math.max(1, samples.length);
    score -= distFromMid * 2;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/** Find the sampled layer index closest to a 1-based layer number. */
export function closestSampleIndexForLayer(
  samples: readonly GcodeSampleLayer[],
  layerNumber: number,
): number {
  if (samples.length === 0) return 0;
  let bestIdx = 0;
  let bestDist = Math.abs(samples[0].index - layerNumber);
  for (let i = 1; i < samples.length; i += 1) {
    const dist = Math.abs(samples[i].index - layerNumber);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/** Compute aspect-ratio-preserving CAD (Y-up) -> SVG (Y-down) projection geometry. */
export function computeToolpathCanvas(
  bounds: GcodeBoundingBoxMm,
  viewBoxWidth = 560,
  viewBoxHeight = 330,
): {
  readonly geometry: ToolpathCanvasGeometry;
  readonly mapX: (xMm: number) => number;
  readonly mapY: (yMm: number) => number;
} {
  const padLeft = 46;
  const padRight = 24;
  const padTop = 28;
  const padBottom = 38;
  const plotWidth = viewBoxWidth - padLeft - padRight;
  const plotHeight = viewBoxHeight - padTop - padBottom;

  const spanX = Math.max(bounds.maxX - bounds.minX, 1);
  const spanY = Math.max(bounds.maxY - bounds.minY, 1);
  const spanZ = Math.max(bounds.maxZ - bounds.minZ, 0);

  // Add subtle breathing margin around the part inside the technical frame.
  const marginRatio = 0.08;
  const worldMinX = bounds.minX - spanX * marginRatio;
  const worldMaxX = bounds.maxX + spanX * marginRatio;
  const worldMinY = bounds.minY - spanY * marginRatio;
  const worldMaxY = bounds.maxY + spanY * marginRatio;
  const worldSpanX = worldMaxX - worldMinX;
  const worldSpanY = worldMaxY - worldMinY;

  const scale = Math.min(plotWidth / worldSpanX, plotHeight / worldSpanY);
  const drawnW = worldSpanX * scale;
  const drawnH = worldSpanY * scale;
  const originX = padLeft + (plotWidth - drawnW) / 2;
  const originY = padTop + (plotHeight - drawnH) / 2;

  const mapX = (xMm: number) => round1(originX + (xMm - worldMinX) * scale);
  // Flip Y so build-plate +Y points upward in SVG coordinates.
  const mapY = (yMm: number) => round1(originY + drawnH - (yMm - worldMinY) * scale);

  const boxLeft = mapX(bounds.minX);
  const boxRight = mapX(bounds.maxX);
  const boxBottom = mapY(bounds.minY);
  const boxTop = mapY(bounds.maxY);

  const gridStepMm = niceGridStep(Math.max(spanX, spanY));
  const gridX: ToolpathGridLine[] = [];
  const startGridX = Math.ceil(worldMinX / gridStepMm) * gridStepMm;
  for (let gx = startGridX; gx <= worldMaxX + 1e-6; gx += gridStepMm) {
    const px = mapX(gx);
    if (px >= padLeft && px <= viewBoxWidth - padRight) {
      gridX.push({ position: px, worldMm: Math.round(gx * 10) / 10 });
    }
  }
  const gridY: ToolpathGridLine[] = [];
  const startGridY = Math.ceil(worldMinY / gridStepMm) * gridStepMm;
  for (let gy = startGridY; gy <= worldMaxY + 1e-6; gy += gridStepMm) {
    const py = mapY(gy);
    if (py >= padTop && py <= viewBoxHeight - padBottom) {
      gridY.push({ position: py, worldMm: Math.round(gy * 10) / 10 });
    }
  }

  return {
    geometry: {
      viewBoxWidth,
      viewBoxHeight,
      plotLeft: padLeft,
      plotTop: padTop,
      plotWidth,
      plotHeight,
      boxLeft,
      boxTop,
      boxWidth: round1(Math.max(1, boxRight - boxLeft)),
      boxHeight: round1(Math.max(1, boxBottom - boxTop)),
      gridStepMm,
      gridX,
      gridY,
      spanXMm: round1(spanX),
      spanYMm: round1(spanY),
      spanZMm: round1(spanZ),
      minXLabel: `${round1(bounds.minX)}`,
      maxXLabel: `${round1(bounds.maxX)}`,
      minYLabel: `${round1(bounds.minY)}`,
      maxYLabel: `${round1(bounds.maxY)}`,
      xDimensionLabel: `X ${formatNumber(round1(spanX))} mm`,
      yDimensionLabel: `Y ${formatNumber(round1(spanY))} mm`,
    },
    mapX,
    mapY,
  };
}

/** Project a `SliceRun` for one size and active slider/filter state of `layer-toolpath`. */
export function projectToolpath(
  run: SliceRun,
  size: WidgetSize,
  selectedSampleIndex: number | undefined,
  hiddenCategories: ReadonlySet<GcodeFeatureCategory> = new Set(),
): ToolpathView | undefined {
  const analysis = run.gcodeAnalysis;
  if (!analysis || analysis.sampleLayers.length === 0) return undefined;

  const samples = analysis.sampleLayers;
  const rawIdx = selectedSampleIndex ?? defaultSampleLayerIndex(analysis);
  const activeSampleIndex = Math.max(0, Math.min(samples.length - 1, rawIdx));
  const activeLayer = samples[activeSampleIndex];

  const viewBoxHeight = size === "sm" ? 260 : 320;
  const { geometry: canvas, mapX, mapY } = computeToolpathCanvas(
    analysis.boundingBoxMm,
    560,
    viewBoxHeight,
  );

  const toPointsAttr = (pts: readonly (readonly [number, number])[]): string =>
    pts.map(([x, y]) => `${mapX(x)},${mapY(y)}`).join(" ");

  // Subtle base footprint reference from layer 0 outer perimeter when viewing higher layers.
  const ghostPaths: ToolpathSvgPath[] = [];
  if (activeSampleIndex > 0) {
    const baseLayer = samples[0];
    let gId = 0;
    for (const path of baseLayer.paths) {
      if (path.category !== "external-perimeter") continue;
      ghostPaths.push({
        id: `ghost-${gId++}`,
        category: path.category,
        pointsAttr: toPointsAttr(path.points),
      });
    }
  }

  // Group visible paths in strict back-to-front painter's order.
  const pathsByCategory = new Map<GcodeFeatureCategory, ToolpathSvgPath[]>();
  const activeLayerCategories = new Set<GcodeFeatureCategory>();
  let pathSeq = 0;
  for (const path of activeLayer.paths) {
    if (path.category === "travel") continue;
    activeLayerCategories.add(path.category);
    if (hiddenCategories.has(path.category)) continue;
    const bucket = pathsByCategory.get(path.category) ?? [];
    bucket.push({
      id: `p-${activeLayer.index}-${pathSeq++}`,
      category: path.category,
      pointsAttr: toPointsAttr(path.points),
    });
    pathsByCategory.set(path.category, bucket);
  }
  const paths: ToolpathSvgPath[] = [];
  for (const cat of TOOLPATH_DRAW_ORDER) {
    const group = pathsByCategory.get(cat);
    if (group) paths.push(...group);
  }

  // Collect all extrusion categories present anywhere in the slice for stable toggle chips.
  const shareByCategory = new Map<GcodeFeatureCategory, number>(
    analysis.featureBreakdown.map((item) => [item.category, item.filamentSharePct]),
  );
  const presentInSlice = new Set<GcodeFeatureCategory>();
  for (const item of analysis.featureBreakdown) {
    if (item.category !== "travel" && item.filamentMm > 0) {
      presentInSlice.add(item.category);
    }
  }
  for (const layer of samples) {
    for (const path of layer.paths) {
      if (path.category !== "travel") presentInSlice.add(path.category);
    }
  }

  const legend: ToolpathLegendItem[] = TOOLPATH_LEGEND_ORDER
    .filter((cat) => presentInSlice.has(cat))
    .map((cat) => ({
      category: cat,
      label: GCODE_FEATURE_LABELS[cat],
      visible: !hiddenCategories.has(cat),
      activeOnLayer: activeLayerCategories.has(cat),
      filamentSharePct: shareByCategory.get(cat) ?? 0,
    }));

  // Locate key support/bridge sample markers along the slider range.
  const denom = Math.max(1, samples.length - 1);
  let firstSupportSampleIndex: number | null = null;
  let firstBridgeSampleIndex: number | null = null;
  const supportMarkerPositionsPct: number[] = [];
  const bridgeMarkerPositionsPct: number[] = [];
  for (let i = 0; i < samples.length; i += 1) {
    const pct = round1((i / denom) * 100);
    if (samples[i].hasSupport) {
      if (firstSupportSampleIndex === null) firstSupportSampleIndex = i;
      supportMarkerPositionsPct.push(pct);
    }
    if (samples[i].hasBridge) {
      if (firstBridgeSampleIndex === null) firstBridgeSampleIndex = i;
      bridgeMarkerPositionsPct.push(pct);
    }
  }

  const zText = `${activeLayer.zMm.toFixed(2)} mm`;
  const sliderHeading =
    `Layer ${activeLayer.index} / ${analysis.layerCount} · Z = ${zText}`;
  const sliderValueText =
    `Layer ${activeLayer.index} of ${analysis.layerCount}, height ${zText}`;

  const allMetrics: ToolpathMetricItem[] = [
    {
      id: "layer-z",
      label: "Active Z",
      value: activeLayer.zMm.toFixed(2),
      unit: "mm",
      detail:
        `Layer ${activeLayer.index}/${analysis.layerCount} · ΔZ ${activeLayer.heightMm} mm`,
      tone: "info",
    },
    {
      id: "layer-extrusion",
      label: "Layer extrusion",
      value: formatNumber(activeLayer.filamentMm),
      unit: "mm",
      detail: activeLayer.hasSupport
        ? "Includes support"
        : activeLayer.hasBridge
        ? "Bridge span"
        : "Part geometry",
      tone: activeLayer.hasSupport ? "warning" : "neutral",
    },
    {
      id: "layer-time",
      label: "Layer time",
      value: activeLayer.estimatedTimeS < 60
        ? activeLayer.estimatedTimeS.toFixed(1)
        : formatDuration(activeLayer.estimatedTimeS),
      ...(activeLayer.estimatedTimeS < 60 ? { unit: "s" } : {}),
      detail: "Kinematic estimate",
    },
    {
      id: "envelope",
      label: "Build envelope",
      value: `${canvas.spanXMm} × ${canvas.spanYMm}`,
      unit: "mm",
      detail: `Height Z ${analysis.maxZMm.toFixed(1)} mm`,
    },
  ];

  const metrics = size === "sm"
    ? allMetrics.slice(0, 2)
    : size === "md"
    ? allMetrics.slice(0, 3)
    : allMetrics;

  return {
    size,
    layerCount: analysis.layerCount,
    maxZMm: analysis.maxZMm,
    sampleLayers: samples,
    activeSampleIndex,
    activeLayer,
    sliderHeading,
    sliderValueText,
    minZLabel: `Z ${samples[0].zMm.toFixed(2)} mm`,
    maxZLabel: `Z ${samples[samples.length - 1].zMm.toFixed(2)} mm`,
    firstSupportSampleIndex,
    firstBridgeSampleIndex,
    supportMarkerPositionsPct,
    bridgeMarkerPositionsPct,
    canvas,
    ghostPaths,
    paths,
    legend,
    metrics,
    provenance: size === "lg"
      ? [
        ...(run.engine === undefined
          ? []
          : [{ id: "engine", label: "Engine", value: run.engine }]),
        ...hashFact("gcode", "G-code", run.gcodeSha256),
        ...artifactFact("stl", "STL", run.stl),
      ]
      : [],
  };
}
