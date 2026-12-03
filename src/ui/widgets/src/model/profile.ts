/**
 * Projection of a `SliceRun` into the table widget `ui://mcp-prusaslicer/slicing-profile`.
 *
 * One table: the slicing parameters PrusaSlicer wrote into the G-code (effective values, not
 * the input INI). Per size:
 * - `sm`: layer height, infill, nozzle, perimeters.
 * - `md`: plus first layer, infill pattern, supports and filament density, with a unit column
 *   and a marker on the values the caller overrode.
 * - `lg`: all fourteen emitted parameters with their PrusaSlicer key, and the provenance.
 *
 * @module
 */

import { artifactFact, type FactView, hashFact } from "./facts.ts";
import type { SliceRun } from "./run.ts";
import type { WidgetSize } from "./size.ts";

export interface ProfileRowView {
  readonly id: string;
  readonly label: string;
  /** Literal emitted value; `not emitted` when the key was absent from the G-code block. */
  readonly value: string;
  readonly unit: string;
  /** PrusaSlicer configuration key; only meaningful at `lg`. */
  readonly key: string;
  /** The caller overrode this value; shown from `md`. */
  readonly overridden: boolean;
}

export interface ProfileView {
  readonly size: WidgetSize;
  readonly rows: readonly ProfileRowView[];
  readonly showUnit: boolean;
  readonly showKey: boolean;
  /** Only at `lg`. */
  readonly provenance: readonly FactView[];
}

interface RowSpec {
  readonly key: string;
  readonly label: string;
  readonly unit: string;
  /** Smallest size that shows the row. */
  readonly from: WidgetSize;
  readonly overridden?: (run: SliceRun) => boolean;
}

const ROWS: readonly RowSpec[] = [
  {
    key: "layer_height",
    label: "Layer height",
    unit: "mm",
    from: "sm",
    overridden: (run) => run.overrides.layerHeightMm !== undefined,
  },
  {
    key: "fill_density",
    label: "Infill density",
    unit: "",
    from: "sm",
    overridden: (run) => run.overrides.infillPercent !== undefined,
  },
  { key: "nozzle_diameter", label: "Nozzle diameter", unit: "mm", from: "sm" },
  { key: "perimeters", label: "Perimeters", unit: "", from: "sm" },
  { key: "first_layer_height", label: "First layer height", unit: "mm", from: "md" },
  { key: "fill_pattern", label: "Infill pattern", unit: "", from: "md" },
  { key: "support_material", label: "Supports", unit: "", from: "md" },
  {
    key: "filament_density",
    label: "Filament density",
    unit: "g/cm³",
    from: "md",
    overridden: (run) => run.overrides.filamentDensityGcm3 !== undefined,
  },
  { key: "top_solid_layers", label: "Top solid layers", unit: "", from: "lg" },
  { key: "bottom_solid_layers", label: "Bottom solid layers", unit: "", from: "lg" },
  { key: "support_material_auto", label: "Auto supports", unit: "", from: "lg" },
  { key: "filament_diameter", label: "Filament diameter", unit: "mm", from: "lg" },
  { key: "gcode_flavor", label: "G-code flavor", unit: "", from: "lg" },
  { key: "printer_technology", label: "Printer technology", unit: "", from: "lg" },
];

const RANK: Readonly<Record<WidgetSize, number>> = { sm: 0, md: 1, lg: 2 };

/** Project a run for one size of the slicing-profile widget. */
export function projectProfile(run: SliceRun, size: WidgetSize): ProfileView {
  const rows: ProfileRowView[] = [];
  for (const spec of ROWS) {
    if (RANK[spec.from] > RANK[size]) continue;
    const value = run.config[spec.key];
    if (value === undefined) continue;
    rows.push({
      id: spec.key,
      label: spec.label,
      value: value ?? "not emitted",
      unit: value === null ? "" : spec.unit,
      key: spec.key,
      overridden: size !== "sm" && (spec.overridden?.(run) ?? false),
    });
  }
  return {
    size,
    rows,
    showUnit: size !== "sm",
    showKey: size === "lg",
    provenance: size === "lg"
      ? [
        ...hashFact("config", "Effective config", run.effectiveConfigSha256),
        ...artifactFact("profile", "Profile", run.profile),
        ...(run.engine === undefined
          ? []
          : [{ id: "engine", label: "Engine", value: run.engine }]),
      ]
      : [],
  };
}
