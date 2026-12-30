import { assertRecord } from "./assert";

export type YamlValue =
  null | boolean | number | string | YamlValue[] | { [key: string]: YamlValue };

type YamlMap = { [key: string]: YamlValue };
type YamlLine = { text: string; index: number };

function indentOf(text: string) {
  return (/^ */.exec(text) as RegExpExecArray)[0].length;
}

export function splitYamlInline(value: string): string[] {
  const result: string[] = [];
  let quote: string | null = null;
  let braces = 0;
  let brackets = 0;
  let start = 0;

  for (let index = 0; index < value.length; index++) {
    const char = value[index];

    if (quote) {
      if (char === quote && value[index - 1] !== "\\") quote = null;
      continue;
    }

    if (char === "'" || char === '"') {
      quote = char;
    } else if (char === "{") {
      braces++;
    } else if (char === "}") {
      braces--;
    } else if (char === "[") {
      brackets++;
    } else if (char === "]") {
      brackets--;
    } else if (char === "," && braces === 0 && brackets === 0) {
      result.push(value.slice(start, index).trim());
      start = index + 1;
    }

    if (braces < 0 || brackets < 0) {
      throw Error("Unbalanced YAML collection");
    }
  }

  if (quote || braces !== 0 || brackets !== 0) {
    throw Error("Unbalanced YAML collection");
  }

  result.push(value.slice(start).trim());
  return result;
}

export function parseYamlScalar(value: string, location: string): YamlValue {
  const trimmed = value.trim();

  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (
    trimmed === "null" ||
    trimmed === "Null" ||
    trimmed === "NULL" ||
    trimmed === "~"
  ) {
    return null;
  }

  if (
    /^[-+]?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?$/.test(trimmed) &&
    Number.isFinite(Number(trimmed))
  ) {
    return Number(trimmed);
  }

  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    const body = trimmed.slice(1, -1).trim();
    if (!body) return [];
    return splitYamlInline(body).map((item) =>
      parseYamlScalar(item, `${location}[]`),
    );
  }

  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    const body = trimmed.slice(1, -1).trim();
    const result = Object.create(null) as YamlMap;

    for (const part of body ? splitYamlInline(body) : []) {
      const match = /^([\w-]+):(?:\s*(.*))?$/.exec(part);
      if (!match) throw Error(`Invalid inline YAML object: ${location}`);
      if (Object.hasOwn(result, match[1])) {
        throw Error(`Duplicate metadata field ${match[1]}: ${location}`);
      }
      result[match[1]] = parseYamlScalar(match[2] || "", location);
    }

    return result;
  }

  if (trimmed.startsWith('"')) {
    if (!trimmed.endsWith('"') || trimmed.length < 2) {
      throw Error(`Invalid quoted YAML string: ${location}`);
    }

    try {
      return JSON.parse(trimmed) as string;
    } catch {
      throw Error(`Invalid quoted YAML string: ${location}`);
    }
  }

  if (trimmed.startsWith("'")) {
    if (!trimmed.endsWith("'") || trimmed.length < 2) {
      throw Error(`Invalid quoted YAML string: ${location}`);
    }
    return trimmed.slice(1, -1).replaceAll("''", "'");
  }

  if (trimmed.endsWith('"') || trimmed.endsWith("'")) {
    throw Error(`Invalid quoted YAML string: ${location}`);
  }

  if (
    !trimmed ||
    trimmed.startsWith("- ") ||
    trimmed.includes("\0") ||
    /^[>|!&*%@`]/.test(trimmed)
  ) {
    throw Error(`Unsupported YAML value: ${location}`);
  }

  return trimmed;
}

export function parseMetadataYaml(source: string, location: string) {
  const lines = source
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((text, index): YamlLine => ({ text, index }))
    .filter(({ text }) => {
      const trimmed = text.trim();
      return trimmed && !trimmed.startsWith("#");
    });

  function parseBlock(
    at: number,
    indent: number,
  ): [YamlValue | undefined, number] {
    if (at >= lines.length) return [undefined, at];

    const first = lines[at];
    const firstIndent = indentOf(first.text);

    if (firstIndent !== indent) {
      throw Error(
        `Invalid YAML indentation at line ${first.index + 1}: ${location}`,
      );
    }

    const sequence = first.text.slice(indent).startsWith("- ");

    if (sequence) {
      const values: YamlValue[] = [];

      while (at < lines.length) {
        const line = lines[at];
        const currentIndent = indentOf(line.text);
        if (currentIndent < indent) break;
        if (
          currentIndent !== indent ||
          !line.text.slice(indent).startsWith("- ")
        ) {
          throw Error(
            `Invalid YAML sequence at line ${line.index + 1}: ${location}`,
          );
        }

        const value = line.text.slice(indent + 2).trim();
        if (value) {
          values.push(parseYamlScalar(value, `${location}:${line.index + 1}`));
          at++;
        } else {
          const [child, next] = parseBlock(at + 1, indent + 2);
          if (child === undefined) {
            throw Error(`Missing YAML sequence value: ${location}`);
          }
          values.push(child);
          at = next;
        }
      }

      return [values, at];
    }

    const value = Object.create(null) as YamlMap;

    while (at < lines.length) {
      const line = lines[at];
      const currentIndent = indentOf(line.text);
      if (currentIndent < indent) break;
      if (currentIndent !== indent) {
        throw Error(
          `Invalid YAML indentation at line ${line.index + 1}: ${location}`,
        );
      }

      const pair = /^([\w-]+):(?:\s*(.*?))?\s*$/.exec(line.text.slice(indent));

      if (!pair) {
        throw Error(
          `Invalid YAML mapping at line ${line.index + 1}: ${location}`,
        );
      }

      if (Object.hasOwn(value, pair[1])) {
        throw Error(`Duplicate metadata field ${pair[1]}: ${location}`);
      }

      if (pair[2]) {
        value[pair[1]] = parseYamlScalar(
          pair[2],
          `${location}:${line.index + 1}`,
        );
        at++;
        continue;
      }

      const [child, next] = parseBlock(at + 1, indent + 2);
      if (child === undefined) {
        throw Error(`Missing YAML value for ${pair[1]}: ${location}`);
      }
      value[pair[1]] = child;
      at = next;
    }

    return [value, at];
  }

  if (!lines.length) throw Error(`Empty metadata: ${location}`);

  const [metadata, consumed] = parseBlock(0, 0);
  if (consumed !== lines.length) throw Error(`Invalid metadata: ${location}`);
  return assertRecord(metadata, location);
}
