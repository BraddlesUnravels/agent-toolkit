/**
 * Conservative, fail-closed readers for native agent identity values.
 * These functions intentionally implement only supported field forms, not
 * general YAML or TOML parsing.
 */

export function frontmatterIdentity(
  bytes: Buffer,
  field: string,
): string | undefined {
  const text = bytes.toString("utf8").replaceAll("\r\n", "\n");
  if (!text.startsWith("---\n")) return undefined;

  const end = text.indexOf("\n---\n", 4);
  if (end < 0) return undefined;

  const frontmatter = text.slice(4, end).split("\n");
  const firstContent = frontmatter
    .find((line) => line.trim() && !line.trimStart().startsWith("#"))
    ?.trimStart();
  if (
    frontmatter.some((line) => /^\s*<<\s*:/.test(line)) ||
    firstContent?.startsWith("{")
  ) {
    throw Error(`Cannot parse native ${field} frontmatter structure`);
  }
  for (let lineIndex = 0; lineIndex < frontmatter.length; lineIndex++) {
    const line = frontmatter[lineIndex];
    const match = line.match(
      new RegExp(
        `^\\s*${field.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*:\\s*(.*)$`,
      ),
    );
    if (!match) continue;

    const value = match[1].trim();
    if (!value) {
      const continuation: string[] = [];
      for (const next of frontmatter.slice(lineIndex + 1)) {
        if (!next.trim() || next.trimStart().startsWith("#")) continue;
        if (!/^\s/.test(next)) break;
        const scalar = next.trim().replace(/\s+#.*$/, "");
        if (
          !scalar ||
          scalar.startsWith("- ") ||
          scalar.startsWith("'") ||
          scalar.startsWith('"') ||
          scalar.startsWith(">") ||
          scalar.startsWith("|") ||
          /^[*!&[{]/.test(scalar) ||
          /^[-?:](?:\s|$)/.test(scalar)
        ) {
          throw Error(`Cannot parse native ${field} frontmatter scalar`);
        }
        continuation.push(scalar);
      }
      if (!continuation.length) {
        throw Error(`Cannot parse native ${field} frontmatter scalar`);
      }
      return continuation.join(" ");
    }
    if (value.startsWith('"')) {
      let closing = -1;
      for (let index = 1; index < value.length; index++) {
        if (value[index] !== '"') continue;
        let slashes = 0;
        for (let cursor = index - 1; value[cursor] === "\\"; cursor--)
          slashes++;
        if (slashes % 2 === 0) {
          closing = index;
          break;
        }
      }
      if (closing < 0) {
        throw Error(`Cannot parse native ${field} frontmatter scalar`);
      }
      const remainder = value.slice(closing + 1).trim();
      if (remainder && !remainder.startsWith("#")) {
        throw Error(`Cannot parse native ${field} frontmatter scalar`);
      }
      try {
        const parsed: unknown = JSON.parse(value.slice(0, closing + 1));
        return typeof parsed === "string" ? parsed : undefined;
      } catch {
        throw Error(`Cannot parse native ${field} frontmatter scalar`);
      }
    }
    if (value.startsWith("'")) {
      let closing = -1;
      for (let index = 1; index < value.length; index++) {
        if (value[index] !== "'") continue;
        if (value[index + 1] === "'") {
          index++;
          continue;
        }
        closing = index;
        break;
      }
      if (closing < 0) {
        throw Error(`Cannot parse native ${field} frontmatter scalar`);
      }
      const remainder = value.slice(closing + 1).trim();
      if (remainder && !remainder.startsWith("#")) {
        throw Error(`Cannot parse native ${field} frontmatter scalar`);
      }
      return value.slice(1, closing).replaceAll("''", "'");
    }
    if (value.startsWith(">") || value.startsWith("|"))
      throw Error(`Cannot parse native ${field} frontmatter scalar`);
    const scalar = value.replace(/\s+#.*$/, "");
    if (/^[*!&[{]/.test(scalar) || /^[-?:](?:\s|$)/.test(scalar)) {
      throw Error(`Cannot parse native ${field} frontmatter scalar`);
    }
    return scalar;
  }

  return undefined;
}

function decodeTomlBasicString(value: string, multiline = false) {
  let decoded = "";

  for (let index = 0; index < value.length; index++) {
    const character = value[index];
    if (character !== "\\") {
      decoded += character;
      continue;
    }

    const escape = value[++index];
    if (multiline && escape === "\n") {
      while (/[\t \n]/.test(value[index + 1] ?? "")) index++;
      continue;
    }
    const simple: Record<string, string> = {
      b: "\b",
      t: "\t",
      n: "\n",
      f: "\f",
      r: "\r",
      '"': '"',
      "\\": "\\",
    };
    if (escape in simple) {
      decoded += simple[escape];
      continue;
    }

    const length = escape === "u" ? 4 : escape === "U" ? 8 : 0;
    if (!length) throw Error(`Cannot parse TOML identity escape: \\${escape}`);
    const encoded = value.slice(index + 1, index + length + 1);
    if (!new RegExp(`^[0-9A-Fa-f]{${length}}$`).test(encoded)) {
      throw Error("Cannot parse TOML identity unicode escape");
    }
    decoded += String.fromCodePoint(Number.parseInt(encoded, 16));
    index += length;
  }

  return decoded;
}

function tomlStringIdentity(value: string) {
  const text = value.trimStart();
  const delimiter =
    text.startsWith('"""') || text.startsWith("'''")
      ? text.slice(0, 3)
      : text[0] === '"' || text[0] === "'"
        ? text[0]
        : undefined;
  if (!delimiter) throw Error("Cannot parse TOML identity scalar");

  const start = delimiter.length;
  const closing = text.indexOf(delimiter, start);
  if (closing < 0) throw Error("Cannot parse TOML identity scalar");
  const remainder = text.slice(closing + delimiter.length).trim();
  if (remainder && !remainder.startsWith("#")) {
    throw Error("Cannot parse TOML identity scalar");
  }

  const raw = text.slice(start, closing);
  const multiline = delimiter.length === 3;
  const normalized = multiline && raw.startsWith("\n") ? raw.slice(1) : raw;
  return delimiter.startsWith('"')
    ? decodeTomlBasicString(normalized, multiline)
    : normalized;
}

function tomlQuotedKey(value: string) {
  const quote = value[0];
  if (quote !== '"' && quote !== "'") return undefined;

  for (let index = 1; index < value.length; index++) {
    if (quote === '"' && value[index] === "\\") {
      index++;
      continue;
    }
    if (value[index] !== quote) continue;

    const raw = value.slice(1, index);
    return {
      key: quote === '"' ? decodeTomlBasicString(raw) : raw,
      rest: value.slice(index + 1),
    };
  }

  throw Error("Cannot parse TOML identity key");
}

function tomlAssignment(line: string) {
  const trimmed = line.trimStart();
  if (!trimmed || trimmed.startsWith("#")) return undefined;
  if (trimmed.startsWith("[")) return { table: true } as const;

  const quoted = tomlQuotedKey(trimmed);
  if (quoted) {
    const match = quoted.rest.match(/^\s*=(.*)$/);
    if (!match) return undefined;
    return { key: quoted.key, value: match[1] };
  }

  const match = trimmed.match(/^([A-Za-z0-9_-]+)\s*=(.*)$/);
  return match ? { key: match[1], value: match[2] } : undefined;
}

export function tomlIdentity(
  bytes: Buffer,
  field: string,
): string | undefined {
  const text = bytes.toString("utf8").replaceAll("\r\n", "\n");
  const lines = text.split("\n");

  for (let index = 0; index < lines.length; index++) {
    const assignment = tomlAssignment(lines[index]);
    if (!assignment) continue;
    if ("table" in assignment) return undefined;
    if (assignment.key !== field) continue;

    let expression = assignment.value;
    if (
      !expression.trimStart().startsWith('"""') &&
      !expression.trimStart().startsWith("'''")
    ) {
      return tomlStringIdentity(expression);
    }

    for (
      let continuation = index + 1;
      continuation < lines.length;
      continuation++
    ) {
      expression += `\n${lines[continuation]}`;
      const delimiter = expression.trimStart().slice(0, 3);
      if (
        expression.trimStart().indexOf(delimiter, delimiter.length) >=
        delimiter.length
      ) {
        break;
      }
    }
    return tomlStringIdentity(expression);
  }

  return undefined;
}
