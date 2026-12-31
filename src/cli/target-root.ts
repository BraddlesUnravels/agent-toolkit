import type {
  HarnessAdapter,
  RootRequest,
  TargetLocation,
} from "../contracts/types";
import { physicalDirectory } from "../lifecycle/fs";
import { statOrNull } from "../shared/fs";

/**
 * Resolve every physical native root for the adapter's logical locations.
 *
 * @param {ReturnType<typeof import("../adapters/index").resolveAdapter>} adapter
 * @param {{ scope: "user" | "project", repo?: string }} options
 * @param {{ env: Record<string, string | undefined>, homeDirectory: string }} environment
 */
export async function resolveTargetRoots(
  adapter: HarnessAdapter,
  options: Pick<RootRequest, "scope" | "repo">,
  environment: Pick<RootRequest, "env" | "homeDirectory">,
): Promise<TargetLocation[]> {
  const locations = adapter.locateTargets({
    scope: options.scope,
    repo: options.repo,
    ...environment,
  });
  const resolved: TargetLocation[] = [];
  const ids = new Set<string>();
  const roots = new Map<string, string>();

  for (const location of locations) {
    if (ids.has(location.id)) {
      throw Error(`Adapter returned duplicate target ID: ${location.id}`);
    }
    ids.add(location.id);

    if (
      location.requiredDirectory &&
      !(await statOrNull(location.requiredDirectory))?.isDirectory()
    ) {
      throw Error(
        `Repository directory does not exist: ${location.requiredDirectory}`,
      );
    }

    const physicalRoot = await physicalDirectory(location.root);
    const rootKey = physicalRoot.toLowerCase();
    const existing = roots.get(rootKey);
    if (existing) {
      throw Error(
        `${adapter.id} target roots resolve to the same directory: ` +
          `${existing} and ${physicalRoot}`,
      );
    }
    roots.set(rootKey, physicalRoot);

    for (const conflictingRoot of location.conflictingRoots ?? []) {
      const physicalConflict = await physicalDirectory(conflictingRoot);
      if (physicalConflict.toLowerCase() === rootKey) {
        throw Error(
          `Harness user roots resolve to the same directory: ${physicalRoot}`,
        );
      }
    }

    resolved.push({
      id: location.id,
      root: physicalRoot,
      allowedPaths: [...location.allowedPaths],
      protectedPaths: [...(location.protectedPaths ?? [])],
    });
  }

  if (!resolved.length) throw Error(`${adapter.id} returned no target roots`);

  return resolved;
}

export async function resolveTargetRoot(
  adapter: HarnessAdapter,
  options: Pick<RootRequest, "scope" | "repo">,
  environment: Pick<RootRequest, "env" | "homeDirectory">,
): Promise<string> {
  const roots = await resolveTargetRoots(adapter, options, environment);
  if (roots.length !== 1) {
    throw Error(`${adapter.id} has multiple target roots`);
  }
  return roots[0].root;
}
