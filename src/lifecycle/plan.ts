import type {
  OwnershipManifest,
  PlannedAction,
  TargetPlan,
  VerifiedFile,
} from "../contracts/types";
import { sha256 } from "../shared/util";

/**
 * Pure ownership planning. `observed` maps each relevant relative path to the
 * SHA-256 currently on disk, or null when absent.
 */

/** Paths whose on-disk hash a plan needs. */
export function installObservationPaths(
  files: Map<string, Buffer>,
  owned: Record<string, string>,
): string[] {
  return [...new Set([...files.keys(), ...Object.keys(owned)])];
}

export function planInstall(
  files: Map<string, Buffer>,
  owned: Record<string, string>,
  observed: Map<string, string | null>,
): TargetPlan {
  const actions: PlannedAction[] = [];
  const conflicts: string[] = [];

  for (const [name, bytes] of files) {
    const before = observed.get(name) ?? null;
    const recorded = owned[name] ?? null;
    const after = sha256(bytes);

    if (recorded && before !== recorded && before !== null) {
      conflicts.push(`${name}: modified since installation`);
    } else if (!recorded && before !== null) {
      conflicts.push(`${name}: existing unmanaged file`);
    } else if (before !== after) {
      actions.push({ action: "write", path: name, before, after, bytes });
    }
  }

  for (const [name, recorded] of Object.entries(owned)) {
    if (files.has(name)) continue;

    const before = observed.get(name) ?? null;

    if (before !== null && before !== recorded) {
      conflicts.push(`${name}: modified; cannot remove`);
    } else {
      actions.push({ action: "delete", path: name, before, after: null });
    }
  }

  return { actions, conflicts };
}

export function planUninstall(
  owned: Record<string, string>,
  observed: Map<string, string | null>,
): TargetPlan {
  const actions: PlannedAction[] = [];
  const conflicts: string[] = [];

  for (const [name, digest] of Object.entries(owned)) {
    const before = observed.get(name) ?? null;

    if (before !== null && before !== digest) {
      conflicts.push(`${name}: modified since installation`);
    } else {
      actions.push({ action: "delete", path: name, before, after: null });
    }
  }

  return { actions, conflicts };
}

/**
 * Classify recorded ownership against observed files.
 */
export function planVerification(
  manifest: OwnershipManifest,
  observed: Map<string, string | null>,
): { files: VerifiedFile[]; ok: boolean } {
  const files: VerifiedFile[] = [];
  let ok = !manifest.pending && Object.keys(manifest.files).length > 0;

  for (const [name, digest] of Object.entries(manifest.files)) {
    const current = observed.get(name) ?? null;
    const status =
      current === digest ? "OK" : current === null ? "MISSING" : "MODIFIED";
    files.push({ path: name, status });
    if (status !== "OK") ok = false;
  }

  return { files, ok };
}
