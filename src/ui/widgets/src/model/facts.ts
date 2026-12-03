/**
 * Literal provenance facts, shown by the widgets at their widest size only.
 *
 * @module
 */

import type { ArtifactRun } from "./run.ts";
import { baseName } from "./run.ts";

/** One literal provenance fact. */
export interface FactView {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}

export function artifactFact(
  id: string,
  label: string,
  artifact: ArtifactRun | undefined,
) {
  return artifact === undefined ? [] : [
    {
      id,
      label,
      value: `${baseName(artifact.sourcePath)} · sha256:${artifact.sha256}`,
    } satisfies FactView,
  ];
}

export function hashFact(id: string, label: string, sha256: string | undefined) {
  return sha256 === undefined
    ? []
    : [{ id, label, value: `sha256:${sha256}` } satisfies FactView];
}
