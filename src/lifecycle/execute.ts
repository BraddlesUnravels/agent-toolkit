import { isDeepStrictEqual } from "node:util";

import type {
  LifecycleCommand,
  LifecycleOptions,
  LifecycleReport,
  RenderResult,
  TargetState,
} from "../contracts/types";
import { validateRenderResult } from "../contracts/render-result";
import { assertCompatibilityPolicy } from "../policy/compatibility";
import { applyPlan } from "./apply";
import { observeHashes } from "./inspect";
import { reconcileRecovery } from "./journal";
import { removeEmptyManifest, saveManifest } from "./manifest-store";
import {
  installObservationPaths,
  planInstall,
  planUninstall,
  planVerification,
} from "./plan";
import { prepareLifecycleTargets } from "./preflight";
import { persistRecovery, recoveryPlan } from "./recovery";

const COMMANDS: readonly string[] = [
  "install",
  "status",
  "verify",
  "uninstall",
];

async function inspectTargets(states: TargetState[], report: LifecycleReport) {
  for (const { target, manifest } of states) {
    const observed = await observeHashes(target, Object.keys(manifest.files));
    const { files, ok } = planVerification(manifest, observed);

    report.targets.push({
      id: target.id,
      root: target.root,
      pending: manifest.pending,
      files,
      ok,
      source: manifest.source ?? null,
    });
  }

  report.ok = report.targets.every((target) => target.ok);
  return report;
}

async function planTarget(
  command: LifecycleCommand,
  { target, manifest }: TargetState,
) {
  if (command === "uninstall") {
    const owned = manifest.files;
    return planUninstall(
      owned,
      await observeHashes(target, Object.keys(owned)),
    );
  }

  const paths = installObservationPaths(target.files, manifest.files);
  return planInstall(
    target.files,
    manifest.files,
    await observeHashes(target, paths),
  );
}

async function planTargets(
  command: LifecycleCommand,
  states: TargetState[],
  report: LifecycleReport,
) {
  for (const state of states) {
    const plan = await planTarget(command, state);
    const id = state.target.id;

    report.targets.push({
      id,
      root: state.target.root,
      actions: plan.actions,
      conflicts: plan.conflicts,
    });
    report.actions.push(
      ...plan.actions.map((action) => ({ target: id, ...action })),
    );
    report.conflicts.push(
      ...plan.conflicts.map((conflict) => ({ target: id, message: conflict })),
    );
  }
}

async function applyTargets(
  command: LifecycleCommand,
  states: TargetState[],
  report: LifecycleReport,
) {
  for (const state of states) {
    const planned = report.targets.find(
      (target) => target.id === state.target.id,
    );
    const actions = planned?.actions ?? [];
    const conflicts = planned?.conflicts ?? [];

    await applyPlan(state, { actions, conflicts });

    if (command === "uninstall" && !Object.keys(state.manifest.files).length) {
      await removeEmptyManifest(state.target);
    }
  }
}

/**
 * Execute the common lifecycle against an already-rendered, explicit target set.
 * The lifecycle never interprets canonical component metadata or harness names.
 */
export async function executeLifecycle(
  command: LifecycleCommand,
  rendered: RenderResult,
  options: LifecycleOptions = {},
): Promise<LifecycleReport> {
  if (!COMMANDS.includes(command)) {
    throw Error(`Unsupported lifecycle command: ${command}`);
  }

  if (command === "install") {
    assertCompatibilityPolicy(rendered, {
      acceptDegraded: options.acceptDegraded ?? false,
    });
  } else {
    validateRenderResult(rendered, { requireCompatibility: false });
  }

  const states = await prepareLifecycleTargets(rendered, {
    writable: command === "install" || command === "uninstall",
    requireCompatibility: command === "install",
  });
  const report: LifecycleReport = {
    harness: rendered.harness,
    targets: [],
    actions: [],
    conflicts: [],
  };

  if (command === "status" || command === "verify") {
    return inspectTargets(states, report);
  }

  const recoveries = await recoveryPlan(states);
  if (recoveries.length && options.dryRun) {
    throw Error("Pending operation; rerun without --dry-run to reconcile");
  }

  reconcileRecovery(recoveries);
  await planTargets(command, states, report);

  if (report.conflicts.length || options.dryRun) return report;

  await persistRecovery(recoveries);
  await applyTargets(command, states, report);

  if (command === "install" && options.provenance !== undefined) {
    for (const state of states) {
      if (isDeepStrictEqual(state.manifest.source, options.provenance))
        continue;
      state.manifest.source = options.provenance;
      await saveManifest(state.target, state.manifest);
    }
  }

  return report;
}
