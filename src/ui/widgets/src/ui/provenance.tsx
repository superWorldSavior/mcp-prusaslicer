/** @jsxImportSource preact */

import type { FactView } from "../model/facts.ts";

/** Literal provenance as one small footer line per fact, rendered at the widest size only. */
export function ProvenanceFooter({ facts }: { readonly facts: readonly FactView[] }) {
  if (facts.length === 0) return null;
  return (
    <footer class="slicer-provenance">
      {facts.map((fact) => (
        <p key={fact.id} data-fact={fact.id}>
          <span>{fact.label}</span> <code>{fact.value}</code>
        </p>
      ))}
    </footer>
  );
}
