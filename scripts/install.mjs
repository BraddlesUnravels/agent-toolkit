import { createHash, randomUUID } from "node:crypto";
import {
  link,
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  rmdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const SOURCE = fileURLToPath(new URL("..", import.meta.url));
const DEFAULT_GITHUB = "BraddlesUnravels/agent-toolkit";
const DEFAULT_REF = "main";

const MANIFEST = ".agent-toolkit/manifest.json";
const SHA256 = /^[a-f0-9]{64}$/;
const COMPONENT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CAPABILITIES = new Set([
  "read",
  "search",
  "edit",
  "execute",
  "delegate",
  "web",
]);
const SKILL_METADATA_KEYS = new Set([
  "name",
  "description",
  "license",
  "compatibility",
  "metadata",
  "allowed-tools",
]);

/**
 * @typedef {{ path: string, bytes: Buffer, sha256: string }} ToolkitResource
 * @typedef {{ path: string, sha256: string }} ToolkitProvenance
 * @typedef {{
 *   id: string,
 *   name: string,
 *   description: string,
 *   invocation: { automatic: boolean, explicit: boolean },
 *   tools: { mode: "inherit" } | { mode: "allowlist", capabilities: string[] },
 *   instructions: { inherit: boolean },
 *   body: Buffer,
 *   resources: ToolkitResource[],
 *   source: ToolkitProvenance
 * }} ToolkitAgent
 * @typedef {{
 *   id: string,
 *   category: string | undefined,
 *   activation:
 *     | { kind: "global" }
 *     | { kind: "paths", patterns: string[] },
 *   body: Buffer,
 *   resources: ToolkitResource[],
 *   source: ToolkitProvenance
 * }} ToolkitStandard
 * @typedef {{
 *   name: string,
 *   description: string,
 *   metadata: Record<string, unknown>,
 *   principal: Buffer,
 *   body: Buffer,
 *   resources: ToolkitResource[],
 *   source: ToolkitProvenance
 * }} ToolkitSkill
 * @typedef {{
 *   version: 1,
 *   source: { revision: string },
 *   agents: ToolkitAgent[],
 *   standards: ToolkitStandard[],
 *   skills: ToolkitSkill[]
 * }} ToolkitIR
 */

const help = `Usage:
  node install.mjs install --scope user|project [--repo ABSOLUTE_PATH] [--dry-run]
  node install.mjs install --scope user|project [--repo ABSOLUTE_PATH] [--github OWNER/REPO] [--ref BRANCH_TAG_OR_SHA] [--dry-run]
  node install.mjs status|verify|uninstall --scope user|project [--repo ABSOLUTE_PATH] [--dry-run for uninstall]

A complete local checkout is used when present; otherwise files are fetched from
BraddlesUnravels/agent-toolkit@main. Override with --github and/or --ref.
Private repositories are not supported.`;

function parseArgs(argv) {
  const [command, ...args] = argv;

  if (command === "help" || command === "--help" || !command) {
    return { command: "help" };
  }

  if (!["install", "status", "verify", "uninstall"].includes(command)) {
    throw Error(help);
  }

  const options = { command, dryRun: false };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (["--scope", "--repo", "--github", "--ref"].includes(arg)) {
      const value = args[++i];

      if (!value || value.startsWith("--")) {
        throw Error(`Missing value for ${arg}`);
      }

      const key = arg === "--ref" ? "ref" : arg.slice(2);

      if (options[key] !== undefined) {
        throw Error(`Duplicate argument: ${arg}`);
      }

      options[key] = value;
    } else {
      throw Error(`Unknown argument: ${arg}`);
    }
  }

  if (!["user", "project"].includes(options.scope)) {
    throw Error("--scope must be user or project");
  }

  if (options.scope === "project" && !options.repo) {
    throw Error("--repo is required for project scope");
  }

  if (options.repo && !path.isAbsolute(options.repo)) {
    throw Error("--repo must be an absolute path");
  }

  if (options.scope === "user" && options.repo) {
    throw Error("--repo only applies to project scope");
  }

  if (options.dryRun && !["install", "uninstall"].includes(command)) {
    throw Error("--dry-run only applies to install/uninstall");
  }

  if (options.command !== "install" && (options.github || options.ref)) {
    throw Error("--github and --ref only apply to install");
  }

  if (options.github) {
    const [owner, repository] = options.github.split("/");

    if (
      !/^[A-Za-z0-9-]+$/.test(owner ?? "") ||
      !/^[A-Za-z0-9_.-]+$/.test(repository ?? "") ||
      repository === "." ||
      repository === ".."
    ) {
      throw Error("--github must be OWNER/REPO");
    }
  }

  if (
    options.ref &&
    (!/^[\w./-]+$/.test(options.ref) || options.ref.includes(".."))
  ) {
    throw Error("Invalid Git ref");
  }

  return options;
}

async function statOrNull(location) {
  try {
    return await lstat(location);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function physicalDirectory(location) {
  let cursor = path.resolve(location);
  const missing = [];

  while (true) {
    try {
      const resolved = await realpath(cursor);

      if (!(await lstat(resolved)).isDirectory()) {
        throw Error(`Not a directory: ${cursor}`);
      }

      return path.join(resolved, ...missing.reverse());
    } catch (error) {
      if (error.code !== "ENOENT") throw error;

      const entry = await statOrNull(cursor);

      if (entry?.isSymbolicLink()) {
        throw Error(`Broken directory symlink: ${cursor}`);
      }

      const parent = path.dirname(cursor);

      if (parent === cursor) {
        throw Error(`Cannot resolve directory: ${location}`);
      }

      missing.push(path.basename(cursor));
      cursor = parent;
    }
  }
}

async function targetRoot(options) {
  if (options.scope === "project") {
    const repo = path.resolve(options.repo);

    if (!(await statOrNull(repo))?.isDirectory()) {
      throw Error(`Repository directory does not exist: ${repo}`);
    }

    return physicalDirectory(path.join(repo, ".github"));
  }

  const home = process.env.COPILOT_HOME || path.join(homedir(), ".copilot");

  if (!path.isAbsolute(home)) {
    throw Error("COPILOT_HOME must be an absolute path");
  }

  return physicalDirectory(home);
}

function managedPath(name) {
  if (
    typeof name !== "string" ||
    !/^(agents|skills|instructions)\//.test(name) ||
    name.includes("\\") ||
    name.includes("\0") ||
    name
      .split("/")
      .some(
        (part) => !part || part === "." || part === ".." || part.includes(":"),
      )
  ) {
    throw Error(`Unsafe file path: ${name}`);
  }

  return name;
}

async function destination(root, relative) {
  if (relative !== MANIFEST) managedPath(relative);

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

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function compareText(left, right) {
  const leftPoints = [...left].map((char) => char.codePointAt(0));
  const rightPoints = [...right].map((char) => char.codePointAt(0));
  const length = Math.min(leftPoints.length, rightPoints.length);

  for (let index = 0; index < length; index++) {
    if (leftPoints[index] < rightPoints[index]) return -1;
    if (leftPoints[index] > rightPoints[index]) return 1;
  }

  return leftPoints.length - rightPoints.length;
}

function assertRecord(value, location) {
  if (!isRecord(value)) throw Error(`Expected object: ${location}`);
  return value;
}

function assertKeys(value, { required = [], optional = [] }, location) {
  const record = assertRecord(value, location);
  const known = new Set([...required, ...optional]);

  for (const key of required) {
    if (!Object.hasOwn(record, key)) {
      throw Error(`Missing metadata field ${key}: ${location}`);
    }
  }

  for (const key of Object.keys(record)) {
    if (!known.has(key)) {
      throw Error(`Unknown metadata field ${key}: ${location}`);
    }
  }

  return record;
}

function assertString(value, location, allowEmpty = false) {
  if (typeof value !== "string" || (!allowEmpty && !value.trim())) {
    throw Error(`Invalid string: ${location}`);
  }

  return value;
}

function assertBoolean(value, location) {
  if (typeof value !== "boolean") {
    throw Error(`Invalid boolean: ${location}`);
  }

  return value;
}

function splitYamlInline(value) {
  const result = [];
  let quote = null;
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

function parseYamlScalar(value, location) {
  const trimmed = value.trim();

  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (trimmed === "null" || trimmed === "Null" || trimmed === "NULL" || trimmed === "~") {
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
    const result = Object.create(null);

    for (const part of body ? splitYamlInline(body) : []) {
      const match = /^([\w-]+):(?:\s*(.*))?$/.exec(part);
      if (!match) throw Error(`Invalid inline YAML object: ${location}`);
      if (Object.hasOwn(result, match[1])) {
        throw Error(`Duplicate metadata field ${match[1]}: ${location}`);
      }
      result[match[1]] = parseYamlScalar(match[2] ?? "", location);
    }

    return result;
  }

  if (trimmed.startsWith('"')) {
    if (!trimmed.endsWith('"') || trimmed.length < 2) {
      throw Error(`Invalid quoted YAML string: ${location}`);
    }

    try {
      return JSON.parse(trimmed);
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

function parseMetadataYaml(source, location) {
  const lines = source
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((text, index) => ({ text, index }))
    .filter(({ text }) => {
      const trimmed = text.trim();
      return trimmed && !trimmed.startsWith("#");
    });

  function parseBlock(at, indent) {
    if (at >= lines.length) return [undefined, at];

    const first = lines[at];
    const firstIndent = first.text.match(/^ */)[0].length;

    if (firstIndent !== indent) {
      throw Error(`Invalid YAML indentation at line ${first.index + 1}: ${location}`);
    }

    const sequence = first.text.slice(indent).startsWith("- ");

    if (sequence) {
      const values = [];

      while (at < lines.length) {
        const line = lines[at];
        const currentIndent = line.text.match(/^ */)[0].length;
        if (currentIndent < indent) break;
        if (currentIndent !== indent || !line.text.slice(indent).startsWith("- ")) {
          throw Error(`Invalid YAML sequence at line ${line.index + 1}: ${location}`);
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

    const value = Object.create(null);

    while (at < lines.length) {
      const line = lines[at];
      const currentIndent = line.text.match(/^ */)[0].length;
      if (currentIndent < indent) break;
      if (currentIndent !== indent) {
        throw Error(`Invalid YAML indentation at line ${line.index + 1}: ${location}`);
      }

      const pair = /^([\w-]+):(?:\s*(.*?))?\s*$/.exec(
        line.text.slice(indent),
      );

      if (!pair) {
        throw Error(`Invalid YAML mapping at line ${line.index + 1}: ${location}`);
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

function parseComponentMarkdown(bytes, location) {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  ) {
    throw Error(`BOM is not permitted in canonical frontmatter: ${location}`);
  }

  let text;

  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw Error(`Invalid UTF-8: ${location}`);
  }

  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);

  if (!match) {
    throw Error(`Frontmatter must start on line 1: ${location}`);
  }

  return {
    metadata: parseMetadataYaml(match[1], location),
    body: Buffer.from(
      bytes.subarray(Buffer.byteLength(text.slice(0, match[0].length), "utf8")),
    ),
  };
}

function validateComponentId(id, location) {
  if (typeof id !== "string" || !COMPONENT_ID.test(id)) {
    throw Error(`Invalid component ID: ${location}`);
  }
  return id;
}

function validateRelativeResource(path, location) {
  if (
    typeof path !== "string" ||
    !path ||
    path.includes("\\") ||
    path.includes("\0") ||
    path.startsWith("/") ||
    path
      .split("/")
      .some((part) => !part || part === "." || part === ".." || part.includes(":"))
  ) {
    throw Error(`Unsafe component resource: ${location}/${path}`);
  }

  return path;
}

function validateGlob(pattern, location) {
  if (
    typeof pattern !== "string" ||
    !pattern ||
    pattern.includes("\\") ||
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

function expandBraces(pattern) {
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

function globExpression(pattern) {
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

        for (let classIndex = 1; classIndex < content.length - 1; classIndex++) {
          if (content[classIndex] !== "-") continue;

          const rangeStart = content.codePointAt(classIndex - 1);
          const rangeEnd = content.codePointAt(classIndex + 1);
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
export function matchesToolkitGlob(pattern, candidate) {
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

function componentResources(entries, componentRoot, principal) {
  return [...entries]
    .filter(([path]) => path !== principal)
    .map(([path, bytes]) => {
      const resource = path.slice(`${componentRoot}/`.length);
      validateRelativeResource(resource, componentRoot);

      const basename = resource.split("/").at(-1);
      if (["AGENT.md", "STANDARD.md", "SKILL.md"].includes(basename)) {
        throw Error(`Unexpected nested principal: ${path}`);
      }

      return {
        path: resource,
        bytes: Buffer.from(bytes),
        sha256: sha256(bytes),
      };
    })
    .sort((left, right) => compareText(left.path, right.path));
}

function agentMetadata(metadata, directory, location) {
  const fields = assertKeys(
    metadata,
    {
      required: [
        "id",
        "name",
        "description",
        "invocation",
        "tools",
        "instructions",
      ],
    },
    location,
  );

  const id = validateComponentId(fields.id, location);
  if (id !== directory) {
    throw Error(`Agent directory does not match metadata ID: ${location}`);
  }

  const invocation = assertKeys(
    fields.invocation,
    { required: ["automatic", "explicit"] },
    `${location}.invocation`,
  );
  const tools = assertRecord(fields.tools, `${location}.tools`);
  const mode = tools.mode;

  if (mode === "inherit") {
    assertKeys(tools, { required: ["mode"] }, `${location}.tools`);
  } else if (mode === "allowlist") {
    assertKeys(
      tools,
      { required: ["mode", "capabilities"] },
      `${location}.tools`,
    );

    if (!Array.isArray(tools.capabilities) || !tools.capabilities.length) {
      throw Error(`Tool allowlist must not be empty: ${location}`);
    }

    const duplicates = new Set();

    for (const capability of tools.capabilities) {
      if (!CAPABILITIES.has(capability)) {
        throw Error(`Unknown tool capability ${String(capability)}: ${location}`);
      }
      if (duplicates.has(capability)) {
        throw Error(`Duplicate tool capability ${capability}: ${location}`);
      }
      duplicates.add(capability);
    }
  } else {
    throw Error(`Invalid tool mode ${String(mode)}: ${location}`);
  }

  const instructions = assertKeys(
    fields.instructions,
    { required: ["inherit"] },
    `${location}.instructions`,
  );

  return {
    id,
    name: assertString(fields.name, `${location}.name`),
    description: assertString(fields.description, `${location}.description`),
    invocation: {
      automatic: assertBoolean(
        invocation.automatic,
        `${location}.invocation.automatic`,
      ),
      explicit: assertBoolean(
        invocation.explicit,
        `${location}.invocation.explicit`,
      ),
    },
    tools:
      mode === "inherit"
        ? { mode: "inherit" }
        : { mode: "allowlist", capabilities: [...tools.capabilities] },
    instructions: {
      inherit: assertBoolean(
        instructions.inherit,
        `${location}.instructions.inherit`,
      ),
    },
  };
}

function standardMetadata(metadata, directory, location) {
  const fields = assertKeys(
    metadata,
    { required: ["id", "activation"], optional: ["category"] },
    location,
  );
  const id = validateComponentId(fields.id, location);

  if (id !== directory) {
    throw Error(`Standard directory does not match metadata ID: ${location}`);
  }

  if (fields.category !== undefined) {
    validateComponentId(
      assertString(fields.category, `${location}.category`),
      `${location}.category`,
    );
  }

  const activation = assertRecord(fields.activation, `${location}.activation`);

  if (activation.kind === "global") {
    assertKeys(activation, { required: ["kind"] }, `${location}.activation`);
  } else if (activation.kind === "paths") {
    assertKeys(
      activation,
      { required: ["kind", "patterns"] },
      `${location}.activation`,
    );

    if (!Array.isArray(activation.patterns) || !activation.patterns.length) {
      throw Error(`Path activation requires patterns: ${location}`);
    }

    const seen = new Set();

    for (const pattern of activation.patterns) {
      validateGlob(pattern, location);
      if (seen.has(pattern)) {
        throw Error(`Duplicate activation glob ${pattern}: ${location}`);
      }
      seen.add(pattern);
    }
  } else {
    throw Error(`Invalid activation kind: ${location}`);
  }

  return {
    id,
    category:
      fields.category === undefined ? undefined : String(fields.category),
    activation:
      activation.kind === "global"
        ? { kind: "global" }
        : { kind: "paths", patterns: [...activation.patterns] },
  };
}

function skillMetadata(metadata, directory, location) {
  const fields = assertKeys(
    metadata,
    {
      required: ["name", "description"],
      optional: [...SKILL_METADATA_KEYS].filter(
        (key) => key !== "name" && key !== "description",
      ),
    },
    location,
  );

  const name = validateComponentId(fields.name, `${location}.name`);
  if (name !== directory) {
    throw Error(`Skill directory does not match metadata name: ${location}`);
  }

  const description = assertString(
    fields.description,
    `${location}.description`,
  );

  for (const key of ["license", "compatibility", "allowed-tools"]) {
    if (fields[key] !== undefined) {
      assertString(fields[key], `${location}.${key}`);
    }
  }

  if (fields.metadata !== undefined) {
    const custom = assertRecord(fields.metadata, `${location}.metadata`);
    for (const [key, value] of Object.entries(custom)) {
      assertString(key, `${location}.metadata key`, false);
      assertString(value, `${location}.metadata.${key}`, true);
    }
  }

  return {
    name,
    description,
    metadata: { ...fields },
  };
}

function groupedComponents(files, root) {
  const grouped = new Map();

  for (const [name, bytes] of files) {
    if (!name.startsWith(`${root}/`)) continue;

    const parts = name.split("/");
    if (parts.length < 3) {
      throw Error(`Unexpected file in ${root}: ${name}`);
    }

    const directory = validateComponentId(parts[1], name);
    const key = `${root}/${directory}`;

    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push([name, bytes]);
  }

  return [...grouped].sort(([left], [right]) => compareText(left, right));
}

function requirePrincipal(entries, principal) {
  if (!entries.some(([name]) => name === principal)) {
    throw Error(`Missing principal file: ${principal}`);
  }
}

/**
 * Compile canonical component files into the adapter-neutral Toolkit IR.
 *
 * @param {Map<string, Buffer>} files
 * @param {{ revision?: string, expectedCounts?: { agents: number, standards: number, skills: number } }} [options]
 * @returns {ToolkitIR}
 */
export function compileToolkit(files, options = {}) {
  if (!(files instanceof Map)) throw TypeError("Toolkit source files must be a Map");

  const roots = new Set(["agents", "standards", "skills"]);

  for (const [name, bytes] of files) {
    validateRelativeResource(name, "source");
    if (!Buffer.isBuffer(bytes)) throw Error(`Source value is not bytes: ${name}`);
    if (!roots.has(name.split("/")[0])) {
      throw Error(`Non-canonical source file: ${name}`);
    }
  }

  const agents = groupedComponents(files, "agents").map(([root, entries]) => {
    const directory = root.split("/")[1];
    const principal = `${root}/AGENT.md`;
    requirePrincipal(entries, principal);
    const { metadata, body } = parseComponentMarkdown(
      files.get(principal),
      principal,
    );
    const parsed = agentMetadata(metadata, directory, principal);

    return {
      ...parsed,
      body,
      resources: componentResources(entries, root, principal),
      source: { path: principal, sha256: sha256(files.get(principal)) },
    };
  });

  const standards = groupedComponents(files, "standards").map(
    ([root, entries]) => {
      const directory = root.split("/")[1];
      const principal = `${root}/STANDARD.md`;
      requirePrincipal(entries, principal);
      const { metadata, body } = parseComponentMarkdown(
        files.get(principal),
        principal,
      );
      const parsed = standardMetadata(metadata, directory, principal);

      return {
        ...parsed,
        body,
        resources: componentResources(entries, root, principal),
        source: { path: principal, sha256: sha256(files.get(principal)) },
      };
    },
  );

  const skills = groupedComponents(files, "skills").map(([root, entries]) => {
    const directory = root.split("/")[1];
    const principal = `${root}/SKILL.md`;
    requirePrincipal(entries, principal);
    const principalBytes = files.get(principal);
    const { metadata, body } = parseComponentMarkdown(principalBytes, principal);
    const parsed = skillMetadata(metadata, directory, principal);

    return {
      ...parsed,
      principal: Buffer.from(principalBytes),
      body,
      resources: componentResources(entries, root, principal),
      source: { path: principal, sha256: sha256(principalBytes) },
    };
  });

  for (const collection of [agents, standards, skills]) {
    const identities = new Set();

    for (const component of collection) {
      const identity = component.id ?? component.name;
      const folded = identity.toLowerCase();
      if (identities.has(folded)) {
        throw Error(`Duplicate or case-colliding component ID: ${identity}`);
      }
      identities.add(folded);
    }
  }

  if (!agents.length || !standards.length || !skills.length) {
    throw Error("Toolkit requires agents, standards and skills");
  }

  if (options.expectedCounts) {
    const actual = {
      agents: agents.length,
      standards: standards.length,
      skills: skills.length,
    };

    for (const [kind, expected] of Object.entries(options.expectedCounts)) {
      if (actual[kind] !== expected) {
        throw Error(
          `Expected ${expected} ${kind}, found ${actual[kind]} in canonical source`,
        );
      }
    }
  }

  return {
    version: 1,
    source: { revision: options.revision ?? "local" },
    agents,
    standards,
    skills,
  };
}

function wantedSource(name) {
  return ["agents", "standards", "skills"].includes(name.split("/")[0]);
}

async function readLocalTree(directory, prefix = "") {
  const info = await statOrNull(directory);

  if (!info?.isDirectory() || info.isSymbolicLink()) {
    throw Error(`Missing or unsafe source directory: ${directory}`);
  }

  const results = new Map();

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

async function hasLocalSources() {
  const sources = await Promise.all(
    ["agents", "standards", "skills"].map((name) =>
      statOrNull(path.join(SOURCE, name)),
    ),
  );

  return sources.every((info) => info?.isDirectory() && !info.isSymbolicLink());
}

async function localSource() {
  const files = new Map();

  for (const dir of ["agents", "standards", "skills"]) {
    for (const [name, bytes] of await readLocalTree(
      path.join(SOURCE, dir),
      dir,
    )) {
      if (wantedSource(name)) {
        files.set(name, bytes);
      }
    }
  }

  return { files, revision: "local" };
}

/**
 * Read and compile a local canonical toolkit tree.
 *
 * @param {string} directory
 * @param {{ revision?: string, expectedCounts?: { agents: number, standards: number, skills: number } }} [options]
 * @returns {Promise<ToolkitIR>}
 */
export async function compileToolkitDirectory(directory, options = {}) {
  const files = new Map();

  for (const root of ["agents", "standards", "skills"]) {
    for (const [name, bytes] of await readLocalTree(
      path.join(directory, root),
      root,
    )) {
      files.set(name, bytes);
    }
  }

  return compileToolkit(files, options);
}


function tarText(block, start, length) {
  return block.toString("utf8", start, start + length).split("\0", 1)[0];
}

function paxFields(data) {
  const fields = {};

  for (let at = 0; at < data.length; ) {
    const space = data.indexOf(32, at);
    const length = Number(data.toString("ascii", at, space));

    if (
      space < at ||
      !Number.isSafeInteger(length) ||
      length < 5 ||
      at + length > data.length
    ) {
      throw Error("Invalid PAX archive entry");
    }

    const record = data.toString("utf8", space + 1, at + length - 1);
    const equal = record.indexOf("=");

    if (equal > 0) {
      fields[record.slice(0, equal)] = record.slice(equal + 1);
    }

    at += length;
  }

  return fields;
}

export function extractToolkitArchive(tar) {
  const files = new Map();
  let extended = {};
  let longName;

  for (let at = 0; at + 512 <= tar.length; ) {
    const header = tar.subarray(at, at + 512);
    if (header.every((byte) => byte === 0)) break;

    const rawSize = tarText(header, 124, 12).trim();

    if (!/^[0-7]+$/.test(rawSize)) {
      throw Error("Invalid tar file size");
    }

    const size = Number.parseInt(rawSize, 8);
    if (!Number.isSafeInteger(size)) {
      throw Error("Archive file too large");
    }

    const start = at + 512;
    const end = start + size;

    if (end > tar.length) {
      throw Error("Truncated GitHub archive");
    }

    const type = String.fromCharCode(header[156]);
    const data = tar.subarray(start, end);
    const prefix = tarText(header, 345, 155);

    const originalName = `${prefix ? `${prefix}/` : ""}${tarText(header, 0, 100)}`;

    if (type === "x") {
      extended = paxFields(data);
    } else if (type === "L") {
      longName = data.toString("utf8").replace(/\0.*$/s, "").trimEnd();
    } else {
      const archivedName = extended.path ?? longName ?? originalName;

      extended = {};
      longName = undefined;

      if (type === "0" || type === "\0") {
        // GitHub archives contain one repository root directory.
        const separator = archivedName.indexOf("/");

        if (separator < 0) {
          throw Error("Unexpected GitHub archive layout");
        }

        const relative = archivedName.slice(separator + 1);

        if (wantedSource(relative)) {
          validateRelativeResource(relative, "archive");

          if (files.has(relative)) {
            throw Error(`Duplicate archive file: ${relative}`);
          }

          files.set(relative, Buffer.from(data));
        }
      } else if (type !== "5") {
        const separator = archivedName.indexOf("/");
        const relative =
          separator < 0 ? "" : archivedName.slice(separator + 1);

        if (wantedSource(relative)) {
          throw Error(`Unsupported canonical archive entry: ${relative}`);
        }
      }
    }

    at = start + Math.ceil(size / 512) * 512;
  }

  return files;
}

async function remoteSource(repo, ref) {
  const refs =
    /^[0-9a-f]{40}$/.test(ref) || ref.startsWith("refs/")
      ? [ref]
      : [`refs/heads/${ref}`, `refs/tags/${ref}`];

  let response;

  for (const candidate of refs) {
    const archiveRef = candidate.split("/").map(encodeURIComponent).join("/");

    const url = `https://github.com/${repo}/archive/${archiveRef}.tar.gz`;

    response = await fetch(url);

    if (response.ok || response.status !== 404) break;
  }

  if (!response.ok) {
    throw Error(`GitHub archive HTTP ${response.status}`);
  }

  const chunks = [];
  let total = 0;

  for await (const chunk of response.body) {
    total += chunk.byteLength;

    if (total > 20 * 1024 * 1024) {
      throw Error("Compressed archive exceeds 20 MB");
    }

    chunks.push(Buffer.from(chunk));
  }

  const tar = gunzipSync(Buffer.concat(chunks), {
    maxOutputLength: 100 * 1024 * 1024,
  });

  return {
    files: extractToolkitArchive(tar),
    revision: ref,
  };
}


function yamlPlain(value) {
  if (
    /^[A-Za-z0-9][A-Za-z0-9 ._/@;,-]*$/.test(value) &&
    !value.includes(": ")
  ) {
    return value;
  }

  return JSON.stringify(value);
}

function renderCopilotAgent(agent) {
  const tools = agent.tools;
  const metadata = ["---", `name: ${yamlPlain(agent.name)}`];
  metadata.push(`description: ${yamlPlain(agent.description)}`);

  if (tools.mode === "allowlist") {
    const nativeTools = tools.capabilities.map((capability) => {
      if (capability === "delegate") return "agent";
      return capability;
    });
    metadata.push(`tools: [${nativeTools.join(", ")}]`);
  }

  if (!agent.invocation.explicit) {
    metadata.push("user-invocable: false");
  }

  metadata.push(`strict-tools-list: ${tools.mode === "allowlist"}`);
  metadata.push(`include-custom-instructions: ${agent.instructions.inherit}`);
  metadata.push(
    `disable-model-invocation: ${!agent.invocation.automatic}`,
  );
  metadata.push("---");

  return Buffer.concat([
    Buffer.from(`${metadata.join("\n")}\n`, "utf8"),
    agent.body,
  ]);
}

function renderCopilotStandard(standard) {
  if (standard.activation.kind === "global") {
    return Buffer.from(standard.body);
  }

  const patterns = standard.activation.patterns;
  const metadata = `---\napplyTo: ${JSON.stringify(patterns.join(","))}\n---\n`;
  return Buffer.concat([Buffer.from(metadata, "utf8"), standard.body]);
}

function addRenderedFile(files, name, bytes) {
  if (files.has(name)) throw Error(`Duplicate rendered target: ${name}`);
  files.set(name, Buffer.from(bytes));
}

/**
 * Render validated Toolkit IR as native GitHub Copilot CLI files.
 * This adapter is pure: it performs no I/O and never parses canonical metadata.
 *
 * @param {ToolkitIR} ir
 * @param {{ sourceRevision?: string }} [context]
 * @returns {{ files: Map<string, Buffer>, diagnostics: string[] }}
 */
export function renderCopilot(ir, context = {}) {
  if (!isRecord(ir) || ir.version !== 1) {
    throw Error("Copilot adapter requires ToolkitIR v1");
  }

  void context;

  const files = new Map();
  const diagnostics = [];

  for (const agent of ir.agents) {
    addRenderedFile(
      files,
      `agents/${agent.id}.agent.md`,
      renderCopilotAgent(agent),
    );

    for (const resource of agent.resources) {
      addRenderedFile(
        files,
        `agents/${agent.id}/${resource.path}`,
        resource.bytes,
      );
    }
  }

  for (const standard of ir.standards) {
    const prefix =
      standard.category === undefined
        ? "instructions"
        : `instructions/${standard.category}`;

    addRenderedFile(
      files,
      `${prefix}/${standard.id}.instructions.md`,
      renderCopilotStandard(standard),
    );

    for (const resource of standard.resources) {
      addRenderedFile(
        files,
        `${prefix}/${standard.id}/${resource.path}`,
        resource.bytes,
      );
    }
  }

  for (const skill of ir.skills) {
    const root = `skills/${skill.name}`;
    addRenderedFile(files, `${root}/SKILL.md`, skill.principal);

    for (const resource of skill.resources) {
      addRenderedFile(files, `${root}/${resource.path}`, resource.bytes);
    }
  }

  return { files, diagnostics };
}

function validateSources(source) {
  const ir = compileToolkit(source.files, {
    revision: source.revision,
    expectedCounts: { agents: 3, standards: 15, skills: 6 },
  });

  const rendered = renderCopilot(ir, {
    sourceRevision: source.revision,
  });

  for (const diagnostic of rendered.diagnostics) {
    console.warn(`DIAGNOSTIC ${diagnostic}`);
  }

  return rendered.files;
}

async function installedHash(root, name) {
  const file = await destination(root, name);
  const info = await statOrNull(file);

  if (!info) return null;

  if (!info.isFile()) {
    throw Error(`Not a file: ${file}`);
  }

  return sha256(await readFile(file));
}

async function readManifest(root) {
  const file = await destination(root, MANIFEST);

  if (!(await statOrNull(file))) {
    return { version: 1, files: {}, pending: null };
  }

  const value = JSON.parse(await readFile(file, "utf8"));

  if (
    value.version !== 1 ||
    !value.files ||
    typeof value.files !== "object" ||
    Array.isArray(value.files)
  ) {
    throw Error("Invalid ownership manifest");
  }

  for (const [name, digest] of Object.entries(value.files)) {
    managedPath(name);

    if (!SHA256.test(digest)) {
      throw Error(`Invalid manifest hash: ${name}`);
    }
  }

  if (value.pending) {
    managedPath(value.pending.path);

    if (
      !["write", "delete"].includes(value.pending.action) ||
      (value.pending.before !== null && !SHA256.test(value.pending.before)) ||
      (value.pending.after !== null && !SHA256.test(value.pending.after))
    ) {
      throw Error("Invalid pending operation");
    }
  }

  return {
    version: 1,
    files: value.files,
    pending: value.pending ?? null,
  };
}

async function atomicWrite(file, bytes) {
  await mkdir(path.dirname(file), { recursive: true });

  const temp = path.join(
    path.dirname(file),
    `.${path.basename(file)}.${randomUUID()}.tmp`,
  );

  try {
    await writeFile(temp, bytes, {
      flag: "wx",
      mode: 0o600,
    });

    await rename(temp, file);
  } finally {
    if (await statOrNull(temp)) {
      await unlink(temp);
    }
  }
}

async function saveManifest(root, manifest) {
  await atomicWrite(
    await destination(root, MANIFEST),
    Buffer.from(JSON.stringify(manifest, null, 2) + "\n"),
  );
}

async function resume(root, manifest) {
  const { pending } = manifest;
  if (!pending) return;

  const found = await installedHash(root, pending.path);

  if (found === pending.after) {
    if (pending.after === null) {
      delete manifest.files[pending.path];
    } else {
      manifest.files[pending.path] = pending.after;
    }
  } else if (found !== pending.before) {
    throw Error(`Interrupted operation conflict: ${pending.path}`);
  }

  manifest.pending = null;
  await saveManifest(root, manifest);
}

async function installPlan(root, manifest, sources) {
  const actions = [];
  const conflicts = [];

  for (const [name, bytes] of sources) {
    const before = await installedHash(root, name);
    const owned = manifest.files[name] ?? null;
    const after = sha256(bytes);

    if (owned && before !== owned && before !== null) {
      conflicts.push(`${name}: modified since installation`);
    } else if (!owned && before !== null) {
      conflicts.push(`${name}: existing unmanaged file`);
    } else if (before !== after) {
      actions.push({
        action: "write",
        path: name,
        before,
        after,
        bytes,
      });
    }
  }

  for (const [name, owned] of Object.entries(manifest.files)) {
    if (sources.has(name)) continue;

    const before = await installedHash(root, name);

    if (before !== null && before !== owned) {
      conflicts.push(`${name}: modified; cannot remove`);
    } else {
      actions.push({
        action: "delete",
        path: name,
        before,
        after: null,
      });
    }
  }

  return { actions, conflicts };
}

async function uninstallPlan(root, manifest) {
  const actions = [];
  const conflicts = [];

  for (const [name, digest] of Object.entries(manifest.files)) {
    const before = await installedHash(root, name);

    if (before !== null && before !== digest) {
      conflicts.push(`${name}: modified since installation`);
    } else {
      actions.push({
        action: "delete",
        path: name,
        before,
        after: null,
      });
    }
  }

  return { actions, conflicts };
}

async function applyPlan(root, manifest, plan) {
  for (const item of plan.actions) {
    const target = await destination(root, item.path);

    if ((await installedHash(root, item.path)) !== item.before) {
      throw Error(`Destination changed: ${item.path}`);
    }

    manifest.pending = {
      action: item.action,
      path: item.path,
      before: item.before,
      after: item.after,
    };

    await saveManifest(root, manifest);

    if (item.action === "delete") {
      if (item.before !== null) {
        await unlink(target);
      }

      delete manifest.files[item.path];
    } else {
      await mkdir(path.dirname(target), { recursive: true });

      if (item.before === null) {
        const temp = path.join(
          path.dirname(target),
          `.${path.basename(target)}.${randomUUID()}.tmp`,
        );

        try {
          await writeFile(temp, item.bytes, {
            flag: "wx",
            mode: 0o600,
          });

          // Never replace an existing unmanaged destination.
          await link(temp, target);
        } finally {
          if (await statOrNull(temp)) {
            await unlink(temp);
          }
        }
      } else {
        await atomicWrite(target, item.bytes);
      }

      manifest.files[item.path] = item.after;
    }

    manifest.pending = null;
    await saveManifest(root, manifest);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.command === "help") {
    console.log(help);
    return;
  }

  const root = await targetRoot(options);
  const manifest = await readManifest(root);

  if (options.command === "status" || options.command === "verify") {
    let ok = !manifest.pending && Object.keys(manifest.files).length > 0;

    console.log(`Target: ${root}`);

    if (manifest.pending) {
      console.log(`PENDING ${manifest.pending.path}`);
    }

    for (const [name, digest] of Object.entries(manifest.files)) {
      const current = await installedHash(root, name);

      const state =
        current === digest ? "OK" : current === null ? "MISSING" : "MODIFIED";

      console.log(`${state.padEnd(8)} ${name}`);

      if (state !== "OK") ok = false;
    }

    if (options.command === "verify" && !ok) {
      process.exitCode = 1;
    }

    return;
  }

  if (manifest.pending) {
    if (options.dryRun) {
      throw Error("Pending operation; rerun without --dry-run to reconcile");
    }

    await resume(root, manifest);
  }

  let plan;

  if (options.command === "install") {
    const useRemote =
      Boolean(options.github || options.ref) || !(await hasLocalSources());

    const repository = options.github ?? DEFAULT_GITHUB;
    const ref = options.ref ?? DEFAULT_REF;

    const source = useRemote
      ? await remoteSource(repository, ref)
      : await localSource();

    const files = validateSources(source);

    console.log(
      `Source: ${useRemote ? `${repository}@${source.revision}` : SOURCE}`,
    );

    plan = await installPlan(root, manifest, files);
  } else {
    plan = await uninstallPlan(root, manifest);
  }

  console.log(`Target: ${root}`);

  for (const item of plan.actions) {
    console.log(
      `${
        item.action === "delete" ? "REMOVE" : item.before ? "UPDATE" : "CREATE"
      } ${item.path}`,
    );
  }

  for (const conflict of plan.conflicts) {
    console.error(`CONFLICT ${conflict}`);
  }

  console.log(
    `${plan.actions.length} change(s), ` +
      `${plan.conflicts.length} conflict(s)`,
  );

  if (plan.conflicts.length) {
    process.exitCode = 1;
    return;
  }

  if (options.dryRun) return;

  await applyPlan(root, manifest, plan);

  if (options.command === "uninstall" && !Object.keys(manifest.files).length) {
    const manifestPath = await destination(root, MANIFEST);
    if (await statOrNull(manifestPath)) await unlink(manifestPath);

    try {
      await rmdir(path.join(root, ".agent-toolkit"));
    } catch (error) {
      if (!["ENOENT", "ENOTEMPTY"].includes(error.code)) {
        throw error;
      }
    }
  }

  console.log(
    `${options.command} complete ` +
      "(filesystem checks only; validate Copilot discovery separately).",
  );
}

let invokedDirectly = false;

if (process.argv[1]) {
  try {
    invokedDirectly =
      (await realpath(process.argv[1])) ===
      (await realpath(fileURLToPath(import.meta.url)));
  } catch {
    invokedDirectly = false;
  }
}

if (invokedDirectly) {
  main().catch((error) => {
    console.error(`ERROR: ${error.message}`);
    process.exitCode = 1;
  });
}
