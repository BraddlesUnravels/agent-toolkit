import { COMPONENT_ID } from "./constants";

export function validateComponentId(id: unknown, location: string): string {
  if (typeof id !== "string" || !COMPONENT_ID.test(id)) {
    throw Error(`Invalid component ID: ${location}`);
  }
  return id;
}

export function validateRelativeResource(path: string, location: string) {
  if (
    typeof path !== "string" ||
    !path ||
    path.includes("\\") ||
    path.includes("\0") ||
    path.startsWith("/") ||
    path
      .split("/")
      .some(
        (part) => !part || part === "." || part === ".." || part.includes(":"),
      )
  ) {
    throw Error(`Unsafe component resource: ${location}/${path}`);
  }

  return path;
}
