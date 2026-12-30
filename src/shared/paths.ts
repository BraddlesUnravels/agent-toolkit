import path from "node:path";

export function managedPath(name: unknown): string {
  if (
    typeof name !== "string" ||
    !/^[^\0]+$/.test(name) ||
    name.includes("\\") ||
    name.startsWith("/") ||
    name
      .split("/")
      .some(
        (part) => !part || part === "." || part === ".." || part.includes(":"),
      )
  ) {
    throw Error(`Unsafe file path: ${String(name)}`);
  }

  return name;
}

export function isProtectedPath(
  target: { protectedPaths?: string[] },
  name: string,
) {
  const basename = path.posix.basename(name).toLowerCase();
  if (
    ["agents.md", "claude.md", "settings"].includes(basename) ||
    basename.startsWith("settings.")
  ) {
    return true;
  }

  return (target.protectedPaths ?? []).some(
    (protectedPath) =>
      name === protectedPath || name.startsWith(`${protectedPath}/`),
  );
}

export function pathContains(parent: string, child: string) {
  const relative = path.relative(parent, child);
  return (
    relative === "" ||
    (relative !== ".." &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative))
  );
}
