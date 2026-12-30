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

export function compatibility(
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

export function copilotCompatibility(ir: ToolkitIR) {
  const reports: CompatibilityDiagnostic[] = [];

  for (const agent of ir.agents) {
    const component: ComponentRef = { kind: "agent", id: agent.id };
    compatibility(
      reports,
      component,
      "agent-definition",
      "translated",
      "render",
      { required: true, detail: "Native Copilot agent metadata and body." },
    );
    compatibility(reports, component, "tool-policy", "translated", "render", {
      required: true,
      detail:
        agent.tools.mode === "inherit"
          ? "No tools list is emitted; strict-tools-list false keeps inherited " +
            "session tools available subject to Copilot permissions."
          : "Neutral capabilities become Copilot aliases. strict-tools-list " +
            "limits delegated subagents but is not a directly selected " +
            "session sandbox.",
    });
    compatibility(
      reports,
      component,
      "invocation-policy",
      "translated",
      "render",
      {
        required: true,
        detail:
          "Model invocation and user selection are represented by " +
          "disable-model-invocation and user-invocable metadata.",
      },
    );
    compatibility(
      reports,
      component,
      "instruction-inheritance",
      "translated",
      "render",
      {
        required: true,
        detail:
          "include-custom-instructions governs delegated subagents; a " +
          "directly selected session follows normal custom-instruction rules.",
      },
    );
    compatibility(reports, component, "discovery", "unverified", "discover", {
      detail: "Filesystem output does not prove Copilot discovery.",
    });
    compatibility(reports, component, "invocation", "unverified", "activate", {
      detail:
        "Explicit selection is a native interaction; automatic selection " +
        "remains model- and task-dependent.",
    });
    compatibility(
      reports,
      component,
      "tool-enforcement",
      "unverified",
      "enforce",
      {
        detail:
          "Delegated subagent tools are selected from native metadata, but " +
          "permission settings still apply and the profile is not a sandbox.",
      },
    );
  }

  for (const standard of ir.standards) {
    const component: ComponentRef = { kind: "standard", id: standard.id };
    compatibility(
      reports,
      component,
      "standard-definition",
      "native",
      "render",
      { required: true, detail: "Authored standard body is preserved." },
    );
    compatibility(
      reports,
      component,
      "path-activation",
      standard.activation.kind === "global" ? "native" : "translated",
      "render",
      {
        required: true,
        detail:
          standard.activation.kind === "global"
            ? "Global activation omits native path metadata."
            : "Canonical globs are emitted as ordered Copilot applyTo metadata.",
      },
    );
    compatibility(reports, component, "discovery", "unverified", "discover", {
      detail: "Filesystem output does not prove Copilot instruction discovery.",
    });
    compatibility(reports, component, "activation", "unverified", "activate", {
      detail:
        "Path applicability and actual prompt loading require runtime checks.",
    });
  }

  for (const skill of ir.skills) {
    const component: ComponentRef = { kind: "skill", id: skill.name };
    compatibility(reports, component, "skill-definition", "native", "render", {
      required: true,
      detail: "Skill principal and resources are copied byte-for-byte.",
    });
    compatibility(reports, component, "discovery", "unverified", "discover", {
      detail: "Filesystem output does not prove Copilot skill discovery.",
    });
    compatibility(reports, component, "selection", "unverified", "activate", {
      detail: "Skill selection remains model- and context-dependent.",
    });
  }

  return reports;
}

export function copilotCoverage(ir: ToolkitIR): CompatibilityCoverage[] {
  return copilotCompatibility(ir)
    .map((report) => ({
      component: { ...report.component },
      feature: report.feature,
      phase: report.phase,
      required: report.required,
      acknowledgement: report.acknowledgement,
    }))
    .reduce<CompatibilityCoverage[]>((coverage, entry) => {
      const found = coverage.find(
        (item) =>
          item.component.kind === entry.component.kind &&
          item.component.id === entry.component.id,
      );

      if (found) {
        found.features.push({
          feature: entry.feature,
          phase: entry.phase,
          required: entry.required,
          acknowledgement: entry.acknowledgement,
        });
      } else {
        coverage.push({
          component: entry.component,
          features: [
            {
              feature: entry.feature,
              phase: entry.phase,
              required: entry.required,
              acknowledgement: entry.acknowledgement,
            },
          ],
        });
      }

      return coverage;
    }, []);
}

export function copilotActivationRequirements(
  ir: ToolkitIR,
): ActivationRequirement[] {
  return [
    ...ir.agents.map((agent) => ({
      component: { kind: "agent" as const, id: agent.id },
      requirement: "discovery" as const,
      detail: "Start a fresh Copilot session and inspect /agent discovery.",
    })),
    ...ir.agents.map((agent) => ({
      component: { kind: "agent" as const, id: agent.id },
      requirement: "activation" as const,
      detail:
        "Explicit selection starts the agent as the session; model-driven " +
        "delegation creates a subagent. Automatic invocation is not guaranteed.",
    })),
    ...ir.standards.map((standard) => ({
      component: { kind: "standard" as const, id: standard.id },
      requirement: "activation" as const,
      detail:
        standard.activation.kind === "global"
          ? "A fresh session must discover the global standard."
          : "A file must match the emitted applyTo metadata in the harness.",
    })),
    ...ir.skills.map((skill) => ({
      component: { kind: "skill" as const, id: skill.name },
      requirement: "activation" as const,
      detail:
        "The skill must be discovered and selected for a relevant task; use /skills reload after updates.",
    })),
  ];
}
