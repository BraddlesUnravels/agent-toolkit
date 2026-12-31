import path from "node:path";
import type { RootRequest } from "../../contracts/types";
import {
  claudeCodeHome,
  codexHome,
  codexUserSkillsRoot,
  conflictingHomes,
  copilotHome,
} from "../harness-homes";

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
}: RootRequest): {
  root: string;
  requiredDirectory?: string;
  conflictingRoots?: string[];
} {
  if (scope === "project") {
    const repository = path.resolve(repo ?? "");

    return {
      root: path.join(repository, ".github"),
      requiredDirectory: repository,
    };
  }

  return {
    root: copilotHome(env, homeDirectory),
    conflictingRoots: conflictingHomes([
      () => claudeCodeHome(env, homeDirectory),
      () => codexHome(env, homeDirectory),
      () => codexUserSkillsRoot(env, homeDirectory),
    ]),
  };
}
