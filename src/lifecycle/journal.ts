import type { PendingOperation, TargetState } from "../contracts/types";

/**
 * Pure decisions for the one-entry pending journal. A pending operation was
 * written before its file operation, so the destination is either already at
 * `after` (adopt), still at `before` (discard), or something else (conflict).
 */

/**
 * `found` is the observed destination hash.
 */
export function classifyPending(
  pending: PendingOperation,
  found: string | null,
  targetId: string,
): { adopt: string | null | undefined } {
  if (found === pending.after) return { adopt: pending.after };
  if (found === pending.before) return { adopt: undefined };

  throw Error(
    `Interrupted operation conflict on target ${targetId}: ${pending.path}`,
  );
}

/**
 * Fold completed recoveries into their in-memory manifests.
 */
export interface Recovery {
  state: Pick<TargetState, "manifest"> & Partial<TargetState>;
  adopt: string | null | undefined;
}

export function reconcileRecovery(recoveries: Recovery[]) {
  for (const { state, adopt } of recoveries) {
    const { pending } = state.manifest;
    if (!pending) continue;

    if (adopt !== undefined) {
      if (adopt === null) {
        Reflect.deleteProperty(state.manifest.files, pending.path);
      } else {
        state.manifest.files[pending.path] = adopt;
      }
    }

    state.manifest.pending = null;
  }
}
