import { splitYamlInline } from "./yaml";

export function validateGlob(pattern: unknown, location: string): string {
  if (
    typeof pattern !== "string" ||
    !pattern ||
    pattern.includes("\\") ||
    // Control characters are rejected deliberately.
    // eslint-disable-next-line no-control-regex
    /[\x00-\x1f\x7f]/.test(pattern) ||
    pattern.startsWith("/") ||
    pattern.startsWith("./") ||
    pattern.split("/").some((part) => part === "." || part === "..") ||
    pattern.includes("//")
  ) {
    throw Error(`Invalid glob pattern at ${location}: ${String(pattern)}`);
  }

  const stack = [];

  for (const char of pattern) {
    if (char === "{" || char === "[") stack.push(char);
    if (char === "}" || char === "]") {
      const expected = char === "}" ? "{" : "[";
      if (stack.pop() !== expected) {
        throw Error(`Unbalanced glob pattern at ${location}: ${pattern}`);
      }
    }
  }

  if (stack.length || /{\s*}/.test(pattern) || /\[\s*\]/.test(pattern)) {
    throw Error(`Invalid glob pattern at ${location}: ${pattern}`);
  }

  try {
    for (const expanded of expandBraces(pattern)) {
      new RegExp(`^(?:${globExpression(expanded)})$`);
    }
  } catch {
    throw Error(`Invalid glob pattern at ${location}: ${pattern}`);
  }

  return pattern;
}

export function expandBraces(pattern: string): string[] {
  const open = pattern.indexOf("{");
  if (open < 0) return [pattern];

  let depth = 0;
  let close = -1;

  for (let index = open; index < pattern.length; index++) {
    if (pattern[index] === "{") depth++;
    if (pattern[index] === "}") {
      depth--;
      if (depth === 0) {
        close = index;
        break;
      }
    }
  }

  if (close < 0) return [pattern];

  const alternatives = splitYamlInline(pattern.slice(open + 1, close));
  if (!alternatives.length) return [pattern];

  return alternatives.flatMap((alternative) =>
    expandBraces(
      `${pattern.slice(0, open)}${alternative}${pattern.slice(close + 1)}`,
    ),
  );
}

export function globExpression(pattern: string) {
  let expression = "";

  for (let index = 0; index < pattern.length; index++) {
    const char = pattern[index];

    if (char === "*" && pattern[index + 1] === "*") {
      while (pattern[index + 1] === "*") index++;

      if (pattern[index + 1] === "/") {
        expression += "(?:[^/]+/)*";
        index++;
      } else {
        expression += ".*";
      }
    } else if (char === "*") {
      expression += "[^/]*";
    } else if (char === "?") {
      expression += "[^/]";
    } else if (char === "[") {
      const close = pattern.indexOf("]", index + 1);
      if (close > index + 1) {
        let content = pattern.slice(index + 1, close);
        const negated = content.startsWith("!");
        if (negated) content = content.slice(1);

        if (!content || content.includes("[")) {
          throw Error("Invalid glob character class");
        }

        for (
          let classIndex = 1;
          classIndex < content.length - 1;
          classIndex++
        ) {
          if (content[classIndex] !== "-") continue;

          const rangeStart = content.codePointAt(classIndex - 1) as number;
          const rangeEnd = content.codePointAt(classIndex + 1) as number;
          if (rangeStart > rangeEnd) {
            throw Error("Invalid glob character range");
          }
        }

        if (content.startsWith("^")) {
          content = `\\${content}`;
        }

        expression += `[${negated ? "^" : ""}${content}]`;
        index = close;
      } else {
        expression += "\\[";
      }
    } else {
      expression += char.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
    }
  }

  return `(?:${expression})`;
}

/**
 * Evaluate the canonical POSIX-style glob interpretation.
 *
 * @param {string} pattern
 * @param {string} candidate
 * @returns {boolean}
 */
export function matchesToolkitGlob(pattern: string, candidate: string) {
  validateGlob(pattern, "matchesToolkitGlob");

  if (
    typeof candidate !== "string" ||
    !candidate ||
    candidate.startsWith("/") ||
    candidate.includes("\\") ||
    candidate.split("/").includes("..")
  ) {
    return false;
  }

  const expressions = expandBraces(pattern).map(globExpression);
  return new RegExp(`^(?:${expressions.join("|")})$`).test(candidate);
}
