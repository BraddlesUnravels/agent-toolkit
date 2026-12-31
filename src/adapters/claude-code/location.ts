import path from "node:path";

import type { RootRequest } from "../../contracts/types";
import {
  claudeCodeHome,
  codexHome,
  codexUserSkillsRoot,
  conflictingHomes,
  copilotHome,
} from "../harness-homes";

export function locateClaudeCodeRoot({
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
      root: path.join(repository, ".claude"),
      requiredDirectory: repository,
    };
  }

  return {
    root: claudeCodeHome(env, homeDirectory),
    conflictingRoots: conflictingHomes([
      () => copilotHome(env, homeDirectory),
      () => codexHome(env, homeDirectory),
      () => codexUserSkillsRoot(env, homeDirectory),
    ]),
  };
}
