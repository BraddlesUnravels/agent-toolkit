import type {
  HarnessAdapter,
  RenderContext,
  RenderResult,
  ToolkitIR,
} from "../../contracts/types";
import { locateCopilotRoot } from "./location";
import { isRecord } from "../../shared/util";
import {
  copilotActivationRequirements,
  copilotCompatibility,
  copilotCoverage,
} from "./compatibility";
import {
  addRenderedFile,
  renderCopilotAgent,
  renderCopilotStandard,
} from "./native";

export const COPILOT_ALLOWED_PATHS = ["agents/", "skills/", "instructions/"];

/**
 * Render validated Toolkit IR as native GitHub Copilot CLI files.
 * This adapter is pure: it performs no I/O and never parses canonical metadata.

 */
export function renderCopilot(
  ir: ToolkitIR,
  context: RenderContext = {},
): RenderResult & { files: Map<string, Buffer>; diagnostics: string[] } {
  if (!isRecord(ir) || (ir as { version: unknown }).version !== 1) {
    throw Error("Copilot adapter requires ToolkitIR v1");
  }

  const files = new Map<string, Buffer>();
  const resources = new Set<string>();

  for (const agent of ir.agents) {
    addRenderedFile(
      files,
      `agents/${agent.id}.agent.md`,
      renderCopilotAgent(agent),
    );

    for (const resource of agent.resources) {
      addRenderedFile(
        files,
        `agents/${agent.id}/${resource.path}`,
        resource.bytes,
      );
      resources.add(`agents/${agent.id}/${resource.path}`);
    }
  }

  for (const standard of ir.standards) {
    const prefix =
      standard.category === undefined
        ? "instructions"
        : `instructions/${standard.category}`;

    addRenderedFile(
      files,
      `${prefix}/${standard.id}.instructions.md`,
      renderCopilotStandard(standard),
    );

    for (const resource of standard.resources) {
      addRenderedFile(
        files,
        `${prefix}/${standard.id}/${resource.path}`,
        resource.bytes,
      );
      resources.add(`${prefix}/${standard.id}/${resource.path}`);
    }
  }

  for (const skill of ir.skills) {
    const root = `skills/${skill.name}`;
    addRenderedFile(files, `${root}/SKILL.md`, skill.principal);

    for (const resource of skill.resources) {
      addRenderedFile(files, `${root}/${resource.path}`, resource.bytes);
      resources.add(`${root}/${resource.path}`);
    }
  }

  const compatibility = copilotCompatibility(ir);
  const location = context.targetLocations?.[0];
  const targets = [
    {
      id: location?.id ?? context.targetId ?? "copilot",
      root: location?.root ?? context.root ?? ".",
      allowedPaths: [
        ...(location?.allowedPaths ??
          context.allowedPaths ??
          COPILOT_ALLOWED_PATHS),
      ],
      files,
      resources,
      protectedPaths: [
        ...(location?.protectedPaths ?? context.protectedPaths ?? []),
      ],
    },
  ];

  return {
    harness: "copilot",
    targets,
    coverage: copilotCoverage(ir),
    activationRequirements: copilotActivationRequirements(ir),
    compatibility,
    files,
    diagnostics: [],
  };
}

/** Built-in adapter descriptor consumed by the harness registry. */
export const copilotAdapter: HarnessAdapter = {
  id: "copilot",
  allowedPaths: COPILOT_ALLOWED_PATHS,
  locateTargets: (request) => [
    {
      id: "copilot",
      allowedPaths: COPILOT_ALLOWED_PATHS,
      ...locateCopilotRoot(request),
    },
  ],
  render: renderCopilot,
};
