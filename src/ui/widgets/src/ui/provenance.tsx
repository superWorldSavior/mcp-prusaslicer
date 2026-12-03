/** @jsxImportSource preact */

import { KeyValueList } from "@mcpview/components/preact/components";
import type { FactView } from "../model/facts.ts";

/** Literal provenance, rendered by the widgets at their widest size only. */
export function ProvenanceFooter({ facts }: { readonly facts: readonly FactView[] }) {
  if (facts.length === 0) return null;
  return (
    <div class="slicer-provenance">
      <KeyValueList layout="facts" items={[...facts]} />
    </div>
  );
}
