/** @jsxImportSource preact */

import { matchesArtifactFocus, sha256ForFact } from "../model/compose.ts";
import type { FactView } from "../model/facts.ts";
import type { SliceRun } from "../model/run.ts";
import type { ComposeBridge } from "./compose.tsx";

export interface ProvenanceFooterProps {
  readonly facts: readonly FactView[];
  readonly run?: SliceRun;
  readonly partName?: string;
  readonly compose?: ComposeBridge;
}

/** Literal provenance as one small footer line per fact, rendered at the widest size only. */
export function ProvenanceFooter(
  { facts, run, partName, compose }: ProvenanceFooterProps,
) {
  if (facts.length === 0) return null;
  return (
    <footer class="slicer-provenance">
      {facts.map((fact) => {
        const sha256 = run ? sha256ForFact(run, fact.id) : undefined;
        const focused = compose
          ? matchesArtifactFocus(compose.focus, fact.id, sha256)
          : false;
        if (compose && sha256) {
          return (
            <button
              key={fact.id}
              type="button"
              class="slicer-provenance-item"
              data-fact={fact.id}
              data-focused={String(focused)}
              aria-pressed={focused}
              onClick={() => {
                compose.setLocalFocus("artifact", sha256);
                compose.emit("artifact.selected", {
                  artifact: sha256,
                  id: fact.id,
                  label: fact.label,
                  ...(partName ? { part: partName } : {}),
                });
                if (fact.id === "stl" && partName) {
                  compose.emit("part.selected", { part: partName, id: partName });
                }
              }}
            >
              <span>{fact.label}</span> <code>{fact.value}</code>
            </button>
          );
        }
        return (
          <p key={fact.id} data-fact={fact.id} data-focused={String(focused)}>
            <span>{fact.label}</span> <code>{fact.value}</code>
          </p>
        );
      })}
    </footer>
  );
}
