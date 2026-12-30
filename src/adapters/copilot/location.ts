import path from "node:path";
import type { RootRequest } from "../../contracts/types";

/**
 * Pure Copilot root selection. The caller resolves physical paths and checks
 * the filesystem.
 *
 * @param {{
 *   scope: "user" | "project",
 *   repo?: string,
 *   env: Record<string, string | undefined>,
 *   homeDirectory: string
 * }} request
 * @returns {{ root: string, requiredDirectory?: string }}
 */
export function locateCopilotRoot({
  scope,
  repo,
  env,
  homeDirectory,
}: RootRequest): { root: string; requiredDirectory?: string } {
  if (scope === "project") {
    const repository = path.resolve(repo ?? "");

    return {
      root: path.join(repository, ".github"),
      requiredDirectory: repository,
    };
  }

  const home = env.COPILOT_HOME || path.join(homeDirectory, ".copilot");

  if (!path.isAbsolute(home)) {
    throw Error("COPILOT_HOME must be an absolute path");
  }

  return { root: home };
}
