import type { TargetState } from "../contracts/types";
import { installedHash } from "./fs";
import type { Recovery } from "./journal";
import { classifyPending } from "./journal";
import { saveManifest } from "./manifest-store";

export async function recoveryPlan(states: TargetState[]) {
  const recoveries: Recovery[] = [];

  for (const state of states) {
    const { pending } = state.manifest;
    if (!pending) continue;

    const found = await installedHash(state.target, pending.path);
    const { adopt } = classifyPending(pending, found, state.target.id);

    recoveries.push({ state, adopt });
  }

  return recoveries;
}

export async function persistRecovery(recoveries: Recovery[]) {
  for (const { state } of recoveries) {
    if (!state.target) continue;
    await saveManifest(state.target, state.manifest);
  }
}
