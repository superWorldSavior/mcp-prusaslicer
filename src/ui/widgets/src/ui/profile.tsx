/** @jsxImportSource preact */

import { Badge, DataTable } from "@mcpview/components/preact/components";
import { SLICING_PROFILE_WIDGET } from "../../../../widgets.ts";
import {
  matchesItemFocus,
  matchesPartFocus,
  partNameForRun,
} from "../model/compose.ts";
import { type ProfileRowView, projectProfile } from "../model/profile.ts";
import type { WidgetProps } from "./app.ts";
import { ComposeFocusBanner } from "./compose.tsx";
import { WidgetCaption, WidgetFrame } from "./frame.tsx";
import { ProvenanceFooter } from "./provenance.tsx";

export function SlicingProfile({ data, context }: WidgetProps) {
  return (
    <WidgetFrame spec={SLICING_PROFILE_WIDGET} context={context}>
      {(size, compose) => {
        const view = projectProfile(data, size);
        const partName = partNameForRun(data);
        const primaryArtifact = data.effectiveConfigSha256 ?? data.profile?.sha256;
        const partFocused = matchesPartFocus(compose.focus, partName);

        const selectPart = () => {
          compose.setLocalFocus("part", partName);
          compose.emit("part.selected", { part: partName, id: partName });
          if (primaryArtifact) {
            compose.emit("artifact.selected", {
              artifact: primaryArtifact,
              part: partName,
              kind: "slicing-profile",
            });
          }
        };

        return (
          <>
            <WidgetCaption
              spec={SLICING_PROFILE_WIDGET}
              detail="emitted in the G-code"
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
            <DataTable<ProfileRowView>
              label="Effective slicing parameters"
              rows={view.rows}
              rowKey={(row) => row.id}
              selected={(row) =>
                matchesItemFocus(compose.focus, row.key, partName, [row.label])}
              onSelect={(row) => {
                const requirement = `${row.key}:${partName}`;
                compose.setLocalFocus("requirement", requirement);
                compose.emit("requirement.selected", {
                  requirement,
                  id: row.key,
                  part: partName,
                  parameter: row.key,
                  label: row.label,
                  value: row.value,
                  ...(row.unit ? { unit: row.unit } : {}),
                  overridden: row.overridden,
                });
              }}
              emptyLabel="The result carries no effective configuration."
              columns={[
                { id: "parameter", label: "Parameter", render: (row) => row.label },
                {
                  id: "value",
                  label: "Value",
                  align: "right" as const,
                  render: (row: ProfileRowView) => (
                    <span class="slicer-cell" data-overridden={String(row.overridden)}>
                      {row.overridden && <Badge tone="info">override</Badge>}{" "}
                      {row.value}
                    </span>
                  ),
                },
                ...(view.showUnit
                  ? [{
                    id: "unit",
                    label: "Unit",
                    render: (row: ProfileRowView) => row.unit || "-",
                  }]
                  : []),
                ...(view.showKey
                  ? [{
                    id: "key",
                    label: "PrusaSlicer key",
                    render: (row: ProfileRowView) => <code>{row.key}</code>,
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
      }}
    </WidgetFrame>
  );
}
