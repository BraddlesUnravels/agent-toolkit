import path from "node:path";

import type { RootRequest } from "../../contracts/types";
import {
  claudeCodeHome,
  codexHome,
  codexUserSkillsRoot,
  conflictingHomes,
  copilotHome,
} from "../harness-homes";

export const CODEX_AGENT_ALLOWED_PATHS = ["agents/", "agent-toolkit/"];
export const CODEX_SKILL_ALLOWED_PATHS = ["skills/"];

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
      : codexUserSkillsRoot(env, homeDirectory);
  const conflictingRoots =
    scope === "user"
      ? conflictingHomes([
          () => copilotHome(env, homeDirectory),
          () => claudeCodeHome(env, homeDirectory),
        ])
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
