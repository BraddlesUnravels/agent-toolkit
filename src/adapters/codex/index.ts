import type {
  HarnessAdapter,
  RenderContext,
  RenderResult,
  TargetLocation,
  ToolkitIR,
} from "../../contracts/types";
import { isRecord } from "../../shared/util";
import {
  codexActivationRequirements,
  codexCompatibility,
  codexCoverage,
} from "./compatibility";
import {
  CODEX_AGENT_ALLOWED_PATHS,
  CODEX_SKILL_ALLOWED_PATHS,
  locateCodexTargets,
} from "./location";
import {
  addRenderedFile,
  renderCodexAgent,
  renderCodexStandardsIndex,
} from "./native";

export const CODEX_ALLOWED_PATHS = [
  ...CODEX_AGENT_ALLOWED_PATHS,
  ...CODEX_SKILL_ALLOWED_PATHS,
];

function location(
  context: RenderContext,
  id: string,
  fallback: TargetLocation,
) {
  if (!context.targetLocations) return fallback;

  const found = context.targetLocations.find((target) => target.id === id);
  if (!found) throw Error(`Missing Codex target location: ${id}`);
  return found;
}

export function renderCodex(
  ir: ToolkitIR,
  context: RenderContext = {},
): RenderResult & { diagnostics: string[] } {
  if (!isRecord(ir) || (ir as { version: unknown }).version !== 1) {
    throw Error("Codex adapter requires ToolkitIR v1");
  }

  const skillsLocation = location(context, "codex-skills", {
    id: "codex-skills",
    root: ".agents",
    allowedPaths: CODEX_SKILL_ALLOWED_PATHS,
  });
  const homeLocation = location(context, "codex-home", {
    id: "codex-home",
    root: ".codex",
    allowedPaths: CODEX_AGENT_ALLOWED_PATHS,
  });
  const skillFiles = new Map<string, Buffer>();
  const skillResources = new Set<string>();
  const homeFiles = new Map<string, Buffer>();
  const homeResources = new Set<string>();

  for (const agent of ir.agents) {
    addRenderedFile(
      homeFiles,
      `agents/${agent.id}.toml`,
      renderCodexAgent(agent),
    );

    for (const resource of agent.resources) {
      const name = `agents/${agent.id}.resources/${resource.path}`;
      addRenderedFile(homeFiles, name, resource.bytes);
      homeResources.add(name);
    }
  }

  for (const standard of ir.standards) {
    const root = `agent-toolkit/standards/${standard.id}`;
    const principal = `${root}/REFERENCE.md`;
    addRenderedFile(homeFiles, principal, standard.body);

    for (const resource of standard.resources) {
      const name = `${root}/${resource.path}`;
      addRenderedFile(homeFiles, name, resource.bytes);
      homeResources.add(name);
    }
  }

  addRenderedFile(
    homeFiles,
    "agent-toolkit/INDEX.md",
    renderCodexStandardsIndex(ir.standards),
  );

  for (const skill of ir.skills) {
    const root = `skills/${skill.name}`;
    addRenderedFile(skillFiles, `${root}/SKILL.md`, skill.principal);

    for (const resource of skill.resources) {
      const name = `${root}/${resource.path}`;
      addRenderedFile(skillFiles, name, resource.bytes);
      skillResources.add(name);
    }
  }

  return {
    harness: "codex",
    targets: [
      {
        id: "codex-skills",
        root: skillsLocation.root,
        allowedPaths: [...skillsLocation.allowedPaths],
        files: skillFiles,
        resources: skillResources,
        protectedPaths: [...(skillsLocation.protectedPaths ?? [])],
      },
      {
        id: "codex-home",
        root: homeLocation.root,
        allowedPaths: [...homeLocation.allowedPaths],
        files: homeFiles,
        resources: homeResources,
        protectedPaths: [...(homeLocation.protectedPaths ?? [])],
        identityClaims: [
          {
            directory: "agents/",
            field: "name",
            format: "toml",
            extensions: [".toml"],
            values: ir.agents.map((agent) => agent.id),
          },
        ],
      },
    ],
    coverage: codexCoverage(ir),
    activationRequirements: codexActivationRequirements(ir),
    compatibility: codexCompatibility(ir),
    diagnostics: [
      "Codex standard files are references only. Opt in manually from an AGENTS.md you own; this installer does not create or modify AGENTS.md.",
    ],
  };
}

export const codexAdapter: HarnessAdapter = {
  id: "codex",
  allowedPaths: CODEX_ALLOWED_PATHS,
  locateTargets: locateCodexTargets,
  render: renderCodex,
};
