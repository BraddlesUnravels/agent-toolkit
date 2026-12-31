import { managedPath } from "../shared/paths";
import { isRecord } from "../shared/util";

import type { RenderResult } from "./types";

function oneOf(options: readonly string[], value: unknown) {
  return typeof value === "string" && options.includes(value);
}

export const COMPATIBILITY_STATES: ReadonlySet<unknown> = new Set([
  "native",
  "translated",
  "degraded",
  "unsupported",
  "unverified",
]);

export const COMPATIBILITY_PHASES: ReadonlySet<unknown> = new Set([
  "render",
  "discover",
  "activate",
  "enforce",
]);

export function validateRenderResult(
  input: unknown,
  { requireCompatibility = true }: { requireCompatibility?: boolean } = {},
): RenderResult {
  if (!isRecord(input) || typeof input.harness !== "string") {
    throw Error("Invalid render result");
  }

  const result = input;

  if (!Array.isArray(result.targets) || !result.targets.length) {
    throw Error("Render result requires at least one target");
  }

  if (requireCompatibility && !Array.isArray(result.activationRequirements)) {
    throw Error("Render result requires activation requirements");
  }

  if (requireCompatibility && !Array.isArray(result.compatibility)) {
    throw Error("Render result requires a compatibility report");
  }

  if (
    requireCompatibility &&
    (!Array.isArray(result.coverage) || !result.coverage.length)
  ) {
    throw Error("Render result requires component compatibility coverage");
  }

  const targetIds = new Set<unknown>();

  for (const target of result.targets as unknown[]) {
    if (
      !isRecord(target) ||
      typeof target.id !== "string" ||
      !target.id ||
      typeof target.root !== "string" ||
      !Array.isArray(target.allowedPaths) ||
      !target.allowedPaths.length ||
      !(target.files instanceof Map) ||
      !(target.resources instanceof Set)
    ) {
      throw Error("Invalid rendered target");
    }

    if (
      target.protectedPaths !== undefined &&
      (!Array.isArray(target.protectedPaths) ||
        target.protectedPaths.some((name) => typeof name !== "string"))
    ) {
      throw Error("Invalid protected target paths");
    }
    for (const protectedPath of target.protectedPaths ?? []) {
      managedPath(protectedPath);
    }

    if (
      target.identityClaims !== undefined &&
      (!Array.isArray(target.identityClaims) ||
        target.identityClaims.some(
          (claim) =>
            !isRecord(claim) ||
            typeof claim.directory !== "string" ||
            !claim.directory.endsWith("/") ||
            typeof claim.field !== "string" ||
            !claim.field ||
            (claim.format !== undefined &&
              !oneOf(["frontmatter", "toml"], claim.format)) ||
            !Array.isArray(claim.extensions) ||
            !claim.extensions.length ||
            claim.extensions.some(
              (extension) =>
                typeof extension !== "string" || !extension.startsWith("."),
            ) ||
            !Array.isArray(claim.values) ||
            !claim.values.length ||
            claim.values.some((value) => typeof value !== "string" || !value),
        ))
    ) {
      throw Error("Invalid rendered identity claims");
    }

    for (const claim of (target.identityClaims ?? []) as Array<{
      directory: string;
    }>) {
      managedPath(claim.directory.slice(0, -1));
    }

    if (targetIds.has(target.id)) {
      throw Error(`Duplicate rendered target ID: ${target.id}`);
    }
    targetIds.add(target.id);

    const allowedPaths = (target.allowedPaths as unknown[]).map((prefix) => {
      if (typeof prefix !== "string" || !prefix.endsWith("/")) {
        throw Error(`Invalid allowed path prefix: ${String(prefix)}`);
      }
      managedPath(prefix.slice(0, -1));
      return prefix;
    });

    const folded = new Map<string, string>();

    for (const [rawName, bytes] of target.files as Map<unknown, unknown>) {
      const name = managedPath(rawName);

      if (!allowedPaths.some((prefix) => name.startsWith(prefix))) {
        throw Error(`Rendered path is outside target allowlist: ${name}`);
      }

      if (!Buffer.isBuffer(bytes)) {
        throw Error(`Rendered target is not bytes: ${name}`);
      }

      const key = name.toLowerCase();
      if (folded.has(key)) {
        throw Error(
          `Case-colliding rendered targets: ${folded.get(key)} and ${name}`,
        );
      }
      folded.set(key, name);
    }

    for (const name of target.resources as Set<unknown>) {
      if (!(target.files as Map<unknown, unknown>).has(name)) {
        throw Error(
          `Rendered resource is not in target files: ${String(name)}`,
        );
      }
    }
  }

  if (!requireCompatibility) return result as unknown as RenderResult;

  const declaredCoverage = new Map<string, Record<string, unknown>>();
  const components = new Map<string, unknown>();

  for (const coverage of result.coverage as unknown[]) {
    if (
      !isRecord(coverage) ||
      !isRecord(coverage.component) ||
      !oneOf(["agent", "standard", "skill"], coverage.component.kind) ||
      typeof coverage.component.id !== "string" ||
      !Array.isArray(coverage.features) ||
      !coverage.features.length
    ) {
      throw Error("Invalid component compatibility coverage");
    }

    const componentKey = `${String(coverage.component.kind)}:${coverage.component.id}`;
    if (components.has(componentKey)) {
      throw Error(`Duplicate component coverage: ${componentKey}`);
    }
    components.set(componentKey, coverage.component);

    let hasRender = false;

    for (const feature of coverage.features) {
      if (
        !isRecord(feature) ||
        typeof feature.feature !== "string" ||
        !COMPATIBILITY_PHASES.has(feature.phase) ||
        typeof feature.required !== "boolean" ||
        !oneOf(
          ["not-required", "permitted", "forbidden"],
          feature.acknowledgement,
        )
      ) {
        throw Error(`Invalid feature coverage: ${componentKey}`);
      }

      if (feature.phase === "render") hasRender = true;

      const featureKey = `${componentKey}:${feature.feature}:${String(feature.phase)}`;
      if (declaredCoverage.has(featureKey)) {
        throw Error(`Duplicate feature coverage: ${featureKey}`);
      }
      declaredCoverage.set(featureKey, feature);
    }

    if (!hasRender) {
      throw Error(
        `Component coverage requires a render feature: ${componentKey}`,
      );
    }
  }

  for (const requirement of result.activationRequirements as unknown[]) {
    if (
      !isRecord(requirement) ||
      !isRecord(requirement.component) ||
      !oneOf(["agent", "standard", "skill"], requirement.component.kind) ||
      typeof requirement.component.id !== "string" ||
      !oneOf(
        ["discovery", "activation", "enforcement"],
        requirement.requirement,
      ) ||
      typeof requirement.detail !== "string"
    ) {
      throw Error("Invalid activation requirement");
    }

    const componentKey = `${String(requirement.component.kind)}:${requirement.component.id}`;
    if (!components.has(componentKey)) {
      throw Error(
        `Activation requirement has no component coverage: ${componentKey}`,
      );
    }
  }

  const coveredActivation = new Set(
    (
      result.activationRequirements as Array<{
        component: { kind: string; id: string };
      }>
    ).map(
      (requirement) =>
        `${requirement.component.kind}:${requirement.component.id}`,
    ),
  );
  for (const componentKey of components.keys()) {
    if (!coveredActivation.has(componentKey)) {
      throw Error(`Component has no activation requirement: ${componentKey}`);
    }
  }

  const reportedCoverage = new Map<string, unknown>();
  for (const report of result.compatibility as unknown[]) {
    if (
      !isRecord(report) ||
      !isRecord(report.component) ||
      !oneOf(["agent", "standard", "skill"], report.component.kind) ||
      typeof report.component.id !== "string" ||
      typeof report.feature !== "string" ||
      !COMPATIBILITY_STATES.has(report.state) ||
      !COMPATIBILITY_PHASES.has(report.phase) ||
      typeof report.required !== "boolean" ||
      !oneOf(
        ["not-required", "permitted", "forbidden"],
        report.acknowledgement,
      ) ||
      typeof report.detail !== "string"
    ) {
      throw Error("Invalid compatibility diagnostic");
    }

    const componentKey = `${String(report.component.kind)}:${report.component.id}`;
    const featureKey = `${componentKey}:${report.feature}:${String(report.phase)}`;
    const expected = declaredCoverage.get(featureKey);

    if (!expected) {
      throw Error(`Compatibility diagnostic is not covered: ${featureKey}`);
    }
    if (reportedCoverage.has(featureKey)) {
      throw Error(`Duplicate compatibility diagnostic: ${featureKey}`);
    }
    if (
      expected.required !== report.required ||
      expected.acknowledgement !== report.acknowledgement
    ) {
      throw Error(
        `Compatibility diagnostic conflicts with coverage: ${featureKey}`,
      );
    }
    reportedCoverage.set(featureKey, report);
  }

  for (const featureKey of declaredCoverage.keys()) {
    if (!reportedCoverage.has(featureKey)) {
      throw Error(`Missing compatibility diagnostic: ${featureKey}`);
    }
  }

  return result as unknown as RenderResult;
}
