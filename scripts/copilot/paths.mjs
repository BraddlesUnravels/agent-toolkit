import { homedir } from "node:os";
import path from "node:path";
import { lstat, realpath, stat } from "node:fs/promises";

export async function resolveCopilotPaths({
  scope,
  repo,
  env = process.env,
} = {}) {
  if (scope !== "user" && scope !== "project") {
    throw new Error('Scope must be "user" or "project".');
  }

  let root;

  if (scope === "user") {
    if (repo !== undefined) {
      throw new Error("A repository path is not valid for user scope.");
    }

    const configuredHome = env.COPILOT_HOME;

    if (configuredHome) {
      if (!path.isAbsolute(configuredHome)) {
        throw new Error("COPILOT_HOME must be an absolute path.");
      }

      root = path.resolve(configuredHome);
    } else {
      root = path.join(homedir(), ".copilot");
    }
  } else {
    if (!repo || !path.isAbsolute(repo)) {
      throw new Error("Project scope requires an absolute repository path.");
    }

    const repository = await realpath(repo);
    const info = await stat(repository);

    if (!info.isDirectory()) {
      throw new Error("Repository path is not a directory.");
    }

    root = path.join(repository, ".github");
  }

  return Object.freeze({
    scope,
    root,
    agents: path.join(root, "agents"),
    skills: path.join(root, "skills"),
    instructions: path.join(root, "instructions"),
    baseline: path.join(root, "copilot-instructions.md"),
    manifest: path.join(root, ".agent-toolkit", "manifest.json"),
  });
}

export async function assertSafeDestination(root, relativePath) {
  const parts = validateRelativePath(relativePath);
  const destination = path.join(root, ...parts);

  let current = root;

  await rejectSymlink(current);

  for (const part of parts) {
    current = path.join(current, part);
    await rejectSymlink(current);
  }

  return destination;
}

export function validateComponentId(id) {
  if (typeof id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
    throw new Error(`Invalid component ID: ${String(id)}`);
  }

  return id;
}

function validateRelativePath(value) {
  if (
    typeof value !== "string" ||
    !value ||
    value.includes("\\") ||
    value.includes("\0") ||
    value.startsWith("/")
  ) {
    throw new Error("Invalid relative destination path.");
  }

  const parts = value.split("/");

  if (
    parts.some(
      (part) =>
        part === "" || part === "." || part === ".." || part.includes(":"),
    )
  ) {
    throw new Error("Unsafe destination path.");
  }

  return parts;
}

async function rejectSymlink(location) {
  try {
    const info = await lstat(location);

    if (info.isSymbolicLink()) {
      throw new Error(`Symlink destination is not permitted: ${location}`);
    }
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }
}
