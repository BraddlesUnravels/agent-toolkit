import { lstat, rmdir } from "node:fs/promises";
import path from "node:path";

import type { RenderTarget } from "../contracts/types";
import { errorCode } from "../shared/util";
import { destination } from "./fs";

function pathDepth(value: string) {
  return value.split(path.sep).filter(Boolean).length;
}

/**
 * Best-effort cleanup is intentionally not journalled. If interrupted, a
 * rerun can only encounter empty directories and retry pruning safely.
 */
export async function pruneEmptyParents(
  target: Pick<RenderTarget, "root" | "allowedPaths">,
  deletedPaths: string[],
): Promise<void> {
  const candidates = new Set<string>();

  for (const deletedPath of deletedPaths) {
    const prefix = [...target.allowedPaths]
      .filter((allowed) => deletedPath.startsWith(allowed))
      .sort((left, right) => right.length - left.length)[0];
    if (!prefix) continue;

    const file = await destination(
      target.root,
      deletedPath,
      target.allowedPaths,
    );
    const boundary = path.resolve(
      target.root,
      ...prefix.replace(/\/$/, "").split("/"),
    );
    let directory = path.dirname(file);

    while (directory !== boundary && directory.length > boundary.length) {
      candidates.add(directory);
      directory = path.dirname(directory);
    }
  }

  for (const directory of [...candidates].sort(
    (left, right) => pathDepth(right) - pathDepth(left),
  )) {
    let info;
    try {
      info = await lstat(directory);
    } catch (error) {
      if (errorCode(error) === "ENOENT") continue;
      throw error;
    }

    if (!info.isDirectory() || info.isSymbolicLink()) continue;

    try {
      await rmdir(directory);
    } catch (error) {
      if (["ENOTEMPTY", "EEXIST", "ENOENT"].includes(errorCode(error) ?? ""))
        continue;
      throw error;
    }
  }
}
