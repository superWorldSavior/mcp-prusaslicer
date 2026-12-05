/**
 * Pure projection of a `SliceRun` into the graphical widget `ui://mcp-prusaslicer/print-breakdown`.
 *
 * No Preact or `@mcpview` imports: type-checked and tested under the repository root Deno config.
 * Projects feature overhead stacked bars (time & filament shares), Z-height layer profile data
 * tailored for `@mcpview/components` `SeriesChart` + `Sparkline`, summary metrics, and breakdown
 * table rows.
 *
 * @module
 */

import type {
  GcodeFeatureBreakdownItem,
  GcodeFeatureCategory,
  GcodeLayerProfilePoint,
} from "../../../../api/gcode-analysis.ts";
import { artifactFact, type FactView, hashFact } from "./facts.ts";
import { formatDuration, formatNumber, type SliceRun } from "./run.ts";
import type { WidgetSize } from "./size.ts";

export type BreakdownChartMode = "extrusion" | "time";

export interface BreakdownSegment {
  readonly category: GcodeFeatureCategory;
  readonly label: string;
  readonly sharePct: number;
  readonly shareLabel: string;
  readonly valueLabel: string;
  readonly showInlineLabel: boolean;
}

export interface BreakdownMetricItem {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly unit?: string;
  readonly detail?: string;
  readonly tone?: "neutral" | "info" | "success" | "warning" | "danger";
}

export interface BreakdownSeriesSpec {
  readonly id: string;
  readonly label: string;
  readonly mark: "line" | "bar";
  readonly tone:
    | "neutral"
    | "info"
    | "success"
    | "warning"
    | "danger"
    | "accent"
    | "brand";
  readonly points: readonly { readonly x: number; readonly y: number }[];
}

export interface BreakdownChartCursor {
  readonly x: number;
  readonly label: string;
  readonly layerIndex: number;
  readonly readouts: readonly {
    readonly seriesId: string;
    readonly valueLabel: string;
  }[];
}

export interface BreakdownChartSpec {
  readonly mode: BreakdownChartMode;
  readonly label: string;
  readonly series: readonly BreakdownSeriesSpec[];
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
  readonly yTicks: readonly { readonly value: number; readonly label: string }[];
  readonly axisLabels: readonly string[];
  readonly summary: readonly {
    readonly id: string;
    readonly label: string;
    readonly valueLabel: string;
  }[];
  readonly cursor?: BreakdownChartCursor;
  readonly barWidthPx: number;
}

export interface BreakdownSparklineSpec {
  readonly label: string;
  readonly values: readonly number[];
  readonly summaryLabel: string;
  readonly tone: "accent" | "brand";
}

export interface BreakdownTableRow {
  readonly id: GcodeFeatureCategory;
  readonly category: GcodeFeatureCategory;
  readonly label: string;
  readonly timeS: number;
  readonly timeLabel: string;
  readonly timeSharePct: number;
  readonly timeShareLabel: string;
  readonly filamentMm: number;
  readonly filamentLabel: string;
  readonly filamentSharePct: number;
  readonly filamentShareLabel: string;
  readonly moveCount: number;
  readonly moveCountLabel: string;
  readonly isSupport: boolean;
}

export interface BreakdownView {
  readonly size: WidgetSize;
  readonly layerCount: number;
  readonly maxZMm: number;
  readonly hasSupport: boolean;
  readonly metrics: readonly BreakdownMetricItem[];
  readonly timeSegments: readonly BreakdownSegment[];
  readonly filamentSegments: readonly BreakdownSegment[];
  readonly chart: BreakdownChartSpec | undefined;
  readonly companionSparkline: BreakdownSparklineSpec | undefined;
  readonly rows: readonly BreakdownTableRow[];
  readonly showFilamentColumns: boolean;
  readonly showMoveColumn: boolean;
  readonly provenance: readonly FactView[];
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function niceUpperBound(maxValue: number): number {
  if (!Number.isFinite(maxValue) || maxValue <= 0) return 1;
  const raw = maxValue * 1.12;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const nice = norm <= 1.2
    ? 1.2
    : norm <= 1.5
    ? 1.5
    : norm <= 2
    ? 2
    : norm <= 2.5
    ? 2.5
    : norm <= 3
    ? 3
    : norm <= 4
    ? 4
    : norm <= 5
    ? 5
    : norm <= 6
    ? 6
    : norm <= 8
    ? 8
    : 10;
  return Math.round(nice * mag * 100) / 100;
}

function formatCompactTime(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  return formatDuration(seconds);
}

function nearestProfilePoint(
  profile: readonly GcodeLayerProfilePoint[],
  targetZMm: number,
): GcodeLayerProfilePoint {
  let best = profile[0];
  let bestDist = Math.abs(best.zMm - targetZMm);
  for (let i = 1; i < profile.length; i += 1) {
    const dist = Math.abs(profile[i].zMm - targetZMm);
    if (dist < bestDist) {
      bestDist = dist;
      best = profile[i];
    }
  }
  return best;
}

function buildChartSpec(
  profile: readonly GcodeLayerProfilePoint[],
  mode: BreakdownChartMode,
  size: WidgetSize,
  cursorZMm: number | undefined,
  focusedLayerNumber: number | null,
): BreakdownChartSpec | undefined {
  if (profile.length < 2) return undefined;

  const xMin = profile[0].zMm;
  const xMax = profile[profile.length - 1].zMm;
  if (xMax <= xMin) return undefined;

  let peakTimeLayer = profile[0];
  let peakFilamentLayer = profile[0];
  let supportMinZ: number | null = null;
  let supportMaxZ: number | null = null;
  const supportLayers: GcodeLayerProfilePoint[] = [];

  for (const point of profile) {
    if (point.estimatedTimeS > peakTimeLayer.estimatedTimeS) {
      peakTimeLayer = point;
    }
    if (point.filamentMm > peakFilamentLayer.filamentMm) {
      peakFilamentLayer = point;
    }
    if (point.supportFilamentMm > 0) {
      supportLayers.push(point);
      if (supportMinZ === null) supportMinZ = point.zMm;
      supportMaxZ = point.zMm;
    }
  }

  const series: BreakdownSeriesSpec[] = [];
  let yMax: number;
  let unit: string;

  if (mode === "extrusion") {
    unit = "mm";
    yMax = niceUpperBound(peakFilamentLayer.filamentMm);
    // Paint support overlay bars underneath the total-extrusion line so the curve stays crisp.
    if (supportLayers.length >= 2) {
      series.push({
        id: "support-filament",
        label: "Support material (mm)",
        mark: "bar",
        tone: "warning",
        points: supportLayers.map((p) => ({ x: p.zMm, y: p.supportFilamentMm })),
      });
    } else if (supportLayers.length === 1) {
      const only = supportLayers[0];
      const anchorX = only.zMm === xMin ? xMax : xMin;
      const pts = anchorX < only.zMm
        ? [{ x: anchorX, y: 0 }, { x: only.zMm, y: only.supportFilamentMm }]
        : [{ x: only.zMm, y: only.supportFilamentMm }, { x: anchorX, y: 0 }];
      series.push({
        id: "support-filament",
        label: "Support material (mm)",
        mark: "bar",
        tone: "warning",
        points: pts,
      });
    }
    series.push({
      id: "total-filament",
      label: "Total extrusion (mm)",
      mark: "line",
      tone: "accent",
      points: profile.map((p) => ({ x: p.zMm, y: p.filamentMm })),
    });
  } else {
    unit = "s";
    yMax = niceUpperBound(peakTimeLayer.estimatedTimeS);
    if (supportLayers.length >= 2) {
      series.push({
        id: "support-time",
        label: "Est. support time (s)",
        mark: "bar",
        tone: "warning",
        points: supportLayers.map((p) => ({
          x: p.zMm,
          y: p.filamentMm > 0
            ? round1((p.estimatedTimeS * p.supportFilamentMm) / p.filamentMm)
            : 0,
        })),
      });
    }
    series.push({
      id: "layer-time",
      label: "Layer time (s)",
      mark: "line",
      tone: "brand",
      points: profile.map((p) => ({ x: p.zMm, y: p.estimatedTimeS })),
    });
  }

  const midTick = Math.round((yMax / 2) * 10) / 10;
  const yTicks = [
    { value: yMax, label: `${formatNumber(yMax)} ${unit}` },
    { value: midTick, label: `${formatNumber(midTick)} ${unit}` },
    { value: 0, label: `0 ${unit}` },
  ];

  const tickCount = size === "sm" ? 3 : 4;
  const axisLabels: string[] = [];
  for (let i = 0; i < tickCount; i += 1) {
    const zVal = xMin + ((xMax - xMin) * i) / (tickCount - 1);
    axisLabels.push(`Z ${zVal.toFixed(1)} mm`);
  }

  const summary = [
    {
      id: "peak-time",
      label: "Peak layer time",
      valueLabel: `${peakTimeLayer.estimatedTimeS.toFixed(1)} s @ Z ${
        peakTimeLayer.zMm.toFixed(1)
      } mm`,
    },
    {
      id: "peak-extrusion",
      label: "Peak extrusion",
      valueLabel: `${formatNumber(peakFilamentLayer.filamentMm)} mm @ Z ${
        peakFilamentLayer.zMm.toFixed(1)
      } mm`,
    },
    ...(supportMinZ !== null && supportMaxZ !== null
      ? [{
        id: "support-span",
        label: "Support Z-span",
        valueLabel: `${supportMinZ.toFixed(1)}–${supportMaxZ.toFixed(1)} mm`,
      }]
      : []),
  ];

  // Resolve interactive scrub cursor or compose-focused layer cursor.
  let activePoint: GcodeLayerProfilePoint | undefined;
  if (cursorZMm !== undefined && Number.isFinite(cursorZMm)) {
    activePoint = nearestProfilePoint(profile, cursorZMm);
  } else if (focusedLayerNumber !== null) {
    activePoint = profile.reduce((best, candidate) =>
      Math.abs(candidate.index - focusedLayerNumber) <
          Math.abs(best.index - focusedLayerNumber)
        ? candidate
        : best
    );
  }

  let cursor: BreakdownChartCursor | undefined;
  if (activePoint) {
    const readouts: { readonly seriesId: string; readonly valueLabel: string }[] = [];
    if (mode === "extrusion") {
      readouts.push({
        seriesId: "total-filament",
        valueLabel: `${formatNumber(activePoint.filamentMm)} mm (${
          activePoint.estimatedTimeS.toFixed(1)
        } s)`,
      });
      if (series.some((s) => s.id === "support-filament")) {
        readouts.push({
          seriesId: "support-filament",
          valueLabel: `${formatNumber(activePoint.supportFilamentMm)} mm`,
        });
      }
    } else {
      readouts.push({
        seriesId: "layer-time",
        valueLabel: `${activePoint.estimatedTimeS.toFixed(1)} s (${
          formatNumber(activePoint.filamentMm)
        } mm)`,
      });
      if (series.some((s) => s.id === "support-time")) {
        const estSupportS = activePoint.filamentMm > 0
          ? (activePoint.estimatedTimeS * activePoint.supportFilamentMm) /
            activePoint.filamentMm
          : 0;
        readouts.push({
          seriesId: "support-time",
          valueLabel: `${estSupportS.toFixed(1)} s`,
        });
      }
    }
    cursor = {
      x: activePoint.zMm,
      label: `Layer ${activePoint.index} · Z ${activePoint.zMm.toFixed(2)} mm`,
      layerIndex: activePoint.index,
      readouts,
    };
  }

  const barWidthPx = Math.max(2, Math.min(7, Math.round(320 / profile.length)));

  return {
    mode,
    label: mode === "extrusion"
      ? "Layer extrusion and support vs Z-height"
      : "Layer print time and support overhead vs Z-height",
    series,
    xMin,
    xMax,
    yMin: 0,
    yMax,
    yTicks,
    axisLabels,
    summary,
    cursor,
    barWidthPx,
  };
}

function buildCompanionSparkline(
  profile: readonly GcodeLayerProfilePoint[],
  mode: BreakdownChartMode,
): BreakdownSparklineSpec | undefined {
  if (profile.length < 2) return undefined;
  if (mode === "extrusion") {
    const values = profile.map((p) => p.estimatedTimeS);
    const peak = Math.max(...values);
    const total = values.reduce((acc, v) => acc + v, 0);
    return {
      label: "Layer print time vs Z",
      values,
      summaryLabel: `peak ${peak.toFixed(1)} s · kinematic total ${
        formatCompactTime(total)
      }`,
      tone: "brand",
    };
  }
  const values = profile.map((p) => p.filamentMm);
  const peak = Math.max(...values);
  const total = values.reduce((acc, v) => acc + v, 0);
  return {
    label: "Layer extrusion vs Z",
    values,
    summaryLabel: `peak ${formatNumber(peak)} mm · total ${
      formatNumber(round1(total))
    } mm`,
    tone: "accent",
  };
}

function buildSegments(
  items: readonly GcodeFeatureBreakdownItem[],
  kind: "time" | "filament",
): BreakdownSegment[] {
  const segments: BreakdownSegment[] = [];
  for (const item of items) {
    const sharePct = kind === "time" ? item.timeSharePct : item.filamentSharePct;
    if (sharePct <= 0) continue;
    segments.push({
      category: item.category,
      label: item.type,
      sharePct,
      shareLabel: `${sharePct.toFixed(1)}%`,
      valueLabel: kind === "time"
        ? formatCompactTime(item.estimatedTimeS)
        : `${formatNumber(item.filamentMm)} mm`,
      showInlineLabel: sharePct >= 9,
    });
  }
  return segments;
}

/** Project a `SliceRun` for `print-breakdown`. */
export function projectBreakdown(
  run: SliceRun,
  size: WidgetSize,
  chartMode: BreakdownChartMode = "extrusion",
  cursorZMm?: number,
  focusedLayerNumber: number | null = null,
): BreakdownView | undefined {
  const analysis = run.gcodeAnalysis;
  if (!analysis || analysis.featureBreakdown.length === 0) return undefined;

  const breakdown = analysis.featureBreakdown;
  const supportItem = breakdown.find((item) => item.category === "support");
  const infillItem = breakdown.find((item) => item.category === "infill");
  const dominantByTime = breakdown.reduce((best, current) =>
    current.timeSharePct > best.timeSharePct ? current : best
  );

  const supportTimePct = supportItem?.timeSharePct ?? 0;
  const supportFilamentPct = supportItem?.filamentSharePct ?? 0;
  const hasSupport = (supportItem?.filamentMm ?? 0) > 0;

  const box = analysis.boundingBoxMm;
  const spanX = round1(box.maxX - box.minX);
  const spanY = round1(box.maxY - box.minY);

  const allMetrics: BreakdownMetricItem[] = [
    {
      id: "support-overhead",
      label: "Support overhead",
      value: hasSupport ? `${supportTimePct.toFixed(1)}%` : "0%",
      detail: hasSupport
        ? `${supportFilamentPct.toFixed(1)}% filament (${
          formatNumber(supportItem!.filamentMm)
        } mm)`
        : "No support material",
      tone: supportTimePct >= 15 ? "warning" : hasSupport ? "info" : "success",
    },
    {
      id: "dominant-feature",
      label: "Primary time driver",
      value: `${dominantByTime.timeSharePct.toFixed(1)}%`,
      detail: dominantByTime.type,
      tone: "info",
    },
    {
      id: "infill-share",
      label: "Infill share",
      value: `${(infillItem?.filamentSharePct ?? 0).toFixed(1)}%`,
      detail: infillItem
        ? `${formatNumber(infillItem.filamentMm)} mm · ${
          infillItem.timeSharePct.toFixed(1)
        }% time`
        : "No sparse infill",
    },
    {
      id: "layers-z",
      label: "Layers · Z span",
      value: formatNumber(analysis.layerCount),
      unit: "layers",
      detail: `${spanX} × ${spanY} × ${analysis.maxZMm.toFixed(1)} mm`,
    },
  ];

  const metrics = size === "sm"
    ? allMetrics.slice(0, 2)
    : size === "md"
    ? allMetrics.slice(0, 3)
    : allMetrics;

  const rows: BreakdownTableRow[] = [...breakdown]
    .sort((a, b) => b.timeSharePct - a.timeSharePct)
    .map((item) => ({
      id: item.category,
      category: item.category,
      label: item.type,
      timeS: item.estimatedTimeS,
      timeLabel: formatCompactTime(item.estimatedTimeS),
      timeSharePct: item.timeSharePct,
      timeShareLabel: `${item.timeSharePct.toFixed(1)}%`,
      filamentMm: item.filamentMm,
      filamentLabel: item.filamentMm > 0 ? `${formatNumber(item.filamentMm)} mm` : "—",
      filamentSharePct: item.filamentSharePct,
      filamentShareLabel: item.filamentMm > 0
        ? `${item.filamentSharePct.toFixed(1)}%`
        : "—",
      moveCount: item.moveCount,
      moveCountLabel: formatNumber(item.moveCount),
      isSupport: item.category === "support",
    }));

  return {
    size,
    layerCount: analysis.layerCount,
    maxZMm: analysis.maxZMm,
    hasSupport,
    metrics,
    timeSegments: buildSegments(breakdown, "time"),
    filamentSegments: buildSegments(breakdown, "filament"),
    chart: buildChartSpec(
      analysis.layerProfile,
      chartMode,
      size,
      cursorZMm,
      focusedLayerNumber,
    ),
    companionSparkline: size === "sm"
      ? undefined
      : buildCompanionSparkline(analysis.layerProfile, chartMode),
    rows,
    showFilamentColumns: size !== "sm",
    showMoveColumn: size === "lg",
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
