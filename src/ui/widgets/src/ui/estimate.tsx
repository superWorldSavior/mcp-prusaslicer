/** @jsxImportSource preact */

import { MetricGrid } from "@mcpview/components/preact/components";
import { PRINT_ESTIMATE_WIDGET } from "../../../../widgets.ts";
import { projectEstimate } from "../model/estimate.ts";
import type { WidgetProps } from "./app.ts";
import { WidgetCaption, WidgetFrame } from "./frame.tsx";
import { ProvenanceFooter } from "./provenance.tsx";

export function PrintEstimate({ data, context }: WidgetProps) {
  return (
    <WidgetFrame spec={PRINT_ESTIMATE_WIDGET} context={context}>
      {(size) => {
        const view = projectEstimate(data, size);
        return (
          <>
            <WidgetCaption spec={PRINT_ESTIMATE_WIDGET} />
            <div class="slicer-hero">
              <span class="slicer-hero-label">{view.hero.label}</span>
              <strong class="slicer-hero-value">{view.hero.value}</strong>
              {view.hero.detail && (
                <span class="slicer-hero-detail">{view.hero.detail}</span>
              )}
              <span class="slicer-hero-subtitle">{view.subtitle}</span>
            </div>
            <div
              class="slicer-readings"
              style={{ "--slicer-columns": String(view.readings.length) }}
            >
              <MetricGrid
                items={view.readings.map((reading) => ({
                  id: reading.id,
                  label: reading.label,
                  value: reading.value,
                  ...(reading.unit ? { unit: reading.unit } : {}),
                  ...(reading.detail ? { detail: reading.detail } : {}),
                }))}
              />
            </div>
            {view.overrides && (
              <p class="slicer-overrides">Overrides applied: {view.overrides}</p>
            )}
            <ProvenanceFooter facts={view.provenance} />
            {view.notChecked.length > 0 && (
              <details class="slicer-not-checked">
                <summary>Not checked ({view.notChecked.length})</summary>
                <ul>
                  {view.notChecked.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </details>
            )}
          </>
        );
      }}
    </WidgetFrame>
  );
}
