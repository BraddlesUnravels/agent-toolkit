import type {
  ManifestSource,
  OwnershipManifest,
  PendingOperation,
  RenderTarget,
} from "../contracts/types";
import { isProtectedPath, managedPath } from "../shared/paths";
import { isRecord } from "../shared/util";
import { SHA256 } from "./constants";

type ManifestTarget = Pick<RenderTarget, "allowedPaths" | "protectedPaths">;

const SOURCE_KEYS = new Set([
  "kind",
  "repository",
  "ref",
  "commit",
  "installer",
]);
const COMMIT = /^[0-9a-f]{40}$/;

export function isGithubRepository(value: string) {
  const parts = value.split("/");
  if (parts.length !== 2) return false;

  const [owner, repository] = parts;
  return (
    /^[A-Za-z0-9-]+$/.test(owner) &&
    /^[A-Za-z0-9_.-]+$/.test(repository) &&
    repository !== "." &&
    repository !== ".."
  );
}

function hasControlCharacter(value: string) {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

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

function parseManifestSource(value: unknown): ManifestSource {
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) => !SOURCE_KEYS.has(key)) ||
    (value.kind !== "github" && value.kind !== "local") ||
    typeof value.installer !== "string" ||
    value.installer.length === 0 ||
    value.installer.length > 64 ||
    hasControlCharacter(value.installer) ||
    (value.commit !== null &&
      (typeof value.commit !== "string" || !COMMIT.test(value.commit)))
  )
    throw Error("Invalid manifest source record");

  if (value.kind === "local") {
    if (
      value.commit !== null ||
      value.repository !== undefined ||
      value.ref !== undefined
    )
      throw Error("Invalid manifest source record");
    return {
      kind: "local",
      commit: null,
      installer: value.installer,
    };
  }

  if (
    typeof value.repository !== "string" ||
    !isGithubRepository(value.repository) ||
    typeof value.ref !== "string" ||
    !/^[\w./-]+$/.test(value.ref) ||
    value.ref.includes("..")
  )
    throw Error("Invalid manifest source record");

  return {
    kind: "github",
    repository: value.repository,
    ref: value.ref,
    commit: value.commit,
    installer: value.installer,
  };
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

  if (value.source === undefined) {
    return {
      version: 1,
      files: value.files as Record<string, string>,
      pending,
    };
  }

  return {
    version: 1,
    files: value.files as Record<string, string>,
    pending,
    source: parseManifestSource(value.source),
  };
}

export function serializeManifest(manifest: OwnershipManifest) {
  const value = {
    version: manifest.version,
    files: manifest.files,
    pending: manifest.pending,
    ...(manifest.source === undefined ? {} : { source: manifest.source }),
  };
  return Buffer.from(JSON.stringify(value, null, 2) + "\n");
}
