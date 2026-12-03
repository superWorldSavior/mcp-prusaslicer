/** @jsxImportSource preact */

import { Badge, DataTable } from "@mcpview/components/preact/components";
import { SLICING_PROFILE_WIDGET } from "../../../../widgets.ts";
import { type ProfileRowView, projectProfile } from "../model/profile.ts";
import type { WidgetProps } from "./app.ts";
import { WidgetCaption, WidgetFrame } from "./frame.tsx";
import { ProvenanceFooter } from "./provenance.tsx";

export function SlicingProfile({ data, context }: WidgetProps) {
  return (
    <WidgetFrame spec={SLICING_PROFILE_WIDGET} context={context}>
      {(size) => {
        const view = projectProfile(data, size);
        return (
          <>
            <WidgetCaption
              spec={SLICING_PROFILE_WIDGET}
              detail="emitted in the G-code"
            />
            <DataTable<ProfileRowView>
              label="Effective slicing parameters"
              rows={view.rows}
              rowKey={(row) => row.id}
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
            <ProvenanceFooter facts={view.provenance} />
          </>
        );
      }}
    </WidgetFrame>
  );
}
