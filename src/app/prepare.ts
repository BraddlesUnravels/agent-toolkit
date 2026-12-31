import type {
  CanonicalSource,
  RenderResult,
  TargetLocation,
  ToolkitIR,
} from "../contracts/types";
import { render } from "../adapters/index";
import { compileToolkit } from "../compiler/compile";
import { readCanonicalTree } from "../source/local";

/**
 * Compile an acquired canonical source and render it with the selected
 * adapter. Canonical compilation does not depend on the harness.

 */
export function renderSource(
  source: CanonicalSource,
  {
    harness,
    root,
    targetLocations,
    targetId,
  }: {
    harness: string;
    root?: string;
    targetLocations?: TargetLocation[];
    targetId?: string;
  },
): RenderResult {
  const ir = compileToolkit(source.files, { revision: source.revision });

  return render(ir, {
    harness,
    root,
    targetLocations,
    targetId: targetId ?? harness,
    sourceRevision: source.revision,
  });
}

/**
 * Read and compile a local canonical toolkit tree.

 */
export async function compileToolkitDirectory(
  directory: string,
  options: { revision?: string } = {},
): Promise<ToolkitIR> {
  return compileToolkit(await readCanonicalTree(directory), options);
}
