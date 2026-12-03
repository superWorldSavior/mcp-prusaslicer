/**
 * Pure projection of a prusaslicer tool result into what the viewer shows.
 *
 * No solver, no verdict is computed here: values are displayed as the server
 * measured them, and absent values stay absent.
 */

export interface MetricView {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly unit: string;
  readonly detail?: string;
}

export interface RowView {
  readonly path: string;
  readonly value: string;
}

export interface ChipView {
  readonly path: string;
  readonly status: "pass" | "fail";
}

export interface ProvenanceView {
  readonly label: string;
  readonly value: string;
}

export interface ResultView {
  readonly title: string;
  readonly metrics: readonly MetricView[];
  readonly rows: readonly RowView[];
  readonly chips: readonly ChipView[];
  readonly provenance: readonly ProvenanceView[];
  readonly notChecked: readonly string[];
}

export type DisplayState =
  | { readonly kind: "empty" }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "result"; readonly view: ResultView };

type Scalar = string | number | boolean | null;

const HEADLINES = [
  { key: "print_time_s", id: "print-time", label: "Print time", unit: "s" },
  { key: "filament_length_mm", id: "length", label: "Filament length", unit: "mm" },
  { key: "filament_volume_mm3", id: "volume", label: "Filament volume", unit: "mm³" },
  { key: "filament_mass_g", id: "mass", label: "Filament mass", unit: "g" },
] as const;

const PROVENANCE_PATHS = [
  ["gcode_sha256", "G-code SHA-256"],
  ["effective_config_sha256", "Effective config SHA-256"],
  ["stl_artifact.sha256", "STL SHA-256"],
  ["stl_artifact.source_path", "STL source"],
  ["profile_artifact.sha256", "Profile SHA-256"],
  ["profile_artifact.source_path", "Profile source"],
] as const;

const VERDICT_KEYS = new Set([
  "verdict",
  "status",
  "passed",
  "pass",
  "ok",
  "within_limit",
  "within_limits",
]);
const PASS_WORDS = new Set(["pass", "passed", "ok", "within_limit", "within_limits"]);
const FAIL_WORDS = new Set(["fail", "failed", "exceeded", "violation"]);

export function displayStateFromToolResult(value: unknown): DisplayState {
  if (!isRecord(value)) return { kind: "empty" };
  if (value.isError === true) {
    return { kind: "error", message: toolErrorMessage(value) };
  }
  const projected = isRecord(value.structuredContent)
    ? value.structuredContent
    : jsonTextFallback(value.content);
  if (projected === undefined) return { kind: "empty" };
  const structured = unwrapSnippetValue(projected);
  if (Object.keys(structured).length === 0) return { kind: "empty" };
  return { kind: "result", view: projectResult(structured) };
}

/** `run_snippet` wraps the tool output as `{ value }`; unwrap exactly that. */
function unwrapSnippetValue(
  structured: Record<string, unknown>,
): Record<string, unknown> {
  const keys = Object.keys(structured);
  return keys.length === 1 && keys[0] === "value" && isRecord(structured.value)
    ? structured.value
    : structured;
}

export function projectResult(result: Record<string, unknown>): ResultView {
  const scalars = new Map<string, Scalar>();
  flatten(result, "", scalars);

  const metrics: MetricView[] = [];
  const used = new Set<string>();
  for (const headline of HEADLINES) {
    const value = scalars.get(headline.key);
    if (typeof value !== "number") continue;
    used.add(headline.key);
    const detail = headline.key === "print_time_s"
      ? stringOrUndefined(scalars.get("print_time_normal_mode"))
      : undefined;
    if (detail !== undefined) used.add("print_time_normal_mode");
    metrics.push({
      id: headline.id,
      label: headline.label,
      value,
      unit: headline.unit,
      ...(detail === undefined ? {} : { detail }),
    });
  }

  const provenance: ProvenanceView[] = [];
  for (const [path, label] of PROVENANCE_PATHS) {
    const value = scalars.get(path);
    if (value === undefined) continue;
    used.add(path);
    provenance.push({ label, value: String(value) });
  }
  const engine = [scalars.get("engine_name"), scalars.get("engine_version")]
    .filter((part): part is string => typeof part === "string");
  if (engine.length > 0) {
    used.add("engine_name");
    used.add("engine_version");
    provenance.unshift({ label: "Engine", value: engine.join(" ") });
  }

  const chips: ChipView[] = [];
  for (const [path, value] of scalars) {
    const chip = chipFor(path, value);
    if (chip === undefined) continue;
    used.add(path);
    chips.push(chip);
  }

  const rows: RowView[] = [];
  for (const [path, value] of scalars) {
    if (used.has(path)) continue;
    rows.push({ path, value: value === null ? "null" : String(value) });
  }

  const notChecked = Array.isArray(result.not_checked)
    ? result.not_checked.filter((item): item is string => typeof item === "string")
    : [];

  return {
    title: "PrusaSlicer print estimate",
    metrics,
    rows,
    chips,
    provenance,
    notChecked,
  };
}

function chipFor(path: string, value: Scalar): ChipView | undefined {
  const leaf = path.split(".").pop() ?? path;
  if (!VERDICT_KEYS.has(leaf)) return undefined;
  if (typeof value === "boolean") {
    return { path, status: value ? "pass" : "fail" };
  }
  if (typeof value === "string") {
    const word = value.toLowerCase();
    if (PASS_WORDS.has(word)) return { path, status: "pass" };
    if (FAIL_WORDS.has(word)) return { path, status: "fail" };
  }
  return undefined;
}

function flatten(
  value: unknown,
  prefix: string,
  out: Map<string, Scalar>,
): void {
  if (isRecord(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (key === "not_checked") continue;
      flatten(child, prefix === "" ? key : `${prefix}.${key}`, out);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((child, index) => flatten(child, `${prefix}[${index}]`, out));
    return;
  }
  if (
    value === null || typeof value === "string" || typeof value === "number" ||
    typeof value === "boolean"
  ) {
    out.set(prefix, value);
  }
}

export function toolErrorMessage(value: Record<string, unknown>): string {
  const fallback = "The slicer reported an error.";
  if (!Array.isArray(value.content)) return fallback;
  const text = value.content.find((item) => isRecord(item) && item.type === "text")
    ?.text;
  return typeof text === "string" && text.trim() ? text : fallback;
}

function jsonTextFallback(content: unknown): Record<string, unknown> | undefined {
  if (!Array.isArray(content)) return undefined;
  for (const item of content) {
    if (!isRecord(item) || item.type !== "text" || typeof item.text !== "string") {
      continue;
    }
    try {
      const parsed: unknown = JSON.parse(item.text);
      if (isRecord(parsed)) return parsed;
    } catch {
      // Human-readable summary text: try the next block.
    }
  }
  return undefined;
}

function stringOrUndefined(value: Scalar | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
