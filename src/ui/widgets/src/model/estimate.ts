/**
 * Projection of a `SliceRun` into the stat widget `ui://mcp-prusaslicer/print-estimate`.
 *
 * One reading: how long the part prints and how much filament it takes. Per size:
 * - `sm`: print time and one consumption number (mass, else filament length).
 * - `md`: print time and two consumption numbers (length, then mass, else volume).
 * - `lg`: print time (with seconds and silent mode), length, volume and mass, the overrides,
 *   the provenance and the aspects the tool did not check.
 *
 * @module
 */

import { artifactFact, type FactView, hashFact } from "./facts.ts";
import {
  baseName,
  formatDuration,
  formatNumber,
  formatOptional,
  type SliceRun,
} from "./run.ts";
import type { WidgetSize } from "./size.ts";

export interface ReadingView {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly unit?: string;
  readonly detail?: string;
}

export interface EstimateView {
  readonly size: WidgetSize;
  readonly title: string;
  readonly subtitle: string;
  /** The headline number: print time. */
  readonly hero: ReadingView;
  /** Consumption numbers, at most three. */
  readonly readings: readonly ReadingView[];
  /** Only at `lg`. */
  readonly overrides: string;
  /** Only at `lg`. */
  readonly provenance: readonly FactView[];
  /** Only at `lg`. */
  readonly notChecked: readonly string[];
}

function hero(run: SliceRun, size: WidgetSize): ReadingView {
  const value = run.printTimeNormal ??
    (run.printTimeS === undefined ? "n/a" : formatDuration(run.printTimeS));
  const details: string[] = [];
  if (size !== "sm" && run.printTimeS !== undefined) {
    details.push(`${formatNumber(run.printTimeS)} s`);
  }
  if (size === "lg" && run.printTimeSilent !== undefined) {
    details.push(`silent mode ${run.printTimeSilent}`);
  }
  return {
    id: "print-time",
    label: "Print time",
    value,
    ...(details.length > 0 ? { detail: details.join(" · ") } : {}),
  };
}

function length(run: SliceRun): ReadingView {
  return {
    id: "length",
    label: "Filament length",
    value: formatOptional(run.filamentLengthMm),
    unit: run.filamentLengthMm === undefined ? undefined : "mm",
  };
}

function volume(run: SliceRun): ReadingView {
  return {
    id: "volume",
    label: "Filament volume",
    value: formatOptional(run.filamentVolumeMm3),
    unit: run.filamentVolumeMm3 === undefined ? undefined : "mm³",
  };
}

function mass(run: SliceRun): ReadingView {
  return {
    id: "mass",
    label: "Filament mass",
    value: formatOptional(run.filamentMassG),
    ...(run.filamentMassG === undefined
      ? { detail: "no filament density in the profile" }
      : { unit: "g" }),
  };
}

function overridesText(run: SliceRun): string {
  const { layerHeightMm, infillPercent, filamentDensityGcm3 } = run.overrides;
  const parts: string[] = [];
  if (layerHeightMm !== undefined) {
    parts.push(`layer height ${formatNumber(layerHeightMm)} mm`);
  }
  if (infillPercent !== undefined) {
    parts.push(`infill ${formatNumber(infillPercent)} %`);
  }
  if (filamentDensityGcm3 !== undefined) {
    parts.push(`density ${formatNumber(filamentDensityGcm3)} g/cm³`);
  }
  return parts.join(" · ");
}

function subtitle(run: SliceRun, size: WidgetSize): string {
  const part = run.stl === undefined ? "FFF slice" : baseName(run.stl.sourcePath);
  if (size === "sm") return part;
  const layer = run.config.layer_height;
  return layer ? `${part} · layer ${layer} mm` : part;
}

/** Project a run for one size of the print-estimate widget. */
export function projectEstimate(run: SliceRun, size: WidgetSize): EstimateView {
  const hasMass = run.filamentMassG !== undefined;
  const readings = size === "sm"
    ? [hasMass ? mass(run) : length(run)]
    : size === "md"
    ? [length(run), hasMass ? mass(run) : volume(run)]
    : [length(run), volume(run), mass(run)];
  const lg = size === "lg";
  return {
    size,
    title: "Print estimate",
    subtitle: subtitle(run, size),
    hero: hero(run, size),
    readings,
    overrides: lg ? overridesText(run) : "",
    provenance: lg
      ? [
        ...(run.engine === undefined
          ? []
          : [{ id: "engine", label: "Engine", value: run.engine }]),
        ...hashFact("gcode", "G-code", run.gcodeSha256),
        ...artifactFact("stl", "STL", run.stl),
        ...artifactFact("profile", "Profile", run.profile),
      ]
      : [],
    notChecked: lg ? run.notChecked : [],
  };
}
