import type {
  Acknowledgement,
  ActivationRequirement,
  CompatibilityCoverage,
  CompatibilityDiagnostic,
  CompatibilityPhase,
  CompatibilityState,
  ComponentRef,
  ToolkitIR,
} from "../../contracts/types";
import { isClaudePathListRepresentable } from "./native";

function compatibility(
  reports: CompatibilityDiagnostic[],
  component: ComponentRef,
  feature: string,
  state: CompatibilityState,
  phase: CompatibilityPhase,
  {
    required = false,
    acknowledgement = "not-required",
    detail,
  }: {
    required?: boolean;
    acknowledgement?: Acknowledgement;
    detail: string;
  },
) {
  reports.push({
    component: { ...component },
    feature,
    state,
    phase,
    required,
    acknowledgement,
    detail,
  });
}

export function claudeCodeCompatibility(ir: ToolkitIR) {
  const reports: CompatibilityDiagnostic[] = [];

  for (const agent of ir.agents) {
    const component: ComponentRef = { kind: "agent", id: agent.id };
    const invocationSupported =
      agent.invocation.automatic && agent.invocation.explicit;

    compatibility(
      reports,
      component,
      "agent-definition",
      "translated",
      "render",
      {
        required: true,
        detail:
          "Claude agent metadata uses the canonical ID as native name and preserves the authored body.",
      },
    );
    const hasResources = agent.resources.length > 0;
    compatibility(
      reports,
      component,
      "supporting-resources",
      hasResources ? "unsupported" : "native",
      "render",
      {
        required: true,
        acknowledgement: "forbidden",
        detail: hasResources
          ? "Claude's native agent filename relocates the principal from its canonical directory, so supporting resource references cannot be preserved safely."
          : "This agent has no supporting resources requiring principal-relative resolution.",
      },
    );
    compatibility(reports, component, "tool-policy", "translated", "render", {
      required: true,
      detail:
        agent.tools.mode === "inherit"
          ? "The native tools field is omitted, inheriting tools available to subagents subject to Claude permissions."
          : "Neutral capabilities are expanded to documented Claude tool names; the list selects tools but is not a security sandbox.",
    });
    compatibility(
      reports,
      component,
      "invocation-policy",
      invocationSupported ? "translated" : "unsupported",
      "render",
      {
        required: true,
        acknowledgement: "forbidden",
        detail: invocationSupported
          ? "A discovered Claude agent is eligible for model delegation and explicit invocation."
          : "Claude agent files cannot independently disable automatic delegation or explicit invocation.",
      },
    );
    compatibility(
      reports,
      component,
      "instruction-inheritance",
      agent.instructions.inherit ? "native" : "unsupported",
      "render",
      {
        required: true,
        acknowledgement: "forbidden",
        detail: agent.instructions.inherit
          ? "Claude subagents inherit normal project and user instructions by default."
          : "Claude's omitClaudeMd setting does not faithfully prevent inherited instructions for every explicit or session-wide invocation mode.",
      },
    );
    compatibility(reports, component, "discovery", "unverified", "discover", {
      detail: "Filesystem output does not prove Claude Code agent discovery.",
    });
    compatibility(reports, component, "invocation", "unverified", "activate", {
      detail:
        "Explicit invocation is native; automatic delegation remains model- and task-dependent.",
    });
    compatibility(
      reports,
      component,
      "tool-enforcement",
      "unverified",
      "enforce",
      {
        detail:
          "Native agent tools select available tools, but Claude permissions still apply and execution tools are not read-only enforcement.",
      },
    );
  }

  for (const standard of ir.standards) {
    const component: ComponentRef = { kind: "standard", id: standard.id };
    const representable =
      standard.activation.kind === "global" ||
      isClaudePathListRepresentable(standard.activation.patterns);

    compatibility(
      reports,
      component,
      "standard-definition",
      "native",
      "render",
      {
        required: true,
        detail: "The authored standard body is preserved.",
      },
    );
    compatibility(
      reports,
      component,
      "path-activation",
      !representable
        ? "unsupported"
        : standard.activation.kind === "global"
          ? "native"
          : "translated",
      "render",
      {
        required: true,
        acknowledgement: "forbidden",
        detail: !representable
          ? "The canonical path list cannot be represented safely by Claude paths frontmatter."
          : standard.activation.kind === "global"
            ? "Global activation omits native paths frontmatter."
            : "Canonical path scope is emitted as ordered Claude paths frontmatter without converting it to unconditional loading.",
      },
    );
    const hasResources = standard.resources.length > 0;
    compatibility(
      reports,
      component,
      "supporting-resources",
      hasResources ? "unsupported" : "native",
      "render",
      {
        required: true,
        acknowledgement: "forbidden",
        detail: hasResources
          ? "Claude's native rule filename relocates the principal from its canonical directory, so supporting resource references cannot be preserved safely."
          : "This standard has no supporting resources requiring principal-relative resolution.",
      },
    );
    compatibility(reports, component, "discovery", "unverified", "discover", {
      detail: "Filesystem output does not prove Claude Code rule discovery.",
    });
    compatibility(reports, component, "activation", "unverified", "activate", {
      detail:
        "Actual prompt loading depends on Claude rule discovery and matching file interactions.",
    });
  }

  for (const skill of ir.skills) {
    const component: ComponentRef = { kind: "skill", id: skill.name };
    compatibility(reports, component, "skill-definition", "native", "render", {
      required: true,
      detail:
        "Skill principal and supporting resources are copied byte-for-byte.",
    });
    compatibility(reports, component, "discovery", "unverified", "discover", {
      detail: "Filesystem output does not prove Claude Code skill discovery.",
    });
    compatibility(reports, component, "selection", "unverified", "activate", {
      detail:
        "Explicit skill invocation is native; model selection remains context-dependent.",
    });
  }

  return reports;
}

export function claudeCodeCoverage(ir: ToolkitIR): CompatibilityCoverage[] {
  return claudeCodeCompatibility(ir)
    .map((report) => ({
      component: { ...report.component },
      feature: report.feature,
      phase: report.phase,
      required: report.required,
      acknowledgement: report.acknowledgement,
    }))
    .reduce<CompatibilityCoverage[]>((coverage, entry) => {
      const existing = coverage.find(
        (item) =>
          item.component.kind === entry.component.kind &&
          item.component.id === entry.component.id,
      );
      const feature = {
        feature: entry.feature,
        phase: entry.phase,
        required: entry.required,
        acknowledgement: entry.acknowledgement,
      };

      if (existing) existing.features.push(feature);
      else coverage.push({ component: entry.component, features: [feature] });

      return coverage;
    }, []);
}

export function claudeCodeActivationRequirements(
  ir: ToolkitIR,
): ActivationRequirement[] {
  return [
    ...ir.agents.map((agent) => ({
      component: { kind: "agent" as const, id: agent.id },
      requirement: "discovery" as const,
      detail:
        "Start a fresh Claude Code session and inspect its agent discovery.",
    })),
    ...ir.agents.map((agent) => ({
      component: { kind: "agent" as const, id: agent.id },
      requirement: "activation" as const,
      detail:
        "Invoke the agent explicitly and observe relevant automatic delegation separately.",
    })),
    ...ir.standards.map((standard) => ({
      component: { kind: "standard" as const, id: standard.id },
      requirement: "activation" as const,
      detail:
        standard.activation.kind === "global"
          ? "A fresh session must discover the unconditional rule."
          : "A file operation must match the emitted Claude paths metadata; use a nonmatching control.",
    })),
    ...ir.skills.map((skill) => ({
      component: { kind: "skill" as const, id: skill.name },
      requirement: "activation" as const,
      detail:
        "Invoke the skill explicitly and separately observe model selection for a relevant task.",
    })),
  ];
}
