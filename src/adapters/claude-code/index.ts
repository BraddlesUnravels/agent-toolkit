import type {
  HarnessAdapter,
  RenderContext,
  RenderResult,
  ToolkitIR,
} from "../../contracts/types";
import { isRecord } from "../../shared/util";
import {
  claudeCodeActivationRequirements,
  claudeCodeCompatibility,
  claudeCodeCoverage,
} from "./compatibility";
import { locateClaudeCodeRoot } from "./location";
import {
  addRenderedFile,
  renderClaudeCodeAgent,
  renderClaudeCodeStandard,
} from "./native";

export const CLAUDE_CODE_ALLOWED_PATHS = ["agents/", "rules/", "skills/"];

export function renderClaudeCode(
  ir: ToolkitIR,
  context: RenderContext = {},
): RenderResult {
  if (!isRecord(ir) || (ir as { version: unknown }).version !== 1) {
    throw Error("Claude Code adapter requires ToolkitIR v1");
  }

  const files = new Map<string, Buffer>();
  const resources = new Set<string>();

  for (const agent of ir.agents) {
    addRenderedFile(
      files,
      `agents/${agent.id}.md`,
      renderClaudeCodeAgent(agent),
    );

    for (const resource of agent.resources) {
      const name = `agents/${agent.id}/${resource.path}`;
      addRenderedFile(files, name, resource.bytes);
      resources.add(name);
    }
  }

  for (const standard of ir.standards) {
    addRenderedFile(
      files,
      `rules/agent-toolkit/${standard.id}.md`,
      renderClaudeCodeStandard(standard),
    );

    for (const resource of standard.resources) {
      const name = `rules/agent-toolkit/${standard.id}.resources/${resource.path}`;
      addRenderedFile(files, name, resource.bytes);
      resources.add(name);
    }
  }

  for (const skill of ir.skills) {
    const root = `skills/${skill.name}`;
    addRenderedFile(files, `${root}/SKILL.md`, skill.principal);

    for (const resource of skill.resources) {
      const name = `${root}/${resource.path}`;
      addRenderedFile(files, name, resource.bytes);
      resources.add(name);
    }
  }

  const location = context.targetLocations?.[0];

  return {
    harness: "claude-code",
    targets: [
      {
        id: location?.id ?? context.targetId ?? "claude-code",
        root: location?.root ?? context.root ?? ".",
        allowedPaths: [
          ...(location?.allowedPaths ??
            context.allowedPaths ??
            CLAUDE_CODE_ALLOWED_PATHS),
        ],
        files,
        resources,
        protectedPaths: [
          ...(location?.protectedPaths ?? context.protectedPaths ?? []),
        ],
        identityClaims: [
          {
            directory: "agents/",
            field: "name",
            extensions: [".md"],
            values: ir.agents.map((agent) => agent.id),
          },
        ],
      },
    ],
    coverage: claudeCodeCoverage(ir),
    activationRequirements: claudeCodeActivationRequirements(ir),
    compatibility: claudeCodeCompatibility(ir),
  };
}

export const claudeCodeAdapter: HarnessAdapter = {
  id: "claude-code",
  allowedPaths: CLAUDE_CODE_ALLOWED_PATHS,
  locateTargets: (request) => [
    {
      id: "claude-code",
      allowedPaths: CLAUDE_CODE_ALLOWED_PATHS,
      ...locateClaudeCodeRoot(request),
    },
  ],
  render: renderClaudeCode,
};
