/** @jsxImportSource preact */
/**
 * Graphical feature overhead & Z-height profile widget: `ui://mcp-prusaslicer/print-breakdown`.
 *
 * Reuses `@mcpview/components` primitives (`MetricGrid`, `SeriesChart`, `Sparkline`,
 * `DataTable`, `Badge`, `Button`, `Toolbar`, `StateMessage`) together with the shared
 * `StackedDistributionBar` and bidirectional `ui/compose/event` focus sync.
 *
 * @module
 */

import {
  Badge,
  Button,
  DataTable,
  MetricGrid,
  SeriesChart,
  Sparkline,
  StackedDistributionBar,
  type StackedDistributionRow,
  StateMessage,
  Toolbar,
} from "@mcpview/components/preact/components";
import { useState } from "preact/hooks";
import type { GcodeFeatureCategory } from "../../../../api/gcode-analysis.ts";
import { PRINT_BREAKDOWN_WIDGET } from "../../../../widgets.ts";
import {
  type BreakdownChartMode,
  type BreakdownSegment,
  type BreakdownTableRow,
  projectBreakdown,
} from "../model/breakdown.ts";
import {
  focusedLayerIndex,
  matchesFeatureFocus,
  matchesPartFocus,
  partNameForRun,
} from "../model/compose.ts";
import type { WidgetProps } from "./app.ts";
import { type ComposeBridge, ComposeFocusBanner } from "./compose.tsx";
import { WidgetCaption, WidgetFrame } from "./frame.tsx";
import { ProvenanceFooter } from "./provenance.tsx";

interface BreakdownBodyProps {
  readonly data: WidgetProps["data"];
  readonly size: "sm" | "md" | "lg";
  readonly compose: ComposeBridge;
}

function PrintBreakdownBody({ data, size, compose }: BreakdownBodyProps) {
  const [chartMode, setChartMode] = useState<BreakdownChartMode>("extrusion");
  const [scrubZMm, setScrubZMm] = useState<number | undefined>(undefined);

  const partName = partNameForRun(data);
  const primaryArtifact = data.gcodeSha256 ?? data.stl?.sha256;
  const partFocused = matchesPartFocus(compose.focus, partName);
  const externalLayer = focusedLayerIndex(compose.focus);

  const selectPart = () => {
    compose.setLocalFocus("part", partName);
    compose.emit("part.selected", { part: partName, id: partName });
    if (primaryArtifact) {
      compose.emit("artifact.selected", {
        artifact: primaryArtifact,
        part: partName,
        kind: "print-breakdown",
      });
    }
  };

  const view = projectBreakdown(
    data,
    size,
    chartMode,
    scrubZMm,
    externalLayer,
  );

  if (!view) {
    return (
      <>
        <WidgetCaption
          spec={PRINT_BREAKDOWN_WIDGET}
          actions={
            <button
              type="button"
              class="slicer-pill"
              data-active={String(partFocused)}
              aria-pressed={partFocused}
              onClick={selectPart}
              title={`Select ${partName}`}
            >
              {partName}
            </button>
          }
        />
        <StateMessage title="No G-code breakdown available">
          This print estimate carries summary statistics only; slice an STL with full
          G-code telemetry to inspect feature shares and the Z-height profile.
        </StateMessage>
      </>
    );
  }

  const focusedCategory =
    view.rows.find((row) =>
      matchesFeatureFocus(compose.focus, row.category, partName, row.label)
    )?.category ?? null;

  const selectFeature = (category: GcodeFeatureCategory) => {
    const row = view.rows.find((item) => item.category === category);
    const requirement = `feature:${category}:${partName}`;
    compose.setLocalFocus("requirement", requirement);
    compose.emit("requirement.selected", {
      requirement,
      id: `feature:${category}`,
      category,
      part: partName,
      ...(row
        ? {
          label: row.label,
          timeSharePct: row.timeSharePct,
          filamentSharePct: row.filamentSharePct,
          filamentMm: row.filamentMm,
          estimatedTimeS: row.timeS,
        }
        : {}),
    });
  };

  const selectFocusedLayer = () => {
    const layerIndex = view.chart?.cursor?.layerIndex;
    if (layerIndex === undefined) return;
    const requirement = `layer:${layerIndex}:${partName}`;
    compose.setLocalFocus("requirement", requirement);
    compose.emit("requirement.selected", {
      requirement,
      id: `layer:${layerIndex}`,
      part: partName,
      layer: layerIndex,
      zMm: view.chart?.cursor?.x,
    });
  };

  const toSegments = (segments: readonly BreakdownSegment[]) =>
    segments.map((seg) => ({
      id: seg.category,
      label: seg.label,
      sharePct: seg.sharePct,
      shareLabel: seg.shareLabel,
      valueLabel: seg.valueLabel,
      inlineLabel: seg.showInlineLabel ? `${Math.round(seg.sharePct)}%` : undefined,
      color: `var(--slicer-cat-${seg.category})`,
    }));

  const stackedRows: StackedDistributionRow[] = size === "sm"
    ? [{ id: "time", label: "Time", segments: toSegments(view.timeSegments) }]
    : [
      { id: "time", label: "Time", segments: toSegments(view.timeSegments) },
      {
        id: "filament",
        label: "Filament",
        segments: toSegments(view.filamentSegments),
      },
    ];

  return (
    <>
      <WidgetCaption
        spec={PRINT_BREAKDOWN_WIDGET}
        detail={`${view.layerCount} layers · max Z ${view.maxZMm.toFixed(1)} mm`}
        actions={
          <button
            type="button"
            class="slicer-pill"
            data-active={String(partFocused)}
            aria-pressed={partFocused}
            onClick={selectPart}
            title={`Select ${partName}`}
          >
            {partName}
          </button>
        }
      />
      <ComposeFocusBanner focus={compose.focus} onClear={compose.clearFocus} />

      <MetricGrid items={view.metrics} className="slicer-compact-metrics" />

      <section class="slicer-section" aria-label="Feature share distribution">
        <div class="slicer-section-header">
          <span class="slicer-section-title">Feature share distribution</span>
          {view.hasSupport && (
            <Badge tone="warning">
              Support overhead highlighted
            </Badge>
          )}
        </div>
        <StackedDistributionBar
          label="Print time and filament share by extrusion feature"
          legendLabel="Feature legend"
          rows={stackedRows}
          focusedId={focusedCategory}
          onSelect={(id) => selectFeature(id as GcodeFeatureCategory)}
        />
      </section>

      {view.chart && (
        <section class="slicer-section" aria-label="Z-height layer profile">
          <div class="slicer-section-header">
            <span class="slicer-section-title">Z-height layer profile</span>
            <Toolbar
              label="Z-profile metric selector"
              className="slicer-mode-toolbar"
            >
              <Button
                pressed={chartMode === "extrusion"}
                onClick={() =>
                  setChartMode("extrusion")}
              >
                Extrusion &amp; support
              </Button>
              <Button
                pressed={chartMode === "time"}
                onClick={() =>
                  setChartMode("time")}
              >
                Layer time
              </Button>
            </Toolbar>
          </div>
          <div
            class="slicer-zprofile-wrap"
            style={{
              "--mcp-view-series-chart-height": size === "sm" ? "7.5rem" : "9.5rem",
              "--mcp-view-series-chart-bar-width": `${view.chart.barWidthPx}px`,
            }}
            onClick={view.chart.cursor ? selectFocusedLayer : undefined}
          >
            <SeriesChart
              label={view.chart.label}
              series={view.chart.series}
              xMin={view.chart.xMin}
              xMax={view.chart.xMax}
              yMin={view.chart.yMin}
              yMax={view.chart.yMax}
              yTicks={view.chart.yTicks}
              axisLabels={view.chart.axisLabels}
              summary={view.chart.summary}
              cursor={view.chart.cursor}
              onScrub={(zVal) => setScrubZMm(zVal)}
              className="slicer-zprofile-chart"
            />
          </div>
          {view.companionSparkline && (
            <Sparkline
              variant="block"
              label={view.companionSparkline.label}
              values={view.companionSparkline.values}
              summaryLabel={view.companionSparkline.summaryLabel}
              tone={view.companionSparkline.tone}
              className="slicer-companion-sparkline"
            />
          )}
        </section>
      )}

      <DataTable<BreakdownTableRow>
        label="Feature time and filament breakdown"
        rows={view.rows}
        rowKey={(row) => row.id}
        selected={(row) => focusedCategory === row.category}
        onSelect={(row) => selectFeature(row.category)}
        emptyLabel="No feature breakdown data."
        columns={[
          {
            id: "feature",
            label: "Feature",
            render: (row) => (
              <span class="slicer-feature-cell">
                <span
                  class="slicer-swatch"
                  data-category={row.category}
                  aria-hidden="true"
                />
                <span>{row.label}</span>
                {row.isSupport && row.timeSharePct >= 10 && (
                  <Badge tone="warning">overhead</Badge>
                )}
              </span>
            ),
          },
          {
            id: "time",
            label: "Time",
            align: "right" as const,
            render: (row) => <span class="slicer-cell">{row.timeLabel}</span>,
          },
          {
            id: "time-share",
            label: "Time %",
            align: "right" as const,
            render: (row) => (
              <span class="slicer-cell" data-overridden={String(row.isSupport)}>
                {row.timeShareLabel}
              </span>
            ),
          },
          ...(view.showFilamentColumns
            ? [
              {
                id: "filament",
                label: "Filament",
                align: "right" as const,
                render: (row: BreakdownTableRow) => (
                  <span class="slicer-cell">{row.filamentLabel}</span>
                ),
              },
              {
                id: "filament-share",
                label: "Mat %",
                align: "right" as const,
                render: (row: BreakdownTableRow) => (
                  <span class="slicer-cell">{row.filamentShareLabel}</span>
                ),
              },
            ]
            : []),
          ...(view.showMoveColumn
            ? [{
              id: "moves",
              label: "Moves",
              align: "right" as const,
              render: (row: BreakdownTableRow) => (
                <span class="slicer-cell">{row.moveCountLabel}</span>
              ),
            }]
            : []),
        ]}
      />

      <ProvenanceFooter
        facts={view.provenance}
        run={data}
        partName={partName}
        compose={compose}
      />
    </>
  );
}

export function PrintBreakdown({ data, context }: WidgetProps) {
  return (
    <WidgetFrame spec={PRINT_BREAKDOWN_WIDGET} context={context}>
      {(size, compose) => (
        <PrintBreakdownBody data={data} size={size} compose={compose} />
      )}
    </WidgetFrame>
  );
}
