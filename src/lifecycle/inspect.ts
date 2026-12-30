import type { RenderTarget } from "../contracts/types";
import { installedHash } from "./fs";

/**
 * Observe the SHA-256 of each managed path (null when absent).

 */
export async function observeHashes(
  target: Pick<RenderTarget, "root" | "allowedPaths">,
  names: Iterable<string>,
): Promise<Map<string, string | null>> {
  const observed = new Map<string, string | null>();

  for (const name of names) {
    observed.set(name, await installedHash(target, name));
  }

  return observed;
}
