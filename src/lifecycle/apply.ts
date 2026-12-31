import { randomUUID } from "node:crypto";
import { link, mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import type {
  OwnershipManifest,
  PlannedAction,
  TargetPlan,
  TargetState,
} from "../contracts/types";
import { statOrNull } from "../shared/fs";
import { atomicWrite, destination, installedHash } from "./fs";
import { saveManifest } from "./manifest-store";
import { pruneEmptyParents } from "./prune";

async function createExclusive(file: string, bytes: Uint8Array) {
  const temp = path.join(
    path.dirname(file),
    `.${path.basename(file)}.${randomUUID()}.tmp`,
  );

  try {
    await writeFile(temp, bytes, { flag: "wx", mode: 0o644 });

    // Never replace an existing unmanaged destination.
    await link(temp, file);
  } finally {
    if (await statOrNull(temp)) await unlink(temp);
  }
}

async function applyAction(
  manifest: OwnershipManifest,
  item: PlannedAction,
  file: string,
) {
  if (item.action === "delete") {
    if (item.before !== null) await unlink(file);
    Reflect.deleteProperty(manifest.files, item.path);
    return;
  }

  await mkdir(path.dirname(file), { recursive: true });

  if (item.before === null) {
    await createExclusive(file, item.bytes as Buffer);
  } else {
    await atomicWrite(file, item.bytes as Buffer);
  }

  manifest.files[item.path] = item.after as string;
}

/**
 * Apply planned actions one at a time. Each action is journalled in the
 * manifest before the file operation and cleared after it.
 */
export async function applyPlan(state: TargetState, plan: TargetPlan) {
  const { target, manifest } = state;
  const deletedPaths: string[] = [];

  for (const item of plan.actions) {
    const file = await destination(target.root, item.path, target.allowedPaths);

    if ((await installedHash(target, item.path)) !== item.before) {
      throw Error(`Destination changed: ${item.path}`);
    }

    manifest.pending = {
      action: item.action,
      path: item.path,
      before: item.before,
      after: item.after,
    };
    await saveManifest(target, manifest);

    await applyAction(manifest, item, file);
    if (item.action === "delete") deletedPaths.push(item.path);

    manifest.pending = null;
    await saveManifest(target, manifest);
  }

  await pruneEmptyParents(target, deletedPaths);
}
