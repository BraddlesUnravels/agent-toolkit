/**
 * Conservative, fail-closed readers for native agent identity values.
 * These functions intentionally implement only supported field forms, not
 * general YAML or TOML parsing.
 */

function frontmatterFieldValue(line: string, field: string) {
  const quoted = line.match(/^\s*"((?:\\.|[^"\\])*)"\s*:\s*(.*)$/);
  if (quoted) {
    if (quoted[1].includes("\\")) {
      throw Error(`Cannot parse native ${field} frontmatter key`);
    }
    return quoted[1] === field ? quoted[2] : undefined;
  }

  const literal = line.match(/^\s*'((?:''|[^'])*)'\s*:\s*(.*)$/);
  if (literal) {
    if (literal[1].includes("''")) {
      throw Error(`Cannot parse native ${field} frontmatter key`);
    }
    return literal[1] === field ? literal[2] : undefined;
  }

  const escapedField = field.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return line.match(new RegExp(`^\\s*${escapedField}\\s*:\\s*(.*)$`))?.[1];
}

function frontmatterScalar(
  frontmatter: string[],
  lineIndex: number,
  field: string,
) {
  const value = frontmatterFieldValue(frontmatter[lineIndex], field);
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed) {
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
  if (trimmed.startsWith('"')) {
    let closing = -1;
    for (let index = 1; index < trimmed.length; index++) {
      if (trimmed[index] !== '"') continue;
      let slashes = 0;
      for (let cursor = index - 1; trimmed[cursor] === "\\"; cursor--)
        slashes++;
      if (slashes % 2 === 0) {
        closing = index;
        break;
      }
    }
    if (closing < 0) {
      throw Error(`Cannot parse native ${field} frontmatter scalar`);
    }
    const remainder = trimmed.slice(closing + 1).trim();
    if (remainder && !remainder.startsWith("#")) {
      throw Error(`Cannot parse native ${field} frontmatter scalar`);
    }
    try {
      const parsed: unknown = JSON.parse(trimmed.slice(0, closing + 1));
      return typeof parsed === "string" ? parsed : undefined;
    } catch {
      throw Error(`Cannot parse native ${field} frontmatter scalar`);
    }
  }
  if (trimmed.startsWith("'")) {
    let closing = -1;
    for (let index = 1; index < trimmed.length; index++) {
      if (trimmed[index] !== "'") continue;
      if (trimmed[index + 1] === "'") {
        index++;
        continue;
      }
      closing = index;
      break;
    }
    if (closing < 0) {
      throw Error(`Cannot parse native ${field} frontmatter scalar`);
    }
    const remainder = trimmed.slice(closing + 1).trim();
    if (remainder && !remainder.startsWith("#")) {
      throw Error(`Cannot parse native ${field} frontmatter scalar`);
    }
    return trimmed.slice(1, closing).replaceAll("''", "'");
  }
  if (trimmed.startsWith(">") || trimmed.startsWith("|"))
    throw Error(`Cannot parse native ${field} frontmatter scalar`);
  const scalar = trimmed.replace(/\s+#.*$/, "");
  if (/^[*!&[{]/.test(scalar) || /^[-?:](?:\s|$)/.test(scalar)) {
    throw Error(`Cannot parse native ${field} frontmatter scalar`);
  }
  return scalar;
}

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
    frontmatter.some((line) => /^\s*(?:<<\s*:|\?)(?:\s|$)/.test(line)) ||
    firstContent?.startsWith("{")
  ) {
    throw Error(`Cannot parse native ${field} frontmatter structure`);
  }

  let identity: string | undefined;
  let declared = false;
  for (let lineIndex = 0; lineIndex < frontmatter.length; lineIndex++) {
    const parsed = frontmatterScalar(frontmatter, lineIndex, field);
    if (parsed === undefined) continue;
    if (declared) {
      throw Error(`Cannot parse native ${field} frontmatter structure`);
    }
    declared = true;
    identity = parsed;
  }
  return identity;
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

function tomlStringDelimiter(text: string) {
  return text.startsWith('"""') || text.startsWith("'''")
    ? text.slice(0, 3)
    : text[0] === '"' || text[0] === "'"
      ? text[0]
      : undefined;
}

function findBasicStringEnd(text: string, start: number, delimiter: string) {
  const quote = delimiter[0];
  const multiline = delimiter.length === 3;

  for (let index = start; index < text.length; index++) {
    const character = text[index];
    if (quote === '"' && character === "\\") {
      const escaped = text[index + 1];
      if (!multiline && (escaped === "\n" || escaped === "\r")) {
        throw Error("Cannot parse TOML identity scalar");
      }
      index++;
      continue;
    }
    if (!multiline && (character === "\n" || character === "\r")) {
      throw Error("Cannot parse TOML identity scalar");
    }
    if (character !== quote) continue;

    if (!multiline) return index;
    let run = 1;
    while (text[index + run] === quote) run++;
    if (run >= 6) throw Error("Cannot parse TOML identity scalar");
    if (run >= 3) return index + run - 3;
    index += run - 1;
  }

  return undefined;
}

function tomlStringIdentity(value: string) {
  const text = value.trimStart();
  const delimiter = tomlStringDelimiter(text);
  if (!delimiter) throw Error("Cannot parse TOML identity scalar");

  const start = delimiter.length;
  const closing = findBasicStringEnd(text, start, delimiter);
  if (closing === undefined) {
    throw Error("Cannot parse TOML identity scalar");
  }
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

export function tomlIdentity(bytes: Buffer, field: string): string | undefined {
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

    for (let continuation = index + 1; ; continuation++) {
      const trimmed = expression.trimStart();
      const delimiter = tomlStringDelimiter(trimmed);
      if (
        delimiter &&
        findBasicStringEnd(trimmed, delimiter.length, delimiter) !== undefined
      ) {
        break;
      }
      if (continuation >= lines.length) break;
      expression += `\n${lines[continuation]}`;
    }
    return tomlStringIdentity(expression);
  }

  return undefined;
}
