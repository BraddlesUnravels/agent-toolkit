import path from "node:path";

import type { RootRequest } from "../contracts/types";

type Environment = RootRequest["env"];

function configuredHome(
  value: string | undefined,
  fallback: string,
  variable: string,
) {
  const root = value || fallback;

  if (!path.isAbsolute(root)) {
    throw Error(`${variable} must be an absolute path`);
  }

  return root;
}

export function copilotHome(env: Environment, homeDirectory: string) {
  return configuredHome(
    env.COPILOT_HOME,
    path.join(homeDirectory, ".copilot"),
    "COPILOT_HOME",
  );
}

export function claudeCodeHome(env: Environment, homeDirectory: string) {
  return configuredHome(
    env.CLAUDE_CONFIG_DIR,
    path.join(homeDirectory, ".claude"),
    "CLAUDE_CONFIG_DIR",
  );
}

export function codexHome(env: Environment, homeDirectory: string) {
  return configuredHome(
    env.CODEX_HOME,
    path.join(homeDirectory, ".codex"),
    "CODEX_HOME",
  );
}

export function codexUserSkillsRoot(_env: Environment, homeDirectory: string) {
  return path.join(homeDirectory, ".agents");
}

export function conflictingHomes(resolvers: Array<() => string>): string[] {
  const roots: string[] = [];

  for (const resolve of resolvers) {
    try {
      roots.push(resolve());
    } catch {
      // Invalid roots are reported when their own harness is selected.
    }
  }

  return roots;
}
