import path from "node:path";

import type { RootRequest } from "../../contracts/types";

export const CODEX_AGENT_ALLOWED_PATHS = ["agents/", "agent-toolkit/"];
export const CODEX_SKILL_ALLOWED_PATHS = ["skills/"];

function codexHome(env: RootRequest["env"], homeDirectory: string) {
  const root = env.CODEX_HOME || path.join(homeDirectory, ".codex");

  if (!path.isAbsolute(root)) {
    throw Error("CODEX_HOME must be an absolute path");
  }

  return root;
}

export function locateCodexTargets({
  scope,
  repo,
  env,
  homeDirectory,
}: RootRequest) {
  const repository = path.resolve(repo ?? "");
  const codexRoot =
    scope === "project"
      ? path.join(repository, ".codex")
      : codexHome(env, homeDirectory);
  const skillsRoot =
    scope === "project"
      ? path.join(repository, ".agents")
      : path.join(homeDirectory, ".agents");
  const configuredCopilotRoot =
    scope === "user"
      ? (env.COPILOT_HOME ?? path.join(homeDirectory, ".copilot"))
      : undefined;
  const conflictingRoots =
    configuredCopilotRoot && path.isAbsolute(configuredCopilotRoot)
      ? [configuredCopilotRoot]
      : [];
  const requiredDirectory = scope === "project" ? repository : undefined;

  return [
    {
      id: "codex-skills",
      root: skillsRoot,
      allowedPaths: CODEX_SKILL_ALLOWED_PATHS,
      requiredDirectory,
      conflictingRoots,
    },
    {
      id: "codex-home",
      root: codexRoot,
      allowedPaths: CODEX_AGENT_ALLOWED_PATHS,
      protectedPaths: [
        "AGENTS.md",
        "AGENTS.override.md",
        "config.toml",
        "rules",
      ],
      requiredDirectory,
      conflictingRoots,
    },
  ];
}
