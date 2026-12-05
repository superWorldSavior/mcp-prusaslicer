/** @jsxImportSource preact */

import { PRINT_ESTIMATE_WIDGET } from "../../../../widgets.ts";
import {
  matchesItemFocus,
  matchesPartFocus,
  partNameForRun,
} from "../model/compose.ts";
import { projectEstimate } from "../model/estimate.ts";
import type { WidgetProps } from "./app.ts";
import { ComposeFocusBanner } from "./compose.tsx";
import { WidgetCaption, WidgetFrame } from "./frame.tsx";
import { ProvenanceFooter } from "./provenance.tsx";

export function PrintEstimate({ data, context }: WidgetProps) {
  return (
    <WidgetFrame spec={PRINT_ESTIMATE_WIDGET} context={context}>
      {(size, compose) => {
        const view = projectEstimate(data, size);
        const partName = partNameForRun(data);
        const primaryArtifact = data.gcodeSha256 ?? data.stl?.sha256;
        const partFocused = matchesPartFocus(compose.focus, partName);
        const heroFocused = matchesItemFocus(compose.focus, view.hero.id, partName, [
          "print_time",
        ]);

        const selectPart = () => {
          compose.setLocalFocus("part", partName);
          compose.emit("part.selected", { part: partName, id: partName });
          if (primaryArtifact) {
            compose.emit("artifact.selected", {
              artifact: primaryArtifact,
              part: partName,
              kind: "print-estimate",
            });
          }
        };

        const selectHero = () => {
          const requirement = `print_time:${partName}`;
          compose.setLocalFocus("requirement", requirement);
          compose.emit("requirement.selected", {
            requirement,
            id: view.hero.id,
            part: partName,
            label: view.hero.label,
            value: view.hero.value,
            ...(data.printTimeS !== undefined ? { printTimeS: data.printTimeS } : {}),
          });
        };

        return (
          <>
            <WidgetCaption
              spec={PRINT_ESTIMATE_WIDGET}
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
            <ComposeFocusBanner
              focus={compose.focus}
              onClear={compose.clearFocus}
            />
            <button
              type="button"
              class="slicer-hero slicer-interactive"
              data-focused={String(heroFocused)}
              aria-pressed={heroFocused}
              onClick={selectHero}
            >
              <span class="slicer-hero-label">{view.hero.label}</span>
              <strong class="slicer-hero-value">{view.hero.value}</strong>
              {view.hero.detail && (
                <span class="slicer-hero-detail">{view.hero.detail}</span>
              )}
              <span class="slicer-hero-subtitle">{view.subtitle}</span>
            </button>
            <div
              class="slicer-readings"
              style={{ "--slicer-columns": String(view.readings.length) }}
            >
              {view.readings.map((reading) => {
                const focused = matchesItemFocus(
                  compose.focus,
                  reading.id,
                  partName,
                  [reading.label],
                );
                return (
                  <button
                    key={reading.id}
                    type="button"
                    class="slicer-reading slicer-interactive"
                    data-reading={reading.id}
                    data-focused={String(focused)}
                    aria-pressed={focused}
                    onClick={() => {
                      const requirement = `${reading.id}:${partName}`;
                      compose.setLocalFocus("requirement", requirement);
                      compose.emit("requirement.selected", {
                        requirement,
                        id: reading.id,
                        part: partName,
                        label: reading.label,
                        value: reading.value,
                        ...(reading.unit ? { unit: reading.unit } : {}),
                      });
                    }}
                  >
                    <span class="slicer-reading-label">{reading.label}</span>
                    <span class="slicer-reading-value">
                      <strong>{reading.value}</strong>
                      {reading.unit && (
                        <span class="slicer-reading-unit">{reading.unit}</span>
                      )}
                    </span>
                    {reading.detail && (
                      <span class="slicer-reading-detail">{reading.detail}</span>
                    )}
                  </button>
                );
              })}
            </div>
            <ProvenanceFooter
              facts={view.provenance}
              run={data}
              partName={partName}
              compose={compose}
            />
          </>
        );
      }}
    </WidgetFrame>
  );
}
