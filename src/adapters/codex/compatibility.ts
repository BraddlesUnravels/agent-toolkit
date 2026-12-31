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

export function codexCompatibility(ir: ToolkitIR) {
  const reports: CompatibilityDiagnostic[] = [];

  for (const agent of ir.agents) {
    const component: ComponentRef = { kind: "agent", id: agent.id };
    compatibility(
      reports,
      component,
      "agent-definition",
      "translated",
      "render",
      {
        required: true,
        detail:
          "The canonical ID, description and body are safely serialized as Codex custom-agent TOML.",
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
          ? "A TOML custom agent has no principal-relative resource directory contract equivalent to the canonical AGENT.md directory."
          : "This agent has no supporting resources requiring principal-relative resolution.",
      },
    );
    compatibility(
      reports,
      component,
      "tool-policy",
      agent.tools.mode === "inherit" ? "translated" : "degraded",
      "render",
      {
        required: true,
        acknowledgement:
          agent.tools.mode === "inherit" ? "not-required" : "permitted",
        detail:
          agent.tools.mode === "inherit"
            ? "No per-agent feature flags are emitted; the Codex agent inherits the parent tool surface."
            : "Codex does not faithfully map the neutral capability allowlist. No restriction is claimed; the agent inherits parent sandbox, approvals and tools.",
      },
    );
    const invocationSupported =
      agent.invocation.automatic && agent.invocation.explicit;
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
          ? "A discovered Codex custom agent is eligible for explicit delegation and instruction-driven automatic delegation; selection remains model-dependent."
          : "Codex custom-agent metadata cannot independently disable explicit or automatic delegation.",
      },
    );
    compatibility(
      reports,
      component,
      "instruction-inheritance",
      agent.instructions.inherit ? "unverified" : "unsupported",
      "activate",
      {
        required: true,
        acknowledgement: "forbidden",
        detail: agent.instructions.inherit
          ? "The custom agent definition is configured to inherit the session, but project instruction inheritance into delegated context requires runtime evidence."
          : "Codex exposes no faithful per-agent switch that disables normal instruction inheritance.",
      },
    );
    compatibility(reports, component, "discovery", "unverified", "discover", {
      detail:
        "Rendered TOML placement does not prove Codex discovered the custom agent.",
    });
    compatibility(reports, component, "invocation", "unverified", "activate", {
      detail:
        "Explicit delegation is supported; actual automatic selection remains task- and model-dependent.",
    });
    compatibility(
      reports,
      component,
      "tool-enforcement",
      "unverified",
      "enforce",
      {
        detail:
          "Parent sandbox and approval policy govern custom agents; agent prose and TOML metadata are not a security boundary.",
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
      {
        required: true,
        detail:
          "The canonical standard principal and resources are copied byte-for-byte into an adapter-owned reference tree.",
      },
    );
    compatibility(
      reports,
      component,
      "supporting-resources",
      "native",
      "render",
      {
        required: true,
        detail:
          "Supporting standard resources remain relative to the copied principal.",
      },
    );
    compatibility(
      reports,
      component,
      "path-activation",
      "degraded",
      "activate",
      {
        required: true,
        acknowledgement: "permitted",
        detail:
          standard.activation.kind === "global"
            ? "Global intent is documented in the index, but Codex does not automatically activate the non-executable reference; manual AGENTS.md wiring is required."
            : "The canonical glob list is preserved in a reference index, but Codex has no equivalent path matcher; manual AGENTS.md wiring is required and may broaden the scope.",
      },
    );
    compatibility(reports, component, "discovery", "unverified", "discover", {
      detail:
        "The reference tree is not a native Codex instruction discovery source.",
    });
  }

  for (const skill of ir.skills) {
    const component: ComponentRef = { kind: "skill", id: skill.name };
    compatibility(reports, component, "skill-definition", "native", "render", {
      required: true,
      detail:
        "The SKILL.md principal and nested resources are copied byte-for-byte into a documented Codex skill root.",
    });
    compatibility(reports, component, "discovery", "unverified", "discover", {
      detail:
        "Filesystem output does not prove Codex discovered the skill or how duplicate names resolve.",
    });
    compatibility(reports, component, "selection", "unverified", "activate", {
      detail:
        "Explicit $name or /skills selection is native; implicit selection remains model- and context-dependent.",
    });
  }

  return reports;
}

export function codexCoverage(ir: ToolkitIR): CompatibilityCoverage[] {
  return codexCompatibility(ir)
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

export function codexActivationRequirements(
  ir: ToolkitIR,
): ActivationRequirement[] {
  return [
    ...ir.agents.map((agent) => ({
      component: { kind: "agent" as const, id: agent.id },
      requirement: "discovery" as const,
      detail:
        "Start a fresh Codex session in a trusted project when applicable and inspect custom-agent discovery.",
    })),
    ...ir.agents.map((agent) => ({
      component: { kind: "agent" as const, id: agent.id },
      requirement: "activation" as const,
      detail:
        "Delegate to the agent explicitly and separately test instruction-driven automatic delegation.",
    })),
    ...ir.standards.map((standard) => ({
      component: { kind: "standard" as const, id: standard.id },
      requirement: "activation" as const,
      detail:
        "The reference and index are not automatically active. Manually copy applicable instruction text into an owned AGENTS.md and verify the directory scope.",
    })),
    ...ir.skills.map((skill) => ({
      component: { kind: "skill" as const, id: skill.name },
      requirement: "activation" as const,
      detail:
        "Invoke the skill explicitly and separately observe model selection for a relevant task; account for duplicate skill names.",
    })),
  ];
}
