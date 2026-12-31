import { readFile, realpath, readdir } from "node:fs/promises";
import path from "node:path";

import type { CanonicalSource } from "../contracts/types";
import { statOrNull } from "../shared/fs";
import { isRecord } from "../shared/util";
import { CANONICAL_ROOTS } from "../compiler/constants";

export const MAX_PACKAGE_JSON_BYTES = 64 * 1024;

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

function isInside(parent: string, child: string) {
  const relative = path.relative(parent, child);
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

async function installerBelongsToCheckout(
  sourceRoot: string,
  installerPath: string,
) {
  const installer = await statOrNull(installerPath);
  const scripts = await statOrNull(path.join(sourceRoot, "scripts"));
  const src = await statOrNull(path.join(sourceRoot, "src"));

  if (
    !installer?.isFile() ||
    installer.isSymbolicLink() ||
    !scripts?.isDirectory() ||
    scripts.isSymbolicLink() ||
    !src?.isDirectory() ||
    src.isSymbolicLink()
  )
    return false;

  try {
    const [installerReal, scriptsReal, srcReal] = await Promise.all([
      realpath(installerPath),
      realpath(path.join(sourceRoot, "scripts")),
      realpath(path.join(sourceRoot, "src")),
    ]);
    return (
      isInside(scriptsReal, installerReal) || isInside(srcReal, installerReal)
    );
  } catch {
    return false;
  }
}

function hasDuplicateJsonKeys(json: string) {
  const containers: Array<{
    closer: "}" | "]";
    keys: Set<string> | null;
    expectingKey: boolean;
  }> = [];

  for (let index = 0; index < json.length; index++) {
    const character = json[index];

    if (character === '"') {
      const start = index++;
      while (index < json.length && json[index] !== '"') {
        if (json[index] === "\\") index++;
        index++;
      }
      if (index >= json.length) return false;

      const container = containers.at(-1);
      if (container?.keys && container.expectingKey) {
        const key = JSON.parse(json.slice(start, index + 1)) as unknown;
        if (typeof key !== "string" || container.keys.has(key)) return true;
        container.keys.add(key);
        container.expectingKey = false;
      }
      continue;
    }

    if (character === "{") {
      containers.push({ closer: "}", keys: new Set(), expectingKey: true });
    } else if (character === "[") {
      containers.push({ closer: "]", keys: null, expectingKey: false });
    } else if (character === "}" || character === "]") {
      const container = containers.at(-1);
      if (container?.closer === character) containers.pop();
    } else if (character === ",") {
      const container = containers.at(-1);
      if (container?.keys) container.expectingKey = true;
    }
  }

  return false;
}

export async function isToolkitCheckout(
  sourceRoot: string,
  installerPath?: string,
): Promise<boolean> {
  const [root, packageFile, srcDirectory, mainFile, localSources] =
    await Promise.all([
      statOrNull(sourceRoot),
      statOrNull(path.join(sourceRoot, "package.json")),
      statOrNull(path.join(sourceRoot, "src")),
      statOrNull(path.join(sourceRoot, "src/main.ts")),
      hasLocalSources(sourceRoot),
    ]);

  if (
    !root?.isDirectory() ||
    root.isSymbolicLink() ||
    !packageFile?.isFile() ||
    packageFile.isSymbolicLink() ||
    packageFile.size > MAX_PACKAGE_JSON_BYTES ||
    !srcDirectory?.isDirectory() ||
    srcDirectory.isSymbolicLink() ||
    !mainFile?.isFile() ||
    mainFile.isSymbolicLink() ||
    !localSources
  )
    return false;

  let packageValue: unknown;
  try {
    const packageJson = await readFile(
      path.join(sourceRoot, "package.json"),
      "utf8",
    );
    if (hasDuplicateJsonKeys(packageJson)) return false;
    packageValue = JSON.parse(packageJson) as unknown;
  } catch {
    return false;
  }

  if (!isRecord(packageValue) || packageValue.name !== "agent-toolkit")
    return false;

  return (
    installerPath === undefined ||
    (await installerBelongsToCheckout(sourceRoot, installerPath))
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
  return {
    files: await readCanonicalTree(sourceRoot),
    revision: "local",
    commit: null,
  };
}
