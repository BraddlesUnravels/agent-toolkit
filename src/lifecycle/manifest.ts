import type {
  OwnershipManifest,
  PendingOperation,
  RenderTarget,
} from "../contracts/types";
import { isProtectedPath, managedPath } from "../shared/paths";
import { isRecord } from "../shared/util";
import { SHA256 } from "./constants";

type ManifestTarget = Pick<RenderTarget, "allowedPaths" | "protectedPaths">;

export function emptyManifest(): OwnershipManifest {
  return { version: 1, files: {}, pending: null };
}

function assertManagedByTarget(
  target: ManifestTarget,
  name: string,
  label: string,
) {
  managedPath(name);

  if (!target.allowedPaths.some((prefix) => name.startsWith(prefix))) {
    throw Error(`${label} path is outside target allowlist: ${name}`);
  }

  if (isProtectedPath(target, name)) {
    throw Error(`${label} claims a protected path: ${name}`);
  }
}

function validateOwnedFiles(
  files: Record<string, unknown>,
  target: ManifestTarget,
) {
  const folded = new Map<string, string>();

  for (const [name, digest] of Object.entries(files)) {
    assertManagedByTarget(target, name, "Manifest");

    if (typeof digest !== "string" || !SHA256.test(digest)) {
      throw Error(`Invalid manifest hash: ${name}`);
    }

    const key = name.toLowerCase();
    if (folded.has(key)) {
      throw Error(
        `Case-colliding manifest paths: ${folded.get(key)} and ${name}`,
      );
    }
    folded.set(key, name);
  }
}

function validatePending(pending: PendingOperation, target: ManifestTarget) {
  assertManagedByTarget(target, pending.path, "Pending manifest");

  if (
    !["write", "delete"].includes(pending.action) ||
    (pending.before !== null && !SHA256.test(pending.before)) ||
    (pending.after !== null && !SHA256.test(pending.after)) ||
    (pending.action === "write" && pending.after === null) ||
    (pending.action === "delete" && pending.after !== null)
  ) {
    throw Error("Invalid pending operation");
  }
}

/**
 * Validate a decoded version 1 ownership manifest against one render target.
 */
export function parseManifest(
  value: unknown,
  target: ManifestTarget,
): OwnershipManifest {
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    !isRecord(value.files) ||
    Array.isArray(value.files)
  ) {
    throw Error("Invalid ownership manifest");
  }

  validateOwnedFiles(value.files, target);
  const pending = (value.pending ?? null) as PendingOperation | null;
  if (pending) validatePending(pending, target);

  return {
    version: 1,
    files: value.files as Record<string, string>,
    pending,
  };
}

export function serializeManifest(manifest: OwnershipManifest) {
  return Buffer.from(JSON.stringify(manifest, null, 2) + "\n");
}
