/** @jsxImportSource preact */

import { defineComponentRegistry, defineComponentSurface } from "@mcpview/components";
import {
  definePreactComponent,
  type PreactSurfaceComponentProps,
  type PreactSurfaceContext,
} from "@mcpview/components/preact";
import {
  Badge,
  BadgeGroup,
  ElementBody,
  ElementIdent,
  ElementSection,
  InlineCode,
  KeyValueList,
  MetricGrid,
  SemanticElement,
} from "@mcpview/components/preact/components";
import type { ResultView } from "./model.ts";

export const SLICER_COMPONENT_KEY = "prusaslicer.estimate";

type Props = PreactSurfaceComponentProps<ResultView>;

function format(value: number, locale: string | undefined): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 5 }).format(value);
}

const Estimate = ({ data, context }: Props) => {
  const locale = context.hostContext.locale;
  return (
    <SemanticElement
      className="slicer-result-card"
      reference={{
        domain: "prusaslicer",
        kind: "fff-estimate",
        id: data.provenance.find((p) => p.label === "G-code SHA-256")?.value ??
          "estimate",
      }}
      density="card"
      ident={
        <ElementIdent
          marker="PrusaSlicer"
          label={data.title}
          detail="Measured from the produced G-code; no price, no verdict"
        />
      }
      body={
        <ElementBody>
          {data.metrics.length > 0 && (
            <ElementSection title="Estimate">
              <MetricGrid
                items={data.metrics.map((m) => ({
                  id: m.id,
                  label: m.label,
                  value: format(m.value, locale),
                  unit: m.unit,
                  detail: m.detail,
                }))}
              />
            </ElementSection>
          )}
          {data.chips.length > 0 && (
            <ElementSection title="Checks">
              <BadgeGroup label="Pass and fail results">
                {data.chips.map((chip) => (
                  <Badge
                    key={chip.path}
                    tone={chip.status === "pass" ? "success" : "danger"}
                  >
                    {chip.path}: {chip.status}
                  </Badge>
                ))}
              </BadgeGroup>
            </ElementSection>
          )}
          {data.rows.length > 0 && (
            <ElementSection title="Other values">
              <KeyValueList
                items={data.rows.map((row) => ({
                  id: row.path,
                  label: row.path,
                  value: row.value,
                }))}
              />
            </ElementSection>
          )}
          {data.provenance.length > 0 && (
            <ElementSection title="Provenance">
              <KeyValueList
                layout="facts"
                items={data.provenance.map((item) => ({
                  id: item.label,
                  label: item.label,
                  value: (
                    <InlineCode className="slicer-provenance-value">
                      {item.value}
                    </InlineCode>
                  ),
                }))}
              />
            </ElementSection>
          )}
          {data.notChecked.length > 0 && (
            <details class="slicer-not-checked">
              <summary>Not checked ({data.notChecked.length})</summary>
              <ul>
                {data.notChecked.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </details>
          )}
        </ElementBody>
      }
    />
  );
};

const SURFACE = defineComponentSurface({
  layout: { type: "stack", gap: "none" },
  components: [{ id: "estimate", component: SLICER_COMPONENT_KEY }],
});

export const SLICER_COMPONENT_REGISTRY = defineComponentRegistry<
  ResultView,
  PreactSurfaceContext<ResultView>
>({
  components: {
    [SLICER_COMPONENT_KEY]: definePreactComponent(
      {
        title: "Print estimate",
        description: "Headline metrics, remaining values, checks and provenance.",
      },
      Estimate,
    ),
  },
  defaultSurface: SURFACE,
});
