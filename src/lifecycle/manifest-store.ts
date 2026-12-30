import { readFile, rmdir, unlink } from "node:fs/promises";
import path from "node:path";

import type { OwnershipManifest, RenderTarget } from "../contracts/types";
import { errorCode } from "../shared/util";
import { MANIFEST } from "./constants";
import { statOrNull } from "../shared/fs";
import { atomicWrite, destination } from "./fs";
import { emptyManifest, parseManifest, serializeManifest } from "./manifest";

export async function readManifest(
  target: RenderTarget,
): Promise<OwnershipManifest> {
  const file = await destination(target.root, MANIFEST, target.allowedPaths);

  if (!(await statOrNull(file))) return emptyManifest();

  return parseManifest(
    JSON.parse(await readFile(file, "utf8")) as unknown,
    target,
  );
}

export async function saveManifest(
  target: RenderTarget,
  manifest: OwnershipManifest,
) {
  await atomicWrite(
    await destination(target.root, MANIFEST, target.allowedPaths),
    serializeManifest(manifest),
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
