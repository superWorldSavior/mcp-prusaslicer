/**
 * Pure, deterministic, zero-dependency PrusaSlicer G-code telemetry and layer-path parser.
 *
 * Extracts layer counts, part bounding box, per-feature extrusion & kinematic time breakdown,
 * Z-height layer profiles (bounded to 200 samples), and a bounded set of representative 2D
 * layer cross-sections with decimated polylines suitable for compact MCP JSON payloads.
 *
 * Supports standard PrusaSlicer / SuperSlicer / OrcaSlicer comments (`;LAYER_CHANGE`,
 * `;Z:<mm>`, `;HEIGHT:<mm>`, `;TYPE:<feature>`), `G0`/`G1` linear moves, absolute (`G90`) and
 * relative (`G91`) positioning, absolute (`M82`) and relative (`M83`) extrusion, and `G92`.
 *
 * @module
 */

/** Canonical extrusion/motion feature buckets used across telemetry and widgets. */
export type GcodeFeatureCategory =
  | "external-perimeter"
  | "perimeter"
  | "infill"
  | "solid-infill"
  | "support"
  | "bridge"
  | "skirt-brim"
  | "travel";

/** Ordered list of all feature categories (used for deterministic sorting and legends). */
export const GCODE_FEATURE_CATEGORIES: readonly GcodeFeatureCategory[] = [
  "external-perimeter",
  "perimeter",
  "infill",
  "solid-infill",
  "support",
  "bridge",
  "skirt-brim",
  "travel",
] as const;

/** Human-readable display labels for each canonical feature category. */
export const GCODE_FEATURE_LABELS: Readonly<Record<GcodeFeatureCategory, string>> = {
  "external-perimeter": "External perimeter",
  "perimeter": "Perimeter",
  "infill": "Infill",
  "solid-infill": "Solid infill",
  "support": "Support",
  "bridge": "Bridge",
  "skirt-brim": "Skirt/Brim",
  "travel": "Travel",
};

/** Part extrusion bounding box in build-plate millimetres. */
export interface GcodeBoundingBoxMm {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** Aggregated filament and kinematic print-time telemetry for one feature category. */
export interface GcodeFeatureBreakdownItem {
  readonly type: string;
  readonly category: GcodeFeatureCategory;
  readonly filamentMm: number;
  readonly filamentSharePct: number;
  readonly estimatedTimeS: number;
  readonly timeSharePct: number;
  readonly moveCount: number;
}

/** Per-layer summary point along the Z axis. */
export interface GcodeLayerProfilePoint {
  readonly index: number;
  readonly zMm: number;
  readonly heightMm: number;
  readonly filamentMm: number;
  readonly estimatedTimeS: number;
  readonly supportFilamentMm: number;
}

/** One decimated 2D extrusion polyline on a sampled layer. */
export interface GcodeLayerPath {
  readonly category: GcodeFeatureCategory;
  readonly points: readonly (readonly [number, number])[];
}

/** Representative Z cross-section with bounded decimated 2D polylines. */
export interface GcodeSampleLayer {
  readonly index: number;
  readonly zMm: number;
  readonly heightMm: number;
  readonly filamentMm: number;
  readonly estimatedTimeS: number;
  readonly hasSupport: boolean;
  readonly hasBridge: boolean;
  readonly paths: readonly GcodeLayerPath[];
}

/** Compact, bounded, JSON-serializable telemetry derived directly from emitted G-code. */
export interface GcodeAnalysis {
  readonly layerCount: number;
  readonly maxZMm: number;
  readonly boundingBoxMm: GcodeBoundingBoxMm;
  readonly featureBreakdown: readonly GcodeFeatureBreakdownItem[];
  readonly layerProfile: readonly GcodeLayerProfilePoint[];
  readonly sampleLayers: readonly GcodeSampleLayer[];
}

export interface AnalyzeGcodeOptions {
  /** Maximum number of points in `layerProfile` (default 200). */
  readonly maxProfileLayers?: number;
  /** Maximum number of representative layers in `sampleLayers` (default 24). */
  readonly maxSampleLayers?: number;
  /** Maximum vertices kept per sampled layer after decimation (default 1400). */
  readonly maxPointsPerSampleLayer?: number;
  /** Douglas-Peucker tolerance in mm (default 0.08). */
  readonly simplifyToleranceMm?: number;
}

type FeatureBucket = GcodeFeatureCategory | "custom";

interface MutableFeatureTotals {
  filamentMm: number;
  estimatedTimeS: number;
  moveCount: number;
}

interface MutablePolyline {
  readonly category: GcodeFeatureCategory;
  readonly points: [number, number][];
}

interface MutableLayer {
  readonly rawIndex: number;
  zMm: number;
  heightMm: number;
  filamentMm: number;
  estimatedTimeS: number;
  supportFilamentMm: number;
  hasSupport: boolean;
  hasBridge: boolean;
  hasExtrusion: boolean;
  readonly polylines: MutablePolyline[];
}

const DEFAULT_FEEDRATE_MM_PER_MIN = 1800;
const DEFAULT_MAX_PROFILE_LAYERS = 200;
const DEFAULT_MAX_SAMPLE_LAYERS = 24;
const DEFAULT_MAX_POINTS_PER_LAYER = 1400;
const DEFAULT_SIMPLIFY_TOLERANCE_MM = 0.08;
const CONTINUITY_EPSILON_MM = 0.015;
const EXTRUSION_EPSILON_MM = 1e-7;
const MOVE_EPSILON_MM = 1e-6;

/** Priority order when enforcing per-layer vertex budgets (higher priority kept intact). */
const BUDGET_DROP_ORDER: readonly GcodeFeatureCategory[] = [
  "infill",
  "solid-infill",
  "skirt-brim",
  "support",
  "perimeter",
  "bridge",
  "external-perimeter",
];

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Map a raw `;TYPE:<feature>` label (PrusaSlicer / SuperSlicer / OrcaSlicer) to one of the
 * canonical categories, or `"custom"` for start/end custom machine scripts.
 */
export function classifyGcodeFeatureType(rawType: string): FeatureBucket {
  const normalized = rawType.trim().toLowerCase().replaceAll(/[_-]+/g, " ");
  if (!normalized) return "perimeter";
  if (normalized === "custom" || normalized.startsWith("custom ")) return "custom";
  if (normalized.includes("travel")) return "travel";
  if (normalized.includes("bridge")) return "bridge";
  if (
    normalized.includes("support") ||
    normalized.includes("wipe tower") ||
    normalized.includes("prime tower")
  ) {
    return "support";
  }
  if (
    normalized.includes("skirt") ||
    normalized.includes("brim") ||
    normalized.includes("draft shield") ||
    normalized.includes("ooze shield")
  ) {
    return "skirt-brim";
  }
  if (
    normalized.includes("external perimeter") ||
    normalized.includes("overhang perimeter") ||
    normalized.includes("outer wall") ||
    normalized === "wall outer"
  ) {
    return "external-perimeter";
  }
  if (
    normalized.includes("perimeter") ||
    normalized.includes("inner wall") ||
    normalized === "wall inner"
  ) {
    return "perimeter";
  }
  if (normalized.includes("solid") || normalized.includes("ironing")) {
    return "solid-infill";
  }
  if (normalized.includes("infill") || normalized.includes("gap fill")) {
    return "infill";
  }
  return "perimeter";
}

interface ParsedMoveWords {
  readonly command: "G0" | "G1" | "G92";
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
  readonly e?: number;
  readonly f?: number;
}

function parseFiniteWord(token: string): number | undefined {
  if (token.length < 2) return undefined;
  const parsed = Number(token.slice(1));
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseGcodeCommand(codeLine: string):
  | ParsedMoveWords
  | { readonly command: "G90" | "G91" | "M82" | "M83" }
  | null {
  const trimmed = codeLine.trim();
  if (!trimmed) return null;

  const parts = trimmed.split(/\s+/);
  const head = parts[0].toUpperCase();

  if (head === "G90" || head === "G91" || head === "M82" || head === "M83") {
    return { command: head };
  }
  if (head !== "G0" && head !== "G1" && head !== "G92") {
    return null;
  }

  let x: number | undefined;
  let y: number | undefined;
  let z: number | undefined;
  let e: number | undefined;
  let f: number | undefined;

  for (let i = 1; i < parts.length; i += 1) {
    const token = parts[i];
    if (token.length < 2) continue;
    const axis = token.charCodeAt(0);
    // Uppercase or lowercase X/Y/Z/E/F
    if (axis === 88 || axis === 120) x = parseFiniteWord(token);
    else if (axis === 89 || axis === 121) y = parseFiniteWord(token);
    else if (axis === 90 || axis === 122) z = parseFiniteWord(token);
    else if (axis === 69 || axis === 101) e = parseFiniteWord(token);
    else if (axis === 70 || axis === 102) f = parseFiniteWord(token);
  }

  return { command: head, x, y, z, e, f };
}

function perpendicularDistanceSq(
  point: readonly [number, number],
  start: readonly [number, number],
  end: readonly [number, number],
): number {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    const px = point[0] - start[0];
    const py = point[1] - start[1];
    return px * px + py * py;
  }
  const t = Math.max(
    0,
    Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lenSq),
  );
  const projX = start[0] + t * dx;
  const projY = start[1] + t * dy;
  const px = point[0] - projX;
  const py = point[1] - projY;
  return px * px + py * py;
}

/** Iterative Ramer-Douglas-Peucker simplification (stack-safe for long polylines). */
function simplifyPolyline(
  points: readonly (readonly [number, number])[],
  toleranceMm: number,
): [number, number][] {
  if (points.length <= 2) {
    return points.map((pt) => [round2(pt[0]), round2(pt[1])]);
  }
  const tolSq = toleranceMm * toleranceMm;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    if (last - first <= 1) continue;
    let maxDistSq = -1;
    let maxIndex = -1;
    for (let i = first + 1; i < last; i += 1) {
      const distSq = perpendicularDistanceSq(points[i], points[first], points[last]);
      if (distSq > maxDistSq) {
        maxDistSq = distSq;
        maxIndex = i;
      }
    }
    if (maxDistSq > tolSq && maxIndex > first) {
      keep[maxIndex] = 1;
      stack.push([first, maxIndex], [maxIndex, last]);
    }
  }

  const out: [number, number][] = [];
  for (let i = 0; i < points.length; i += 1) {
    if (keep[i]) {
      const rounded: [number, number] = [round2(points[i][0]), round2(points[i][1])];
      const prev = out[out.length - 1];
      if (!prev || prev[0] !== rounded[0] || prev[1] !== rounded[1]) {
        out.push(rounded);
      }
    }
  }
  if (out.length < 2) {
    const first = points[0];
    const last = points[points.length - 1];
    return [
      [round2(first[0]), round2(first[1])],
      [round2(last[0]), round2(last[1])],
    ];
  }
  return out;
}

function decimateLayerPaths(
  polylines: readonly MutablePolyline[],
  toleranceMm: number,
  maxPoints: number,
): GcodeLayerPath[] {
  let paths: GcodeLayerPath[] = [];
  let totalPoints = 0;

  for (const poly of polylines) {
    if (poly.points.length < 2) continue;
    const simplified = simplifyPolyline(poly.points, toleranceMm);
    if (simplified.length < 2) continue;
    paths.push({ category: poly.category, points: simplified });
    totalPoints += simplified.length;
  }

  if (totalPoints <= maxPoints) return paths;

  // Stage 1: progressively tighten simplification tolerance on lower-priority paths.
  let currentTolerance = toleranceMm * 2.5;
  for (let pass = 0; pass < 3 && totalPoints > maxPoints; pass += 1) {
    const next: GcodeLayerPath[] = [];
    totalPoints = 0;
    for (const path of paths) {
      const simplified = simplifyPolyline(path.points, currentTolerance);
      next.push({ category: path.category, points: simplified });
      totalPoints += simplified.length;
    }
    paths = next;
    currentTolerance *= 2;
  }

  if (totalPoints <= maxPoints) return paths;

  // Stage 2: deterministically stride-thin polylines by category drop priority.
  for (const cat of BUDGET_DROP_ORDER) {
    if (totalPoints <= maxPoints) break;
    const catIndices: number[] = [];
    for (let i = 0; i < paths.length; i += 1) {
      if (paths[i].category === cat) catIndices.push(i);
    }
    if (catIndices.length <= 2) continue;
    const keepMask = new Set<number>();
    const stride = Math.max(2, Math.ceil(totalPoints / maxPoints));
    for (let k = 0; k < catIndices.length; k += 1) {
      if (k === 0 || k === catIndices.length - 1 || k % stride === 0) {
        keepMask.add(catIndices[k]);
      }
    }
    const filtered: GcodeLayerPath[] = [];
    totalPoints = 0;
    for (let i = 0; i < paths.length; i += 1) {
      if (paths[i].category !== cat || keepMask.has(i)) {
        filtered.push(paths[i]);
        totalPoints += paths[i].points.length;
      }
    }
    paths = filtered;
  }

  // Final hard guard if a single category still exceeds budget.
  if (totalPoints > maxPoints && paths.length > 0) {
    const stride = Math.max(2, Math.ceil(totalPoints / maxPoints));
    const bounded: GcodeLayerPath[] = [];
    let count = 0;
    for (let i = 0; i < paths.length; i += stride) {
      if (count + paths[i].points.length > maxPoints && bounded.length > 0) break;
      bounded.push(paths[i]);
      count += paths[i].points.length;
    }
    paths = bounded;
  }

  return paths;
}

function selectEvenlySpacedIndices(
  total: number,
  maxCount: number,
  pinned: readonly number[],
): number[] {
  if (total <= maxCount) {
    return Array.from({ length: total }, (_, idx) => idx);
  }
  const selected = new Set<number>();
  for (const idx of pinned) {
    if (idx >= 0 && idx < total && selected.size < maxCount) {
      selected.add(idx);
    }
  }
  if (selected.size < maxCount) {
    const target = maxCount;
    for (let slot = 0; slot < target && selected.size < maxCount; slot += 1) {
      const idx = Math.round((slot * (total - 1)) / Math.max(1, target - 1));
      selected.add(idx);
    }
  }
  // Fill any remaining slots if rounding collided with pinned indices.
  for (let idx = 0; idx < total && selected.size < maxCount; idx += 1) {
    selected.add(idx);
  }
  return Array.from(selected).sort((a, b) => a - b);
}

interface ParsedToolpath {
  readonly layers: MutableLayer[];
  readonly featureTotals: Record<GcodeFeatureCategory, MutableFeatureTotals>;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * One deterministic pass over the G-code. Totals, layers and bounds are always computed;
 * extrusion polylines are stored only for layers whose raw index `keepPolylines` accepts,
 * so memory stays bounded by the sampled layers rather than by the whole print.
 */
function parseToolpath(
  gcode: string,
  keepPolylines: (rawIndex: number) => boolean,
): ParsedToolpath {
  const featureTotals: Record<GcodeFeatureCategory, MutableFeatureTotals> = {
    "external-perimeter": { filamentMm: 0, estimatedTimeS: 0, moveCount: 0 },
    "perimeter": { filamentMm: 0, estimatedTimeS: 0, moveCount: 0 },
    "infill": { filamentMm: 0, estimatedTimeS: 0, moveCount: 0 },
    "solid-infill": { filamentMm: 0, estimatedTimeS: 0, moveCount: 0 },
    "support": { filamentMm: 0, estimatedTimeS: 0, moveCount: 0 },
    "bridge": { filamentMm: 0, estimatedTimeS: 0, moveCount: 0 },
    "skirt-brim": { filamentMm: 0, estimatedTimeS: 0, moveCount: 0 },
    "travel": { filamentMm: 0, estimatedTimeS: 0, moveCount: 0 },
  };

  let posMode: "absolute" | "relative" = "absolute";
  let extMode: "absolute" | "relative" = "absolute";
  let x = 0;
  let y = 0;
  let z = 0;
  let e = 0;
  let feedrate = DEFAULT_FEEDRATE_MM_PER_MIN;
  let hasXY = false;
  let inLayerBody = false;
  let currentFeature: FeatureBucket = "perimeter";

  const layers: MutableLayer[] = [];
  let currentLayer: MutableLayer | null = null;
  let activePolyline: MutablePolyline | null = null;

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  const openLayer = (zMm: number, heightMm: number): MutableLayer => {
    const layer: MutableLayer = {
      rawIndex: layers.length,
      zMm,
      heightMm,
      filamentMm: 0,
      estimatedTimeS: 0,
      supportFilamentMm: 0,
      hasSupport: false,
      hasBridge: false,
      hasExtrusion: false,
      polylines: [],
    };
    layers.push(layer);
    activePolyline = null;
    inLayerBody = true;
    return layer;
  };

  // Walk the document line by line instead of materialising every line with split().
  let cursor = 0;
  while (cursor < gcode.length) {
    const newline = gcode.indexOf("\n", cursor);
    const lineEnd = newline < 0 ? gcode.length : newline;
    const rawLine = newline > cursor && gcode.charCodeAt(newline - 1) === 13
      ? gcode.slice(cursor, newline - 1)
      : gcode.slice(cursor, lineEnd);
    cursor = lineEnd + 1;
    if (!rawLine) continue;

    // Fast path for comment-only lines (PrusaSlicer metadata & markers).
    const trimmedStart = rawLine.trimStart();
    if (trimmedStart.startsWith(";")) {
      const comment = trimmedStart.slice(1).trim();
      if (comment === "LAYER_CHANGE") {
        const prevZ = currentLayer ? currentLayer.zMm : z;
        const prevHeight = currentLayer ? currentLayer.heightMm : 0;
        currentLayer = openLayer(prevZ, prevHeight);
        // Reset custom mode when entering a new layer body.
        if (currentFeature === "custom") currentFeature = "perimeter";
        continue;
      }
      if (comment.startsWith("Z:")) {
        const parsedZ = Number(comment.slice(2).trim());
        if (Number.isFinite(parsedZ)) {
          if (!currentLayer) {
            currentLayer = openLayer(parsedZ, 0);
          } else if (
            currentLayer.hasExtrusion && parsedZ > currentLayer.zMm + 1e-6
          ) {
            currentLayer = openLayer(parsedZ, parsedZ - currentLayer.zMm);
          } else {
            currentLayer.zMm = parsedZ;
          }
          z = parsedZ;
        }
        continue;
      }
      if (comment.startsWith("HEIGHT:")) {
        const parsedH = Number(comment.slice(7).trim());
        if (Number.isFinite(parsedH) && parsedH >= 0 && currentLayer) {
          currentLayer.heightMm = parsedH;
        }
        continue;
      }
      if (comment.startsWith("TYPE:")) {
        const nextFeature = classifyGcodeFeatureType(comment.slice(5));
        if (nextFeature !== currentFeature) {
          currentFeature = nextFeature;
          activePolyline = null;
        }
        continue;
      }
      // Stop parsing once the trailing PrusaSlicer config block begins.
      if (comment === "prusaslicer_config = begin") {
        break;
      }
      continue;
    }

    const semiIdx = rawLine.indexOf(";");
    const codePart = semiIdx >= 0 ? rawLine.slice(0, semiIdx) : rawLine;
    const cmd = parseGcodeCommand(codePart);
    if (!cmd) continue;

    if (cmd.command === "G90") {
      posMode = "absolute";
      continue;
    }
    if (cmd.command === "G91") {
      posMode = "relative";
      continue;
    }
    if (cmd.command === "M82") {
      extMode = "absolute";
      continue;
    }
    if (cmd.command === "M83") {
      extMode = "relative";
      continue;
    }
    if (cmd.command === "G92") {
      if (cmd.x !== undefined) x = cmd.x;
      if (cmd.y !== undefined) y = cmd.y;
      if (cmd.z !== undefined) z = cmd.z;
      if (cmd.e !== undefined) e = cmd.e;
      activePolyline = null;
      continue;
    }
    if (cmd.command !== "G0" && cmd.command !== "G1") continue;

    // G0 / G1 linear move
    if (cmd.f !== undefined && cmd.f > 0) {
      feedrate = cmd.f;
    }

    const nextX = cmd.x === undefined ? x : posMode === "absolute" ? cmd.x : x + cmd.x;
    const nextY = cmd.y === undefined ? y : posMode === "absolute" ? cmd.y : y + cmd.y;
    const nextZ = cmd.z === undefined ? z : posMode === "absolute" ? cmd.z : z + cmd.z;

    let dE = 0;
    if (cmd.e !== undefined) {
      if (extMode === "relative") {
        dE = cmd.e;
        e += cmd.e;
      } else {
        dE = cmd.e - e;
        e = cmd.e;
      }
    }

    const dx = nextX - x;
    const dy = nextY - y;
    const dz = nextZ - z;
    const distXY = Math.hypot(dx, dy);
    const dist3D = Math.hypot(distXY, dz);
    const isExtrudingMove = distXY > MOVE_EPSILON_MM && dE > EXTRUSION_EPSILON_MM;

    // Handle minimal G-code without `;LAYER_CHANGE` markers gracefully.
    if (!inLayerBody && isExtrudingMove && currentFeature !== "custom") {
      currentLayer = openLayer(nextZ, nextZ > 0 ? nextZ : 0);
    }

    if (inLayerBody && currentFeature !== "custom" && currentLayer) {
      if (isExtrudingMove) {
        const cat: GcodeFeatureCategory = currentFeature === "travel"
          ? "perimeter"
          : currentFeature;
        const dt = dist3D / (feedrate / 60);

        const bucket = featureTotals[cat];
        bucket.filamentMm += dE;
        bucket.estimatedTimeS += dt;
        bucket.moveCount += 1;

        currentLayer.filamentMm += dE;
        currentLayer.estimatedTimeS += dt;
        currentLayer.hasExtrusion = true;
        if (cat === "support") {
          currentLayer.supportFilamentMm += dE;
          currentLayer.hasSupport = true;
        } else if (cat === "bridge") {
          currentLayer.hasBridge = true;
        }

        // Update part bounding box from actual extruded endpoints.
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (nextX < minX) minX = nextX;
        if (nextX > maxX) maxX = nextX;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (nextY < minY) minY = nextY;
        if (nextY > maxY) maxY = nextY;
        const layerZ = currentLayer.zMm > 0 ? currentLayer.zMm : nextZ;
        if (layerZ < minZ) minZ = layerZ;
        if (layerZ > maxZ) maxZ = layerZ;

        // Append to continuous polyline if contiguous and same category; only the
        // layers selected for sampling keep their paths.
        if (!keepPolylines(currentLayer.rawIndex)) {
          activePolyline = null;
        } else if (
          activePolyline !== null &&
          activePolyline.category === cat &&
          activePolyline.points.length > 0
        ) {
          const tail = activePolyline.points[activePolyline.points.length - 1];
          if (
            Math.abs(tail[0] - x) <= CONTINUITY_EPSILON_MM &&
            Math.abs(tail[1] - y) <= CONTINUITY_EPSILON_MM
          ) {
            activePolyline.points.push([nextX, nextY]);
          } else {
            activePolyline = { category: cat, points: [[x, y], [nextX, nextY]] };
            currentLayer.polylines.push(activePolyline);
          }
        } else {
          activePolyline = { category: cat, points: [[x, y], [nextX, nextY]] };
          currentLayer.polylines.push(activePolyline);
        }
      } else if (distXY > MOVE_EPSILON_MM && hasXY) {
        const dt = dist3D / (feedrate / 60);
        featureTotals.travel.estimatedTimeS += dt;
        featureTotals.travel.moveCount += 1;
        currentLayer.estimatedTimeS += dt;
        activePolyline = null;
      } else if (
        Math.abs(dz) > MOVE_EPSILON_MM || Math.abs(dE) > EXTRUSION_EPSILON_MM
      ) {
        const motion = Math.max(Math.abs(dz), Math.abs(dE));
        const dt = motion / (feedrate / 60);
        featureTotals.travel.estimatedTimeS += dt;
        currentLayer.estimatedTimeS += dt;
        if (dE < -EXTRUSION_EPSILON_MM || Math.abs(dz) > MOVE_EPSILON_MM) {
          activePolyline = null;
        }
      }
    }

    x = nextX;
    y = nextY;
    z = nextZ;
    if (cmd.x !== undefined || cmd.y !== undefined) hasXY = true;
  }

  return { layers, featureTotals, minX, maxX, minY, maxY, minZ, maxZ };
}

/**
 * Parse a PrusaSlicer G-code document into compact, bounded telemetry and representative
 * 2D layer cross-sections.
 *
 * Returns `undefined` when the input contains no extruding toolpath moves (e.g., header-only
 * or toolpath-omitted fixtures), ensuring full backwards compatibility.
 */
export function analyzeGcode(
  gcode: string,
  options: AnalyzeGcodeOptions = {},
): GcodeAnalysis | undefined {
  if (!gcode || !gcode.trim()) return undefined;

  const maxProfileLayers = Math.max(
    2,
    options.maxProfileLayers ?? DEFAULT_MAX_PROFILE_LAYERS,
  );
  const maxSampleLayers = Math.max(
    1,
    options.maxSampleLayers ?? DEFAULT_MAX_SAMPLE_LAYERS,
  );
  const maxPointsPerLayer = Math.max(
    64,
    options.maxPointsPerSampleLayer ?? DEFAULT_MAX_POINTS_PER_LAYER,
  );
  const simplifyToleranceMm = Math.max(
    0.01,
    options.simplifyToleranceMm ?? DEFAULT_SIMPLIFY_TOLERANCE_MM,
  );

  // Pass 1: totals, layer profile and support/bridge markers, without keeping any path.
  const { layers, featureTotals, minX, maxX, minY, maxY, minZ, maxZ } = parseToolpath(
    gcode,
    () => false,
  );

  // Keep only layers that actually extruded material.
  const activeLayers = layers.filter((layer) => layer.hasExtrusion);
  if (activeLayers.length === 0 || !Number.isFinite(minX)) {
    return undefined;
  }

  // Infer missing layer height from consecutive Z deltas when `;HEIGHT:` was omitted.
  for (let idx = 0; idx < activeLayers.length; idx += 1) {
    const layer = activeLayers[idx];
    if (layer.heightMm <= 0) {
      if (idx === 0) {
        layer.heightMm = layer.zMm > 0 ? layer.zMm : 0.2;
      } else {
        const delta = layer.zMm - activeLayers[idx - 1].zMm;
        layer.heightMm = delta > 0 ? delta : activeLayers[idx - 1].heightMm;
      }
    }
  }

  // Compute totals and feature breakdown.
  let totalFilamentMm = 0;
  let totalTimeS = 0;
  for (const cat of GCODE_FEATURE_CATEGORIES) {
    totalFilamentMm += featureTotals[cat].filamentMm;
    totalTimeS += featureTotals[cat].estimatedTimeS;
  }
  if (totalFilamentMm <= 0) return undefined;

  const featureBreakdown: GcodeFeatureBreakdownItem[] = [];
  for (const cat of GCODE_FEATURE_CATEGORIES) {
    const totals = featureTotals[cat];
    if (totals.moveCount === 0 && totals.filamentMm === 0) continue;
    featureBreakdown.push({
      type: GCODE_FEATURE_LABELS[cat],
      category: cat,
      filamentMm: round2(totals.filamentMm),
      filamentSharePct: totalFilamentMm > 0
        ? round2((totals.filamentMm / totalFilamentMm) * 100)
        : 0,
      estimatedTimeS: round2(totals.estimatedTimeS),
      timeSharePct: totalTimeS > 0
        ? round2((totals.estimatedTimeS / totalTimeS) * 100)
        : 0,
      moveCount: totals.moveCount,
    });
  }

  // Build layerProfile (downsampled only when > maxProfileLayers).
  let peakTimeIdx = 0;
  let peakSupportIdx = -1;
  let peakSupportMm = 0;
  const supportIndices: number[] = [];
  const bridgeIndices: number[] = [];

  for (let idx = 0; idx < activeLayers.length; idx += 1) {
    const layer = activeLayers[idx];
    if (layer.estimatedTimeS > activeLayers[peakTimeIdx].estimatedTimeS) {
      peakTimeIdx = idx;
    }
    if (layer.hasSupport) {
      supportIndices.push(idx);
      if (layer.supportFilamentMm > peakSupportMm) {
        peakSupportMm = layer.supportFilamentMm;
        peakSupportIdx = idx;
      }
    }
    if (layer.hasBridge) {
      bridgeIndices.push(idx);
    }
  }

  const profileIndices = selectEvenlySpacedIndices(
    activeLayers.length,
    maxProfileLayers,
    [
      0,
      activeLayers.length - 1,
      peakTimeIdx,
      ...(peakSupportIdx >= 0 ? [peakSupportIdx] : []),
    ],
  );
  const layerProfile: GcodeLayerProfilePoint[] = profileIndices.map((idx) => {
    const layer = activeLayers[idx];
    return {
      index: idx + 1,
      zMm: round3(layer.zMm),
      heightMm: round3(layer.heightMm),
      filamentMm: round2(layer.filamentMm),
      estimatedTimeS: round2(layer.estimatedTimeS),
      supportFilamentMm: round2(layer.supportFilamentMm),
    };
  });

  // Select representative sample layers: endpoints, key support/bridge layers, evenly spaced.
  const pinnedSamples: number[] = [0, activeLayers.length - 1];
  if (bridgeIndices.length > 0) {
    pinnedSamples.push(bridgeIndices[0]);
    if (bridgeIndices.length > 1) {
      pinnedSamples.push(bridgeIndices[Math.floor(bridgeIndices.length / 2)]);
    }
  }
  if (supportIndices.length > 0) {
    pinnedSamples.push(supportIndices[0]);
    if (peakSupportIdx >= 0) pinnedSamples.push(peakSupportIdx);
    pinnedSamples.push(supportIndices[Math.floor(supportIndices.length / 2)]);
  }

  const sampleIndices = selectEvenlySpacedIndices(
    activeLayers.length,
    maxSampleLayers,
    pinnedSamples,
  );
  // Pass 2: re-read the G-code keeping polylines only for the sampled layers.
  const sampledRawIndices = new Set(
    sampleIndices.map((idx) => activeLayers[idx].rawIndex),
  );
  const sampledLayers =
    parseToolpath(gcode, (rawIndex) => sampledRawIndices.has(rawIndex))
      .layers;
  const sampleLayers: GcodeSampleLayer[] = sampleIndices.map((idx) => {
    const layer = activeLayers[idx];
    return {
      index: idx + 1,
      zMm: round3(layer.zMm),
      heightMm: round3(layer.heightMm),
      filamentMm: round2(layer.filamentMm),
      estimatedTimeS: round2(layer.estimatedTimeS),
      hasSupport: layer.hasSupport,
      hasBridge: layer.hasBridge,
      paths: decimateLayerPaths(
        sampledLayers[layer.rawIndex].polylines,
        simplifyToleranceMm,
        maxPointsPerLayer,
      ),
    };
  });

  const maxZMm = round3(Math.max(maxZ, activeLayers[activeLayers.length - 1].zMm));

  return {
    layerCount: activeLayers.length,
    maxZMm,
    boundingBoxMm: {
      minX: round2(minX),
      maxX: round2(maxX),
      minY: round2(minY),
      maxY: round2(maxY),
      minZ: round3(minZ),
      maxZ: maxZMm,
    },
    featureBreakdown,
    layerProfile,
    sampleLayers,
  };
}
