import path from "node:path";

import type { RootRequest } from "../../contracts/types";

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

  const root = env.CLAUDE_CONFIG_DIR || path.join(homeDirectory, ".claude");

  if (!path.isAbsolute(root)) {
    throw Error("CLAUDE_CONFIG_DIR must be an absolute path");
  }

  const copilotRoot = env.COPILOT_HOME ?? path.join(homeDirectory, ".copilot");

  return {
    root,
    conflictingRoots: path.isAbsolute(copilotRoot) ? [copilotRoot] : [],
  };
}
