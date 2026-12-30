import type { HarnessAdapter, RootRequest } from "../contracts/types";
import { physicalDirectory } from "../lifecycle/fs";
import { statOrNull } from "../shared/fs";

/**
 * Resolve the physical native root for the adapter's logical location.
 *
 * @param {ReturnType<typeof import("../adapters/index").resolveAdapter>} adapter
 * @param {{ scope: "user" | "project", repo?: string }} options
 * @param {{ env: Record<string, string | undefined>, homeDirectory: string }} environment
 */
export async function resolveTargetRoot(
  adapter: HarnessAdapter,
  options: Pick<RootRequest, "scope" | "repo">,
  environment: Pick<RootRequest, "env" | "homeDirectory">,
): Promise<string> {
  const { root, requiredDirectory } = adapter.locateRoot({
    scope: options.scope,
    repo: options.repo,
    ...environment,
  });

  if (
    requiredDirectory &&
    !(await statOrNull(requiredDirectory))?.isDirectory()
  ) {
    throw Error(`Repository directory does not exist: ${requiredDirectory}`);
  }

  return physicalDirectory(root);
}
