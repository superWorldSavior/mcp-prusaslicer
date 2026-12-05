/**
 * Pure `@mcpview/compose` `ui/compose/event` protocol helpers and focus matching.
 *
 * No Preact or `@mcpview` import here: this file is type-checked and tested with the
 * repository's root Deno config, matching the rest of `src/ui/widgets/src/model/`.
 *
 * @module
 */

import { baseName, type SliceRun } from "./run.ts";

export type ComposeFocusKind = "part" | "requirement" | "artifact";

export interface ComposeFocusTarget {
  readonly kind: ComposeFocusKind;
  readonly target: string;
}

export interface ComposeFocusState {
  readonly focusedPart: string | null;
  readonly focusedRequirement: string | null;
  readonly focusedArtifact: string | null;
  readonly active: ComposeFocusTarget | null;
}

export const EMPTY_COMPOSE_FOCUS: ComposeFocusState = {
  focusedPart: null,
  focusedRequirement: null,
  focusedArtifact: null,
  active: null,
};

export interface ComposeOutgoingMessage {
  readonly jsonrpc: "2.0";
  readonly id: string;
  readonly method: "ui/compose/event";
  readonly params: {
    readonly event: string;
    readonly data: Record<string, unknown>;
  };
}

export interface ParsedComposeFocusEvent {
  readonly kind: ComposeFocusKind;
  readonly target: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function firstNonEmptyString(...values: readonly unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed.length > 0) return trimmed;
    }
  }
  return null;
}

/** Build a JSON-RPC 2.0 `ui/compose/event` notification/request payload. */
export function buildComposeEventMessage(
  id: string,
  event: string,
  data: Record<string, unknown>,
): ComposeOutgoingMessage {
  return {
    jsonrpc: "2.0",
    id,
    method: "ui/compose/event",
    params: { event, data },
  };
}

/**
 * Parse an incoming JSON-RPC 2.0 `ui/compose/event` message for focus actions
 * (`part.focus`, `requirement.focus`, `artifact.focus`).
 * Returns `null` for unrelated messages.
 */
export function parseComposeFocusMessage(
  message: unknown,
): ParsedComposeFocusEvent | null {
  if (!isRecord(message) || message.jsonrpc !== "2.0") return null;
  if (message.method !== "ui/compose/event" || !isRecord(message.params)) return null;
  const action = firstNonEmptyString(message.params.action, message.params.event) ?? "";
  const payload = isRecord(message.params.data) ? message.params.data : {};

  if (action === "part.focus") {
    return {
      kind: "part",
      target: firstNonEmptyString(payload.part, payload.id, payload.artifact),
    };
  }
  if (action === "artifact.focus") {
    return {
      kind: "artifact",
      target: firstNonEmptyString(
        payload.artifact,
        payload.sha256,
        payload.id,
        payload.part,
      ),
    };
  }
  if (action === "requirement.focus") {
    return {
      kind: "requirement",
      target: firstNonEmptyString(
        payload.requirement,
        payload.id,
        payload.parameter,
      ),
    };
  }
  return null;
}

/** Apply a parsed incoming focus event to the current focus state. */
export function applyComposeFocusEvent(
  state: ComposeFocusState,
  event: ParsedComposeFocusEvent,
): ComposeFocusState {
  const next: ComposeFocusState = event.kind === "part"
    ? {
      ...state,
      focusedPart: event.target,
      active: event.target
        ? { kind: "part", target: event.target }
        : state.active?.kind === "part"
        ? null
        : state.active,
    }
    : event.kind === "artifact"
    ? {
      ...state,
      focusedArtifact: event.target,
      active: event.target
        ? { kind: "artifact", target: event.target }
        : state.active?.kind === "artifact"
        ? null
        : state.active,
    }
    : {
      ...state,
      focusedRequirement: event.target,
      active: event.target
        ? { kind: "requirement", target: event.target }
        : state.active?.kind === "requirement"
        ? null
        : state.active,
    };
  return next;
}

/** Derive the display part name for a `SliceRun`. */
export function partNameForRun(run: SliceRun): string {
  return run.stl === undefined ? "FFF slice" : baseName(run.stl.sourcePath);
}

/** Strip extension for loose part-name matching (e.g. `cube_20mm.stl` ↔ `cube_20mm`). */
function stripExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

/** Check whether a focused part target matches this run's part name. */
export function matchesPartFocus(
  focus: ComposeFocusState,
  partName: string,
): boolean {
  if (!focus.focusedPart) return false;
  const target = normalize(focus.focusedPart);
  const part = normalize(partName);
  const stem = normalize(stripExtension(partName));
  return target === part || target === stem || target.startsWith(`${part}:`) ||
    target.startsWith(`${stem}:`);
}

/**
 * Check whether a focused requirement or part target matches an item identifier
 * (such as a reading id `print-time`/`mass`/`length`/`volume` or a config key `layer_height`).
 */
export function matchesItemFocus(
  focus: ComposeFocusState,
  itemId: string,
  partName: string,
  extraAliases: readonly string[] = [],
): boolean {
  const candidates = [focus.focusedRequirement, focus.focusedPart].filter(
    (value): value is string => value !== null,
  );
  if (candidates.length === 0) return false;
  const id = normalize(itemId);
  const part = normalize(partName);
  const stem = normalize(stripExtension(partName));
  const aliases = new Set<string>([
    id,
    `${id}:${part}`,
    `${id}:${stem}`,
    `${part}:${id}`,
    `${stem}:${id}`,
    ...extraAliases.map(normalize),
  ]);
  return candidates.some((candidate) => aliases.has(normalize(candidate)));
}

/** Check whether a focused artifact target matches a provenance fact or SHA-256 hash. */
export function matchesArtifactFocus(
  focus: ComposeFocusState,
  factId: string,
  sha256: string | undefined,
): boolean {
  const target = focus.focusedArtifact ?? focus.focusedPart;
  if (!target) return false;
  const norm = normalize(target).replace(/^sha256:/, "");
  if (norm === normalize(factId)) return true;
  if (!sha256) return false;
  const fullSha = normalize(sha256);
  return norm.length >= 6 && (fullSha === norm || fullSha.startsWith(norm));
}

/** Resolve the SHA-256 hash associated with a provenance fact id, if any. */
export function sha256ForFact(run: SliceRun, factId: string): string | undefined {
  switch (factId) {
    case "gcode":
      return run.gcodeSha256;
    case "stl":
      return run.stl?.sha256;
    case "profile":
      return run.profile?.sha256;
    case "config":
      return run.effectiveConfigSha256;
    default:
      return undefined;
  }
}

/**
 * Match a compose focus target against a G-code extrusion feature category
 * (e.g. `support`, `feature:support`, `feature:support:bracket.stl`).
 */
export function matchesFeatureFocus(
  focus: ComposeFocusState,
  category: string,
  partName: string,
  label?: string,
): boolean {
  const aliases = [
    `feature:${category}`,
    `feature:${category}:${partName}`,
    ...(label ? [label] : []),
  ];
  return matchesItemFocus(focus, category, partName, aliases);
}

/**
 * Extract a 1-based layer number from an active compose focus target
 * (e.g. `layer:42`, `layer:42:bracket.stl`, `bracket.stl:layer:42`), or `null`.
 */
export function focusedLayerIndex(focus: ComposeFocusState): number | null {
  const candidates = [focus.focusedRequirement, focus.focusedPart].filter(
    (value): value is string => value !== null,
  );
  for (const candidate of candidates) {
    const match = candidate.match(/(?:^|:)layer[:_-](\d+)(?:$|:)/i);
    if (match) {
      const idx = Number.parseInt(match[1], 10);
      if (Number.isSafeInteger(idx) && idx >= 1) return idx;
    }
  }
  return null;
}
