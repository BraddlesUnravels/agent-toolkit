import path from "node:path";
import { readdir, readFile } from "node:fs/promises";

import type {
  RenderResult,
  RenderTarget,
  TargetState,
} from "../contracts/types";
import { validateRenderResult } from "../contracts/render-result";
import { isProtectedPath, managedPath } from "../shared/paths";
import { MANIFEST } from "./constants";
import {
  assertExistingPathTopology,
  assertNoCaseCollision,
  assertWritable,
  destination,
  physicalDirectory,
} from "./fs";
import { readManifest } from "./manifest-store";
import { frontmatterIdentity, tomlIdentity } from "./native-identity";
import { assertPlannedTopology } from "./topology";

async function assertSafeDestination(
  root: string,
  relative: string,
  allowedPaths: readonly string[],
  writable: boolean,
) {
  await destination(root, relative, allowedPaths);
  await assertNoCaseCollision(root, relative);
  await assertExistingPathTopology(root, relative);
  if (writable) await assertWritable(root, relative);
}

async function physicalRoot(target: RenderTarget, roots: Map<string, string>) {
  if (!path.isAbsolute(target.root)) {
    throw Error(`Target root must be absolute: ${target.root}`);
  }

  const root = await physicalDirectory(target.root);
  const rootKey = root.toLowerCase();

  if (roots.has(rootKey)) {
    throw Error(
      `Rendered targets resolve to the same or case-colliding root: ` +
        `${roots.get(rootKey)} and ${root}`,
    );
  }
  roots.set(rootKey, root);

  return root;
}

function identityMessagePath(value: string) {
  let safe = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    safe +=
      code > 0x1f && (code < 0x7f || code > 0x9f)
        ? character
        : `\\u${code.toString(16).padStart(4, "0")}`;
  }
  return safe;
}

async function assertNoIdentityCollision(
  target: RenderTarget,
  manifest: TargetState["manifest"],
) {
  for (const claim of target.identityClaims ?? []) {
    const directory = path.join(
      target.root,
      ...claim.directory.split("/").filter(Boolean),
    );
    const pending = manifest.pending?.path;
    const expected = new Set(claim.values.map((value) => value.toLowerCase()));
    const entries: Array<{ full: string; relative: string }> = [];

    const visit = async (current: string, relativePrefix: string) => {
      let children;
      try {
        children = await readdir(current, { withFileTypes: true });
      } catch (error) {
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === "ENOENT"
        ) {
          return;
        }
        throw error;
      }

      for (const child of children) {
        if (
          child.isSymbolicLink() ||
          (!child.isDirectory() && !child.isFile())
        ) {
          continue;
        }

        const full = path.join(current, child.name);
        const relative = `${relativePrefix}${child.name}`;
        if (child.isDirectory()) await visit(full, `${relative}/`);
        else if (
          claim.extensions.some((extension) =>
            child.name.toLowerCase().endsWith(extension.toLowerCase()),
          )
        ) {
          entries.push({
            full,
            relative: `${claim.directory}${relative}`,
          });
        }
      }
    };

    await visit(directory, "");

    for (const entry of entries) {
      if (
        target.files.has(entry.relative) ||
        Object.hasOwn(manifest.files, entry.relative) ||
        pending === entry.relative
      ) {
        continue;
      }

      const bytes = await readFile(entry.full);
      let identity: string | undefined;
      try {
        identity =
          claim.format === "toml"
            ? tomlIdentity(bytes, claim.field)
            : frontmatterIdentity(bytes, claim.field);
      } catch (cause) {
        const detail = cause instanceof Error ? cause.message : String(cause);
        throw Error(
          `Cannot read native ${claim.field} from ${identityMessagePath(entry.relative)} in ${identityMessagePath(target.root)}: ${detail}. ` +
            `Fix the file's frontmatter/TOML or move it out of ${identityMessagePath(claim.directory)}, then rerun.`,
          { cause },
        );
      }
      if (identity && expected.has(identity.toLowerCase())) {
        throw Error(
          `Native ${claim.field} collision: ${identityMessagePath(entry.relative)} declares ${JSON.stringify(identity)}`,
        );
      }
    }
  }
}

async function prepareTarget(
  target: RenderTarget,
  root: string,
  writable: boolean,
): Promise<TargetState> {
  const physicalTarget: RenderTarget = {
    ...target,
    root,
    files: new Map(target.files),
    resources: new Set(target.resources),
    protectedPaths: [...(target.protectedPaths ?? [])],
  };
  const { allowedPaths } = physicalTarget;

  for (const [name] of physicalTarget.files) {
    managedPath(name);

    if (isProtectedPath(physicalTarget, name)) {
      throw Error(`Adapter attempted to manage a protected path: ${name}`);
    }

    await assertSafeDestination(root, name, allowedPaths, writable);
  }

  await destination(root, MANIFEST, allowedPaths);
  await assertExistingPathTopology(root, MANIFEST);
  if (writable) await assertWritable(root, MANIFEST);

  const manifest = await readManifest(physicalTarget);
  const recorded = Object.keys(manifest.files);
  if (manifest.pending) recorded.push(manifest.pending.path);

  for (const name of recorded) {
    await assertSafeDestination(root, name, allowedPaths, writable);
  }

  await assertNoIdentityCollision(physicalTarget, manifest);

  return { target: physicalTarget, manifest };
}

/**
 * Resolve physical roots and validate every destination, manifest and journal
 * before any write. Returns one state per rendered target.
 */
export async function prepareLifecycleTargets(
  result: RenderResult,
  {
    writable = false,
    requireCompatibility = true,
  }: { writable?: boolean; requireCompatibility?: boolean } = {},
): Promise<TargetState[]> {
  validateRenderResult(result, { requireCompatibility });
  const roots = new Map<string, string>();
  const states: TargetState[] = [];

  for (const target of result.targets) {
    const root = await physicalRoot(target, roots);
    states.push(await prepareTarget(target, root, writable));
  }

  assertPlannedTopology(states);

  return states;
}
