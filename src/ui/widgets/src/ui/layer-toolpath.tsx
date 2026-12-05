/** @jsxImportSource preact */
/**
 * Graphical 2D layer cross-section widget: `ui://mcp-prusaslicer/layer-toolpath`.
 *
 * Reuses `@mcpview/components` primitives (`MetricGrid`, `Badge`, `BadgeGroup`, `Button`,
 * `Toolbar`, `StateMessage`) around a precision Swiss-industrial 2D SVG toolpath canvas,
 * Z-height slider, interactive feature filter toggles, and bidirectional `ui/compose/event` sync.
 *
 * @module
 */

import {
  Badge,
  BadgeGroup,
  Button,
  MetricGrid,
  RangeScrubber,
  type RangeScrubberAction,
  type RangeScrubberMarker,
  StateMessage,
  Toolbar,
} from "@mcpview/components/preact/components";
import { useEffect, useState } from "preact/hooks";
import type { GcodeFeatureCategory } from "../../../../api/gcode-analysis.ts";
import { LAYER_TOOLPATH_WIDGET } from "../../../../widgets.ts";
import {
  focusedLayerIndex,
  matchesFeatureFocus,
  matchesPartFocus,
  partNameForRun,
} from "../model/compose.ts";
import {
  closestSampleIndexForLayer,
  defaultSampleLayerIndex,
  projectToolpath,
} from "../model/toolpath.ts";
import type { WidgetProps } from "./app.ts";
import { type ComposeBridge, ComposeFocusBanner } from "./compose.tsx";
import { WidgetCaption, WidgetFrame } from "./frame.tsx";
import { ProvenanceFooter } from "./provenance.tsx";

interface ToolpathInnerProps {
  readonly data: WidgetProps["data"];
  readonly size: "sm" | "md" | "lg";
  readonly compose: ComposeBridge;
}

function LayerToolpathBody({ data, size, compose }: ToolpathInnerProps) {
  const analysis = data.gcodeAnalysis;
  const partName = partNameForRun(data);
  const primaryArtifact = data.gcodeSha256 ?? data.stl?.sha256;
  const partFocused = matchesPartFocus(compose.focus, partName);

  const [selectedIndex, setSelectedIndex] = useState<number>(() =>
    analysis ? defaultSampleLayerIndex(analysis) : 0
  );
  const [hidden, setHidden] = useState<ReadonlySet<GcodeFeatureCategory>>(
    () => new Set(),
  );

  // Reset default layer when a new slice result arrives.
  const analysisKey = analysis
    ? `${data.gcodeSha256 ?? ""}:${analysis.layerCount}:${analysis.maxZMm}`
    : "";
  useEffect(() => {
    if (analysis) {
      setSelectedIndex(defaultSampleLayerIndex(analysis));
    }
  }, [analysisKey]);

  // Follow incoming `layer:<N>` compose focus events from sibling panels (e.g. print-breakdown).
  const externalLayer = focusedLayerIndex(compose.focus);
  useEffect(() => {
    if (analysis && externalLayer !== null) {
      setSelectedIndex(
        closestSampleIndexForLayer(analysis.sampleLayers, externalLayer),
      );
    }
  }, [analysisKey, externalLayer]);

  const selectPart = () => {
    compose.setLocalFocus("part", partName);
    compose.emit("part.selected", { part: partName, id: partName });
    if (primaryArtifact) {
      compose.emit("artifact.selected", {
        artifact: primaryArtifact,
        part: partName,
        kind: "layer-toolpath",
      });
    }
  };

  const view = projectToolpath(data, size, selectedIndex, hidden);

  if (!view) {
    return (
      <>
        <WidgetCaption
          spec={LAYER_TOOLPATH_WIDGET}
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
        <StateMessage title="No layer toolpaths available">
          This print estimate carries summary statistics only; slice an STL with full
          G-code telemetry to inspect layer cross-sections.
        </StateMessage>
      </>
    );
  }

  const focusedCategory =
    view.legend.find((item) =>
      matchesFeatureFocus(compose.focus, item.category, partName, item.label)
    )?.category ?? null;

  const handleLayerChange = (nextIdx: number) => {
    setSelectedIndex(nextIdx);
    const layer = view.sampleLayers[nextIdx];
    if (!layer) return;
    const requirement = `layer:${layer.index}:${partName}`;
    compose.setLocalFocus("requirement", requirement);
    compose.emit("requirement.selected", {
      requirement,
      id: `layer:${layer.index}`,
      part: partName,
      layer: layer.index,
      zMm: layer.zMm,
      filamentMm: layer.filamentMm,
      estimatedTimeS: layer.estimatedTimeS,
    });
  };

  const toggleCategory = (category: GcodeFeatureCategory) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  };

  const focusFeature = (category: GcodeFeatureCategory, label: string) => {
    const requirement = `feature:${category}:${partName}`;
    compose.setLocalFocus("requirement", requirement);
    compose.emit("requirement.selected", {
      requirement,
      id: `feature:${category}`,
      category,
      label,
      part: partName,
      layer: view.activeLayer.index,
      zMm: view.activeLayer.zMm,
    });
  };

  const { canvas } = view;
  const xDimY = canvas.plotTop + canvas.plotHeight + 24;
  const yDimX = 16;

  const scrubberMarkers: RangeScrubberMarker[] = [
    ...view.supportMarkerPositionsPct.map((positionPct, i) => ({
      id: `sup-${i}`,
      positionPct,
      color: "var(--slicer-cat-support)",
    })),
    ...view.bridgeMarkerPositionsPct.map((positionPct, i) => ({
      id: `brg-${i}`,
      positionPct,
      color: "var(--slicer-cat-bridge)",
      emphasized: true,
    })),
  ];

  const scrubberActions: RangeScrubberAction[] = [
    ...(view.firstSupportSampleIndex !== null
      ? [{
        id: "support",
        label: "Support",
        value: view.firstSupportSampleIndex,
        pressed: view.activeSampleIndex === view.firstSupportSampleIndex,
        title: "Jump to first support layer",
      }]
      : []),
    ...(view.firstBridgeSampleIndex !== null
      ? [{
        id: "bridge",
        label: "Bridge",
        value: view.firstBridgeSampleIndex,
        pressed: view.activeSampleIndex === view.firstBridgeSampleIndex,
        title: "Jump to bridge layer",
      }]
      : []),
  ];

  const sampleCount = view.sampleLayers.length;

  return (
    <>
      <WidgetCaption
        spec={LAYER_TOOLPATH_WIDGET}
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

      <div class="slicer-toolpath-summary">
        <MetricGrid items={view.metrics} className="slicer-compact-metrics" />
        {(view.activeLayer.hasSupport || view.activeLayer.hasBridge) && (
          <BadgeGroup
            label="Active layer features"
            className="slicer-toolpath-badges"
          >
            {view.activeLayer.hasSupport && (
              <Badge tone="warning">Support active</Badge>
            )}
            {view.activeLayer.hasBridge && <Badge tone="info">Bridge layer</Badge>}
          </BadgeGroup>
        )}
      </div>

      <figure
        class="slicer-toolpath-stage"
        aria-label={`2D layer cross-section for ${partName}, ${view.sliderValueText}`}
      >
        <svg
          class="slicer-toolpath-svg"
          viewBox={`0 0 ${canvas.viewBoxWidth} ${canvas.viewBoxHeight}`}
          role="img"
          aria-label={`${view.sliderHeading} · ${canvas.xDimensionLabel} by ${canvas.yDimensionLabel}`}
        >
          {/* Plot background paper */}
          <rect
            class="slicer-toolpath-paper"
            x={canvas.plotLeft}
            y={canvas.plotTop}
            width={canvas.plotWidth}
            height={canvas.plotHeight}
            rx={4}
          />

          {/* Technical millimeter grid */}
          <g class="slicer-toolpath-grid" aria-hidden="true">
            {canvas.gridX.map((line) => (
              <line
                key={`gx-${line.worldMm}`}
                x1={line.position}
                x2={line.position}
                y1={canvas.plotTop}
                y2={canvas.plotTop + canvas.plotHeight}
              />
            ))}
            {canvas.gridY.map((line) => (
              <line
                key={`gy-${line.worldMm}`}
                x1={canvas.plotLeft}
                x2={canvas.plotLeft + canvas.plotWidth}
                y1={line.position}
                y2={line.position}
              />
            ))}
          </g>

          {/* Build-envelope bounding box frame */}
          <rect
            class="slicer-toolpath-bbox"
            x={canvas.boxLeft}
            y={canvas.boxTop}
            width={canvas.boxWidth}
            height={canvas.boxHeight}
          />

          {/* Subtle base-layer footprint silhouette on elevated layers */}
          {view.ghostPaths.length > 0 && (
            <g class="slicer-toolpath-ghost" aria-hidden="true">
              {view.ghostPaths.map((path) => (
                <polyline
                  key={path.id}
                  points={path.pointsAttr}
                  vector-effect="non-scaling-stroke"
                />
              ))}
            </g>
          )}

          {/* Active layer color-coded extrusion toolpaths in painter's order */}
          <g class="slicer-toolpath-paths">
            {view.paths.map((path) => {
              const isFocused = focusedCategory === path.category;
              const isDimmed = focusedCategory !== null && !isFocused;
              const legendEntry = view.legend.find(
                (item) => item.category === path.category,
              );
              return (
                <polyline
                  key={path.id}
                  class="slicer-toolpath-line"
                  data-category={path.category}
                  data-focused={String(isFocused)}
                  data-dimmed={String(isDimmed)}
                  points={path.pointsAttr}
                  vector-effect="non-scaling-stroke"
                  onClick={() =>
                    focusFeature(
                      path.category,
                      legendEntry?.label ?? path.category,
                    )}
                >
                  <title>{legendEntry?.label ?? path.category}</title>
                </polyline>
              );
            })}
          </g>

          {/* Top-right technical grid scale tag */}
          <text
            class="slicer-toolpath-grid-note"
            x={canvas.plotLeft + canvas.plotWidth - 6}
            y={canvas.plotTop - 8}
            text-anchor="end"
          >
            Grid {canvas.gridStepMm} mm · +Y up
          </text>

          {/* Top-left coordinate origin / layer tag */}
          <text
            class="slicer-toolpath-layer-tag"
            x={canvas.plotLeft}
            y={canvas.plotTop - 8}
            text-anchor="start"
          >
            Z = {view.activeLayer.zMm.toFixed(2)} mm
          </text>

          {/* X bounding dimension callout along bottom */}
          <g class="slicer-toolpath-dim" aria-hidden="true">
            <line
              x1={canvas.boxLeft}
              x2={canvas.boxLeft + canvas.boxWidth}
              y1={xDimY - 6}
              y2={xDimY - 6}
            />
            <line
              x1={canvas.boxLeft}
              x2={canvas.boxLeft}
              y1={xDimY - 10}
              y2={xDimY - 2}
            />
            <line
              x1={canvas.boxLeft + canvas.boxWidth}
              x2={canvas.boxLeft + canvas.boxWidth}
              y1={xDimY - 10}
              y2={xDimY - 2}
            />
            <text
              x={canvas.boxLeft + canvas.boxWidth / 2}
              y={xDimY + 8}
              text-anchor="middle"
            >
              {canvas.xDimensionLabel} ({canvas.minXLabel}..{canvas.maxXLabel})
            </text>
          </g>

          {/* Y bounding dimension callout along left */}
          <g class="slicer-toolpath-dim" aria-hidden="true">
            <line
              x1={yDimX + 14}
              x2={yDimX + 14}
              y1={canvas.boxTop}
              y2={canvas.boxTop + canvas.boxHeight}
            />
            <line
              x1={yDimX + 10}
              x2={yDimX + 18}
              y1={canvas.boxTop}
              y2={canvas.boxTop}
            />
            <line
              x1={yDimX + 10}
              x2={yDimX + 18}
              y1={canvas.boxTop + canvas.boxHeight}
              y2={canvas.boxTop + canvas.boxHeight}
            />
            <text
              x={yDimX}
              y={canvas.boxTop + canvas.boxHeight / 2}
              text-anchor="middle"
              transform={`rotate(-90 ${yDimX} ${canvas.boxTop + canvas.boxHeight / 2})`}
            >
              {canvas.yDimensionLabel}
            </text>
          </g>
        </svg>
      </figure>

      <RangeScrubber
        label={view.sliderHeading}
        ariaLabel="Z-height layer selector"
        valueText={view.sliderValueText}
        value={view.activeSampleIndex}
        min={0}
        max={Math.max(0, sampleCount - 1)}
        step={1}
        minLabel={view.minZLabel}
        centerLabel={`${sampleCount} sampled ${sampleCount === 1 ? "layer" : "layers"}`}
        maxLabel={view.maxZLabel}
        markers={scrubberMarkers}
        actions={scrubberActions}
        prevTitle="Previous sampled layer"
        nextTitle="Next sampled layer"
        toolbarLabel="Layer step controls"
        compact={size === "sm"}
        onChange={handleLayerChange}
      />

      <Toolbar
        label="Extrusion feature filter toggles"
        className="slicer-legend-toolbar"
      >
        {view.legend.map((item) => {
          const isFocused = focusedCategory === item.category;
          return (
            <Button
              key={item.category}
              pressed={item.visible}
              className={`slicer-legend-chip${isFocused ? " is-focused" : ""}${
                !item.activeOnLayer ? " is-off-layer" : ""
              }`}
              title={`${item.visible ? "Hide" : "Show"} ${item.label} (${
                item.filamentSharePct.toFixed(1)
              }% filament${item.activeOnLayer ? "" : ", not present on active layer"})`}
              onClick={() => toggleCategory(item.category)}
            >
              <span
                class="slicer-swatch"
                data-category={item.category}
                data-muted={String(!item.visible)}
                aria-hidden="true"
              />
              <span class="slicer-legend-chip-label">{item.label}</span>
            </Button>
          );
        })}
      </Toolbar>

      <ProvenanceFooter
        facts={view.provenance}
        run={data}
        partName={partName}
        compose={compose}
      />
    </>
  );
}

export function LayerToolpath({ data, context }: WidgetProps) {
  return (
    <WidgetFrame spec={LAYER_TOOLPATH_WIDGET} context={context}>
      {(size, compose) => (
        <LayerToolpathBody data={data} size={size} compose={compose} />
      )}
    </WidgetFrame>
  );
}
