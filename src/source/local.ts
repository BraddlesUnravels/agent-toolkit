import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import type { CanonicalSource } from "../contracts/types";
import { statOrNull } from "../shared/fs";
import { CANONICAL_ROOTS } from "../compiler/constants";

export async function readLocalTree(
  directory: string,
  prefix = "",
): Promise<Map<string, Buffer>> {
  const info = await statOrNull(directory);

  if (!info?.isDirectory() || info.isSymbolicLink()) {
    throw Error(`Missing or unsafe source directory: ${directory}`);
  }

  const results = new Map<string, Buffer>();

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === ".DS_Store" || entry.name.startsWith("._")) {
      continue;
    }

    const name = path.posix.join(prefix, entry.name);
    const file = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      for (const [key, bytes] of await readLocalTree(file, name)) {
        results.set(key, bytes);
      }
    } else if (entry.isFile()) {
      results.set(name, await readFile(file));
    } else {
      throw Error(`Unsupported source entry: ${file}`);
    }
  }

  return results;
}

export async function hasLocalSources(sourceRoot: string) {
  const sources = await Promise.all(
    CANONICAL_ROOTS.map((name) => statOrNull(path.join(sourceRoot, name))),
  );

  return sources.every(
    (info) => info?.isDirectory() === true && !info.isSymbolicLink(),
  );
}

/**
 * Read the canonical roots of a local toolkit tree as raw bytes.
 */
export async function readCanonicalTree(
  directory: string,
): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>();

  for (const root of CANONICAL_ROOTS) {
    for (const [name, bytes] of await readLocalTree(
      path.join(directory, root),
      root,
    )) {
      files.set(name, bytes);
    }
  }

  return files;
}

export async function localSource(
  sourceRoot: string,
): Promise<CanonicalSource> {
  return { files: await readCanonicalTree(sourceRoot), revision: "local" };
}
