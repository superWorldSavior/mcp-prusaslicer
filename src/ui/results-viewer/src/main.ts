/// <reference lib="dom" />

import {
  renderStatusMessage,
  startPreactSurfaceApp,
  type SurfaceDisplayState,
} from "@mcpview/components/preact";
import { installMcpViewFonts } from "@mcpview/components/fonts";
import { SLICER_COMPONENT_REGISTRY } from "./components.tsx";
import { displayStateFromToolResult, type ResultView } from "./model.ts";

const STATUS_CLASS = "slicer-viewer-state";

const root = document.getElementById("root");
if (!root) throw new Error("The PrusaSlicer results viewer root is missing.");

function toSurfaceState(value: unknown): SurfaceDisplayState<ResultView> {
  const state = displayStateFromToolResult(value);
  switch (state.kind) {
    case "empty":
      return state;
    case "error":
      return state;
    case "result":
      return { kind: "result", result: state.view };
  }
}

installMcpViewFonts(root.ownerDocument);
void startPreactSurfaceApp<ResultView>({
  root,
  info: { name: "io.casys.mcp-prusaslicer.results", version: "0.6.0" },
  registry: SLICER_COMPONENT_REGISTRY,
  strict: true,
  surfaceClassName: "slicer-component-surface",
  statusClassName: STATUS_CLASS,
  loadingLabel: "Receiving a print estimate…",
  emptyLabel: "The slicer returned no result to display.",
  fromToolResult: toSurfaceState,
  onError: (error) => {
    console.error("[mcp-prusaslicer] Results projection failed", error);
  },
}).catch((error: unknown) => {
  root.replaceChildren(renderStatusMessage(
    error instanceof Error ? error.message : "The viewer could not start.",
    { className: STATUS_CLASS, title: "Slicer viewer unavailable", tone: "danger" },
  ));
  root.setAttribute("aria-busy", "false");
  console.error(error);
});
