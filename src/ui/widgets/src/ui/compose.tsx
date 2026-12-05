/** @jsxImportSource preact */

import { Component, type ComponentChildren } from "preact";
import {
  applyComposeFocusEvent,
  buildComposeEventMessage,
  type ComposeFocusKind,
  type ComposeFocusState,
  EMPTY_COMPOSE_FOCUS,
  parseComposeFocusMessage,
} from "../model/compose.ts";

let nextEventId = 1;

/** Emit a generic `@mcpview/compose` `ui/compose/event` message to the parent host. */
export function emitComposeEvent(
  event: string,
  data: Record<string, unknown>,
): void {
  globalThis.parent?.postMessage(
    buildComposeEventMessage(`slicer-ev-${nextEventId++}`, event, data),
    "*",
  );
}

export interface ComposeBridge {
  readonly focus: ComposeFocusState;
  readonly emit: (event: string, data: Record<string, unknown>) => void;
  readonly setLocalFocus: (kind: ComposeFocusKind, target: string | null) => void;
  readonly clearFocus: () => void;
}

interface ComposeSyncProps {
  readonly children: (bridge: ComposeBridge) => ComponentChildren;
}

interface ComposeSyncState {
  readonly focus: ComposeFocusState;
}

/**
 * Listens for incoming `@mcpview/compose` `ui/compose/event` focus actions
 * (`part.focus`, `requirement.focus`, `artifact.focus`) and exposes an outgoing
 * event emitter plus local focus state to child widget components.
 */
export class ComposeSync extends Component<ComposeSyncProps, ComposeSyncState> {
  override state: ComposeSyncState = { focus: EMPTY_COMPOSE_FOCUS };

  private readonly onMessage = (ev: MessageEvent) => {
    const parsed = parseComposeFocusMessage(ev.data);
    if (!parsed) return;
    this.setState((prev) => ({
      focus: applyComposeFocusEvent(prev.focus, parsed),
    }));
  };

  override componentDidMount() {
    globalThis.addEventListener("message", this.onMessage);
  }

  override componentWillUnmount() {
    globalThis.removeEventListener("message", this.onMessage);
  }

  private readonly setLocalFocus = (
    kind: ComposeFocusKind,
    target: string | null,
  ) => {
    this.setState((prev) => ({
      focus: applyComposeFocusEvent(prev.focus, { kind, target }),
    }));
  };

  private readonly clearFocus = () => {
    this.setState({ focus: EMPTY_COMPOSE_FOCUS });
  };

  override render() {
    return this.props.children({
      focus: this.state.focus,
      emit: emitComposeEvent,
      setLocalFocus: this.setLocalFocus,
      clearFocus: this.clearFocus,
    });
  }
}

const FOCUS_LABELS: Readonly<Record<ComposeFocusKind, string>> = {
  part: "Part",
  requirement: "Requirement",
  artifact: "Artifact",
};

function formatTarget(target: string): string {
  const clean = target.replace(/^sha256:/i, "");
  if (/^[0-9a-f]{24,}$/i.test(clean)) return `sha256:${clean.slice(0, 10)}`;
  return target;
}

/** Compact, non-intrusive focus banner displayed when a compose focus target is active. */
export function ComposeFocusBanner(
  { focus, onClear }: {
    readonly focus: ComposeFocusState;
    readonly onClear: () => void;
  },
) {
  if (!focus.active) return null;
  return (
    <div
      class="slicer-focus-banner"
      role="status"
      aria-live="polite"
      data-focus-kind={focus.active.kind}
    >
      <span class="slicer-focus-kind">{FOCUS_LABELS[focus.active.kind]}</span>
      <code class="slicer-focus-target" title={focus.active.target}>
        {formatTarget(focus.active.target)}
      </code>
      <button
        type="button"
        class="slicer-focus-clear"
        aria-label="Clear focus"
        title="Clear focus"
        onClick={onClear}
      >
        ×
      </button>
    </div>
  );
}
