/**
 * Pure parsing of a `prusaslicer_estimate_fff` result into one `SliceRun`, shared by every
 * widget.
 *
 * No Preact or `@mcpview` import here: this file is type-checked and tested with the
 * repository's root Deno config. A widget reads the run and projects it for one width (see
 * `estimate.ts`, `profile.ts`); nothing here depends on a width. Values are the numbers and
 * strings the slicer reported: an absent value stays `undefined`, nothing is inferred.
 *
 * @module
 */

type Rec = Record<string, unknown>;

/** An input file the slicer consumed, as the server attested it. */
export interface ArtifactRun {
  readonly sha256: string;
  readonly bytes: number | undefined;
  readonly sourcePath: string;
}

/** Caller overrides the server forwarded to PrusaSlicer. */
export interface OverridesRun {
  readonly layerHeightMm: number | undefined;
  readonly infillPercent: number | undefined;
  readonly filamentDensityGcm3: number | undefined;
}

/** Everything the widgets need from one `prusaslicer_estimate_fff` result. */
export interface SliceRun {
  /** Normal-mode print time in seconds. */
  readonly printTimeS: number | undefined;
  /** Raw time strings from the G-code header (`19m 50s`). */
  readonly printTimeNormal: string | undefined;
  readonly printTimeSilent: string | undefined;
  readonly filamentLengthMm: number | undefined;
  readonly filamentVolumeMm3: number | undefined;
  /** Absent when the profile carries no filament density: never invented. */
  readonly filamentMassG: number | undefined;
  readonly engine: string | undefined;
  readonly gcodeSha256: string | undefined;
  readonly effectiveConfigSha256: string | undefined;
  /** Raw emitted values by PrusaSlicer key; `null` = key absent from the emitted block. */
  readonly config: Readonly<Record<string, string | null>>;
  readonly overrides: OverridesRun;
  readonly notChecked: readonly string[];
  readonly stl: ArtifactRun | undefined;
  readonly profile: ArtifactRun | undefined;
}

export type DisplayState<TData> =
  | { readonly kind: "loading" }
  | { readonly kind: "empty" }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "result"; readonly result: TData };

const NUMBER_FORMAT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });

/** Deterministic number formatting (en-US, at most 4 decimals). */
export function formatNumber(value: number): string {
  return NUMBER_FORMAT.format(value);
}

/** Format an optional number; the slicer not reporting it reads as an explicit `n/a`. */
export function formatOptional(value: number | undefined): string {
  return value === undefined ? "n/a" : formatNumber(value);
}

/** Duration from seconds: `45s`, `19m 50s`, `1h 2m 30s` (hours are not rolled into days). */
export function formatDuration(totalSeconds: number): string {
  const total = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (hours > 0 || minutes > 0) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join(" ");
}

/** Last path segment of a source path (either separator). */
export function baseName(path: string): string {
  return path.split(/[\\/]/).filter((part) => part.length > 0).pop() ?? path;
}

function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function num(source: Rec, key: string): number | undefined {
  const value = source[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function text(source: Rec, key: string): string | undefined {
  const value = source[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** `run_snippet` projects the output as `{ value }`; unwrap exactly that envelope. */
function unwrapSnippetValue(structured: Rec): Rec {
  const keys = Object.keys(structured);
  return keys.length === 1 && keys[0] === "value" && isRecord(structured.value)
    ? structured.value
    : structured;
}

function jsonTextFallback(content: unknown): Rec | undefined {
  if (!Array.isArray(content)) return undefined;
  for (const item of content) {
    if (!isRecord(item) || item.type !== "text" || typeof item.text !== "string") {
      continue;
    }
    try {
      const parsed: unknown = JSON.parse(item.text);
      if (isRecord(parsed)) return parsed;
    } catch {
      // Human-readable text blocks are valid; try the next one.
    }
  }
  return undefined;
}

/** Human message of a tool error result. */
export function toolErrorMessage(value: Rec): string {
  const structured = value.structuredContent;
  if (isRecord(structured) && isRecord(structured.error)) {
    const { code, message } = structured.error;
    if (typeof message === "string" && message.trim()) {
      return typeof code === "string" ? `${code}: ${message}` : message;
    }
  }
  if (Array.isArray(value.content)) {
    const first = value.content.find((item) => isRecord(item) && item.type === "text");
    if (isRecord(first) && typeof first.text === "string" && first.text.trim()) {
      return first.text;
    }
  }
  return "The slicer reported an error.";
}

function parseArtifact(value: unknown): ArtifactRun | undefined {
  if (!isRecord(value)) return undefined;
  const sha256 = text(value, "sha256");
  const sourcePath = text(value, "source_path");
  if (sha256 === undefined || sourcePath === undefined) return undefined;
  return { sha256, bytes: num(value, "bytes"), sourcePath };
}

function parseConfig(value: unknown): Record<string, string | null> {
  const config: Record<string, string | null> = {};
  if (!isRecord(value) || !isRecord(value.values)) return config;
  for (const [key, entry] of Object.entries(value.values)) {
    if (typeof entry === "string") config[key] = entry;
    else if (entry === null) config[key] = null;
  }
  return config;
}

/** Parse a (possibly snippet-wrapped) estimate; `undefined` when it carries no measurement. */
export function runFromStructured(structured: Rec): SliceRun | undefined {
  const source = unwrapSnippetValue(structured);
  const run: SliceRun = {
    printTimeS: num(source, "print_time_s"),
    printTimeNormal: text(source, "print_time_normal_mode"),
    printTimeSilent: text(source, "print_time_silent_mode"),
    filamentLengthMm: num(source, "filament_length_mm"),
    filamentVolumeMm3: num(source, "filament_volume_mm3"),
    filamentMassG: num(source, "filament_mass_g"),
    engine: [text(source, "engine_name"), text(source, "engine_version")]
      .filter((part): part is string => part !== undefined).join(" ") || undefined,
    gcodeSha256: text(source, "gcode_sha256"),
    effectiveConfigSha256: text(source, "effective_config_sha256"),
    config: parseConfig(source.effective_config_summary),
    overrides: isRecord(source.overrides_applied)
      ? {
        layerHeightMm: num(source.overrides_applied, "layer_height_mm"),
        infillPercent: num(source.overrides_applied, "infill_percent"),
        filamentDensityGcm3: num(source.overrides_applied, "filament_density_g_cm3"),
      }
      : {
        layerHeightMm: undefined,
        infillPercent: undefined,
        filamentDensityGcm3: undefined,
      },
    notChecked: Array.isArray(source.not_checked)
      ? source.not_checked.filter((item): item is string => typeof item === "string")
      : [],
    stl: parseArtifact(source.stl_artifact),
    profile: parseArtifact(source.profile_artifact),
  };
  const measured = run.printTimeS !== undefined || run.filamentLengthMm !== undefined ||
    run.filamentVolumeMm3 !== undefined || run.filamentMassG !== undefined;
  return measured || Object.keys(run.config).length > 0 ? run : undefined;
}

/** Map one MCP tool result (`structuredContent`, JSON text, or error) to a display state. */
export function displayStateFromToolResult(value: unknown): DisplayState<SliceRun> {
  if (!isRecord(value)) return { kind: "empty" };
  if (value.isError === true) {
    return { kind: "error", message: toolErrorMessage(value) };
  }
  const projected = value.structuredContent !== undefined
    ? (isRecord(value.structuredContent) ? value.structuredContent : undefined)
    : jsonTextFallback(value.content);
  if (projected === undefined || Object.keys(projected).length === 0) {
    return { kind: "empty" };
  }
  if (isRecord(projected.error) && typeof projected.error.message === "string") {
    return {
      kind: "error",
      message: toolErrorMessage({ structuredContent: projected }),
    };
  }
  const result = runFromStructured(projected);
  return result ? { kind: "result", result } : {
    kind: "error",
    message: "Unsupported result: expected a PrusaSlicer print estimate.",
  };
}
