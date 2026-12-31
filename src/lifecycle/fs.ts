import { randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import {
  access,
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";

import type { RenderTarget } from "../contracts/types";
import { statOrNull } from "../shared/fs";
import { managedPath } from "../shared/paths";
import { errorCode, sha256 } from "../shared/util";
import { MANIFEST } from "./constants";

export async function physicalDirectory(location: string): Promise<string> {
  let cursor = path.resolve(location);
  const missing: string[] = [];

  for (;;) {
    try {
      const resolved = await realpath(cursor);

      if (!(await lstat(resolved)).isDirectory()) {
        throw Error(`Not a directory: ${cursor}`);
      }

      return path.join(resolved, ...missing.reverse());
    } catch (error) {
      if (errorCode(error) !== "ENOENT") throw error;

      const entry = await statOrNull(cursor);

      if (entry?.isSymbolicLink()) {
        throw Error(`Broken directory symlink: ${cursor}`, { cause: error });
      }

      const parent = path.dirname(cursor);

      if (parent === cursor) {
        throw Error(`Cannot resolve directory: ${location}`, { cause: error });
      }

      missing.push(path.basename(cursor));
      cursor = parent;
    }
  }
}

/**
 * Resolve a managed relative path beneath a physical root, rejecting symlinks.
 * `allowedPaths` are adapter-declared POSIX prefixes.
 */
export async function destination(
  root: string,
  relative: string,
  allowedPaths: readonly string[],
): Promise<string> {
  if (relative !== MANIFEST) {
    managedPath(relative);
    if (!allowedPaths.some((prefix) => relative.startsWith(prefix))) {
      throw Error(`Path is outside the adapter's allowed paths: ${relative}`);
    }
  }

  const full = path.resolve(root, ...relative.split("/"));
  let cursor = path.parse(full).root;

  for (const part of path.relative(cursor, full).split(path.sep)) {
    if (!part) continue;

    cursor = path.join(cursor, part);

    if ((await statOrNull(cursor))?.isSymbolicLink()) {
      throw Error(`Symlink inside destination: ${cursor}`);
    }
  }

  return full;
}

export async function installedHash(
  target: Pick<RenderTarget, "root" | "allowedPaths">,
  name: string,
): Promise<string | null> {
  const file = await destination(target.root, name, target.allowedPaths);
  const info = await statOrNull(file);

  if (!info) return null;

  if (!info.isFile()) {
    throw Error(`Not a file: ${file}`);
  }

  return sha256(await readFile(file));
}

export async function atomicWrite(
  file: string,
  bytes: Uint8Array,
  { mode = 0o644 }: { mode?: number } = {},
) {
  await mkdir(path.dirname(file), { recursive: true });

  const temp = path.join(
    path.dirname(file),
    `.${path.basename(file)}.${randomUUID()}.tmp`,
  );

  try {
    await writeFile(temp, bytes, {
      flag: "wx",
      mode,
    });

    await rename(temp, file);
  } finally {
    if (await statOrNull(temp)) {
      await unlink(temp);
    }
  }
}

export async function assertNoCaseCollision(root: string, relative: string) {
  const parts = relative.split("/");
  let cursor = root;

  for (const part of parts) {
    const info = await statOrNull(cursor);
    if (!info) return;
    if (!info.isDirectory()) return;

    for (const entry of await readdir(cursor)) {
      if (entry !== part && entry.toLowerCase() === part.toLowerCase()) {
        throw Error(
          `Case-colliding destination: ${path.join(cursor, entry)} and ${part}`,
        );
      }
    }

    cursor = path.join(cursor, part);
  }
}

export async function assertWritable(root: string, relative: string) {
  let cursor = path.dirname(path.join(root, ...relative.split("/")));

  while (!(await statOrNull(cursor))) {
    const parent = path.dirname(cursor);
    if (parent === cursor) {
      throw Error(`Cannot find writable ancestor for: ${relative}`);
    }
    cursor = parent;
  }

  const info = await lstat(cursor);
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw Error(`Writable ancestor is not a physical directory: ${cursor}`);
  }

  await access(cursor, fsConstants.W_OK);
}

export async function assertExistingPathTopology(
  root: string,
  relative: string,
) {
  const parts = relative.split("/");
  let cursor = root;

  for (let index = 0; index < parts.length; index++) {
    cursor = path.join(cursor, parts[index]);
    const info = await statOrNull(cursor);
    if (!info) return;

    if (info.isSymbolicLink()) {
      throw Error(`Symlink inside destination: ${cursor}`);
    }

    const final = index === parts.length - 1;
    if (!final && !info.isDirectory()) {
      throw Error(`Non-directory destination ancestor: ${cursor}`);
    }
    if (final && !info.isFile()) {
      throw Error(`Destination is not a file: ${cursor}`);
    }
  }
}
