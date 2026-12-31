import { readFile, rmdir, unlink } from "node:fs/promises";
import path from "node:path";

import type { OwnershipManifest, RenderTarget } from "../contracts/types";
import { errorCode } from "../shared/util";
import { MANIFEST } from "./constants";
import { statOrNull } from "../shared/fs";
import { atomicWrite, destination } from "./fs";
import { rememberPendingRoot } from "./journal";
import { emptyManifest, parseManifest, serializeManifest } from "./manifest";

export async function readManifest(
  target: RenderTarget,
): Promise<OwnershipManifest> {
  const file = await destination(target.root, MANIFEST, target.allowedPaths);

  if (!(await statOrNull(file))) return emptyManifest();

  const contents = await readFile(file, "utf8");
  let manifest: OwnershipManifest;

  try {
    manifest = parseManifest(JSON.parse(contents) as unknown, target);
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw Error(
      `Invalid ownership manifest at ${file}: ${reason}. ` +
        "The installer will not modify this target until the manifest is " +
        "repaired or restored. See " +
        "docs/installation.md#recovering-from-a-damaged-manifest",
      { cause },
    );
  }

  if (manifest.pending) rememberPendingRoot(manifest.pending, target.root);
  return manifest;
}

export async function saveManifest(
  target: RenderTarget,
  manifest: OwnershipManifest,
) {
  await atomicWrite(
    await destination(target.root, MANIFEST, target.allowedPaths),
    serializeManifest(manifest),
    { mode: 0o600 },
  );
}

export async function removeEmptyManifest(target: RenderTarget) {
  const manifestPath = await destination(
    target.root,
    MANIFEST,
    target.allowedPaths,
  );
  if (await statOrNull(manifestPath)) await unlink(manifestPath);

  try {
    await rmdir(path.join(target.root, ".agent-toolkit"));
  } catch (error) {
    if (!["ENOENT", "ENOTEMPTY"].includes(errorCode(error) ?? "")) throw error;
  }
}
