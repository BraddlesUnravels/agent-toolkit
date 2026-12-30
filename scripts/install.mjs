import { createHash, randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import {
  access,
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
const COMPATIBILITY_STATES = new Set([
  "native",
  "translated",
  "degraded",
  "unsupported",
  "unverified",
]);
const COMPATIBILITY_PHASES = new Set([
  "render",
  "discover",
  "activate",
  "enforce",
]);
const COPILOT_ALLOWED_PATHS = ["agents/", "skills/", "instructions/"];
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
 * @typedef {{
 *   component: { kind: "agent" | "standard" | "skill", id: string },
 *   requirement: "discovery" | "activation" | "enforcement",
 *   detail: string
 * }} ActivationRequirement
 * @typedef {{
 *   component: { kind: "agent" | "standard" | "skill", id: string },
 *   features: Array<{
 *     feature: string,
 *     phase: "render" | "discover" | "activate" | "enforce",
 *     required: boolean,
 *     acknowledgement: "not-required" | "permitted" | "forbidden"
 *   }>
 * }} CompatibilityCoverage
 * @typedef {{
 *   component: { kind: "agent" | "standard" | "skill", id: string },
 *   feature: string,
 *   state: "native" | "translated" | "degraded" | "unsupported" | "unverified",
 *   phase: "render" | "discover" | "activate" | "enforce",
 *   required: boolean,
 *   acknowledgement: "not-required" | "permitted" | "forbidden",
 *   detail: string
 * }} CompatibilityDiagnostic
 * @typedef {{
 *   id: string,
 *   root: string,
 *   allowedPaths: string[],
 *   files: Map<string, Buffer>,
 *   resources: Set<string>,
 *   protectedPaths?: string[]
 * }} RenderTarget
 * @typedef {{
 *   harness: string,
 *   targets: RenderTarget[],
 *   coverage: CompatibilityCoverage[],
 *   activationRequirements: ActivationRequirement[],
 *   compatibility: CompatibilityDiagnostic[]
 * }} RenderResult
 */

const help = `Usage:
  node install.mjs install --scope user|project [--harness copilot|claude-code|codex] [--repo ABSOLUTE_PATH] [--dry-run] [--accept-degraded]
  node install.mjs install --scope user|project [--harness copilot|claude-code|codex] [--repo ABSOLUTE_PATH] [--github OWNER/REPO] [--ref BRANCH_TAG_OR_SHA] [--dry-run] [--accept-degraded]
  node install.mjs status|verify|uninstall --scope user|project [--harness copilot|claude-code|codex] [--repo ABSOLUTE_PATH] [--dry-run for uninstall]

A complete local checkout is used when present; otherwise files are fetched from
BraddlesUnravels/agent-toolkit@main. Override with --github and/or --ref.
Copilot is the only implemented harness. Private repositories are not supported.`;

function parseArgs(argv) {
  const [command, ...args] = argv;

  if (command === "help" || command === "--help" || !command) {
    return { command: "help" };
  }

  if (!["install", "status", "verify", "uninstall"].includes(command)) {
    throw Error(help);
  }

  const options = {
    command,
    dryRun: false,
    harness: "copilot",
    acceptDegraded: false,
  };
  const supplied = new Set();

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (supplied.has(arg)) {
      throw Error(`Duplicate argument: ${arg}`);
    }
    supplied.add(arg);

    if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg === "--accept-degraded") {
      options.acceptDegraded = true;
    } else if (
      ["--scope", "--repo", "--github", "--ref", "--harness"].includes(arg)
    ) {
      const value = args[++i];

      if (!value || value.startsWith("--")) {
        throw Error(`Missing value for ${arg}`);
      }

      const key = arg === "--ref" ? "ref" : arg.slice(2);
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

  if (options.acceptDegraded && command !== "install") {
    throw Error("--accept-degraded only applies to install");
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
    !/^[^\0]+$/.test(name) ||
    name.includes("\\") ||
    name.startsWith("/") ||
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

async function destination(root, relative, allowedPaths = COPILOT_ALLOWED_PATHS) {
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

function compatibility(
  reports,
  component,
  feature,
  state,
  phase,
  {
    required = false,
    acknowledgement = "not-required",
    detail,
  },
) {
  reports.push({
    component: { ...component },
    feature,
    state,
    phase,
    required,
    acknowledgement,
    detail,
  });
}

function copilotCompatibility(ir) {
  const reports = [];

  for (const agent of ir.agents) {
    const component = { kind: "agent", id: agent.id };
    compatibility(
      reports,
      component,
      "agent-definition",
      "translated",
      "render",
      { required: true, detail: "Native Copilot agent metadata and body." },
    );
    compatibility(
      reports,
      component,
      "tool-policy",
      "translated",
      "render",
      {
        required: true,
        detail:
          agent.tools.mode === "inherit"
            ? "No tool restriction is emitted for inherited tools."
            : "Neutral capabilities are translated to Copilot tool aliases.",
      },
    );
    compatibility(
      reports,
      component,
      "invocation-policy",
      "translated",
      "render",
      {
        required: true,
        detail: "Automatic and explicit invocation flags are translated.",
      },
    );
    compatibility(
      reports,
      component,
      "instruction-inheritance",
      "translated",
      "render",
      {
        required: true,
        detail: "Inherited instructions are represented by Copilot metadata.",
      },
    );
    compatibility(
      reports,
      component,
      "discovery",
      "unverified",
      "discover",
      { detail: "Filesystem output does not prove Copilot discovery." },
    );
    compatibility(
      reports,
      component,
      "invocation",
      "unverified",
      "activate",
      { detail: "Automatic model selection remains runtime-dependent." },
    );
    compatibility(
      reports,
      component,
      "tool-enforcement",
      "unverified",
      "enforce",
      { detail: "Native tool metadata is not a security sandbox." },
    );
  }

  for (const standard of ir.standards) {
    const component = { kind: "standard", id: standard.id };
    compatibility(
      reports,
      component,
      "standard-definition",
      "native",
      "render",
      { required: true, detail: "Authored standard body is preserved." },
    );
    compatibility(
      reports,
      component,
      "path-activation",
      standard.activation.kind === "global" ? "native" : "translated",
      "render",
      {
        required: true,
        detail:
          standard.activation.kind === "global"
            ? "Global activation omits native path metadata."
            : "Canonical globs are emitted as ordered Copilot applyTo metadata.",
      },
    );
    compatibility(
      reports,
      component,
      "discovery",
      "unverified",
      "discover",
      { detail: "Filesystem output does not prove Copilot instruction discovery." },
    );
    compatibility(
      reports,
      component,
      "activation",
      "unverified",
      "activate",
      {
        detail: "Path applicability and actual prompt loading require runtime checks.",
      },
    );
  }

  for (const skill of ir.skills) {
    const component = { kind: "skill", id: skill.name };
    compatibility(
      reports,
      component,
      "skill-definition",
      "native",
      "render",
      { required: true, detail: "Skill principal and resources are copied byte-for-byte." },
    );
    compatibility(
      reports,
      component,
      "discovery",
      "unverified",
      "discover",
      { detail: "Filesystem output does not prove Copilot skill discovery." },
    );
    compatibility(
      reports,
      component,
      "selection",
      "unverified",
      "activate",
      { detail: "Skill selection remains model- and context-dependent." },
    );
  }

  return reports;
}

function copilotCoverage(ir) {
  return copilotCompatibility(ir).map((report) => ({
    component: { ...report.component },
    feature: report.feature,
    phase: report.phase,
    required: report.required,
    acknowledgement: report.acknowledgement,
  })).reduce((coverage, entry) => {
    const found = coverage.find(
      (item) =>
        item.component.kind === entry.component.kind &&
        item.component.id === entry.component.id,
    );

    if (found) {
      found.features.push({
        feature: entry.feature,
        phase: entry.phase,
        required: entry.required,
        acknowledgement: entry.acknowledgement,
      });
    } else {
      coverage.push({
        component: entry.component,
        features: [
          {
            feature: entry.feature,
            phase: entry.phase,
            required: entry.required,
            acknowledgement: entry.acknowledgement,
          },
        ],
      });
    }

    return coverage;
  }, []);
}

function copilotActivationRequirements(ir) {
  return [
    ...ir.agents.map((agent) => ({
      component: { kind: "agent", id: agent.id },
      requirement: "discovery",
      detail: "Start a fresh Copilot session and inspect /agent discovery.",
    })),
    ...ir.agents.map((agent) => ({
      component: { kind: "agent", id: agent.id },
      requirement: "activation",
      detail:
        "Explicit selection or model-driven delegation is required; invocation is not guaranteed.",
    })),
    ...ir.standards.map((standard) => ({
      component: { kind: "standard", id: standard.id },
      requirement: "activation",
      detail:
        standard.activation.kind === "global"
          ? "A fresh session must discover the global standard."
          : "A file must match the emitted applyTo metadata in the harness.",
    })),
    ...ir.skills.map((skill) => ({
      component: { kind: "skill", id: skill.name },
      requirement: "activation",
      detail:
        "The skill must be discovered and selected for a relevant task; use /skills reload after updates.",
    })),
  ];
}

/**
 * Render validated Toolkit IR as native GitHub Copilot CLI files.
 * This adapter is pure: it performs no I/O and never parses canonical metadata.
 *
 * @param {ToolkitIR} ir
 * @param {{
 *   root?: string,
 *   targetId?: string,
 *   sourceRevision?: string,
 *   allowedPaths?: string[],
 *   protectedPaths?: string[]
 * }} [context]
 * @returns {RenderResult & { files: Map<string, Buffer>, diagnostics: string[] }}
 */
export function renderCopilot(ir, context = {}) {
  if (!isRecord(ir) || ir.version !== 1) {
    throw Error("Copilot adapter requires ToolkitIR v1");
  }

  const files = new Map();
  const resources = new Set();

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
      resources.add(`agents/${agent.id}/${resource.path}`);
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
      resources.add(`${prefix}/${standard.id}/${resource.path}`);
    }
  }

  for (const skill of ir.skills) {
    const root = `skills/${skill.name}`;
    addRenderedFile(files, `${root}/SKILL.md`, skill.principal);

    for (const resource of skill.resources) {
      addRenderedFile(files, `${root}/${resource.path}`, resource.bytes);
      resources.add(`${root}/${resource.path}`);
    }
  }

  const compatibility = copilotCompatibility(ir);
  const targets = [
    {
      id: context.targetId ?? "copilot",
      root: context.root ?? ".",
      allowedPaths: [...(context.allowedPaths ?? COPILOT_ALLOWED_PATHS)],
      files,
      resources,
      protectedPaths: [...(context.protectedPaths ?? [])],
    },
  ];

  return {
    harness: "copilot",
    targets,
    coverage: copilotCoverage(ir),
    activationRequirements: copilotActivationRequirements(ir),
    compatibility,
    files,
    diagnostics: [],
  };
}

/**
 * Select a built-in pure renderer without a plugin or remote adapter loader.
 *
 * @param {ToolkitIR} ir
 * @param {{
 *   harness?: string,
 *   root?: string,
 *   targetId?: string,
 *   sourceRevision?: string
 * }} [context]
 * @returns {RenderResult}
 */
export function render(ir, context = {}) {
  const harness = context.harness ?? "copilot";

  if (harness !== "copilot") {
    throw Error(
      `Unsupported harness "${harness}"; Stage 02 implements only copilot`,
    );
  }

  return renderCopilot(ir, context);
}

export function validateRenderResult(
  result,
  { requireCompatibility = true } = {},
) {
  if (!isRecord(result) || typeof result.harness !== "string") {
    throw Error("Invalid render result");
  }

  if (!Array.isArray(result.targets) || !result.targets.length) {
    throw Error("Render result requires at least one target");
  }

  if (
    requireCompatibility &&
    !Array.isArray(result.activationRequirements)
  ) {
    throw Error("Render result requires activation requirements");
  }

  if (requireCompatibility && !Array.isArray(result.compatibility)) {
    throw Error("Render result requires a compatibility report");
  }

  if (
    requireCompatibility &&
    (!Array.isArray(result.coverage) || !result.coverage.length)
  ) {
    throw Error("Render result requires component compatibility coverage");
  }

  const targetIds = new Set();

  for (const target of result.targets) {
    if (
      !isRecord(target) ||
      typeof target.id !== "string" ||
      !target.id ||
      typeof target.root !== "string" ||
      !Array.isArray(target.allowedPaths) ||
      !target.allowedPaths.length ||
      !(target.files instanceof Map) ||
      !(target.resources instanceof Set)
    ) {
      throw Error("Invalid rendered target");
    }

    if (
      target.protectedPaths !== undefined &&
      (!Array.isArray(target.protectedPaths) ||
        target.protectedPaths.some((name) => typeof name !== "string"))
    ) {
      throw Error("Invalid protected target paths");
    }
    for (const protectedPath of target.protectedPaths ?? []) {
      managedPath(protectedPath);
    }

    if (targetIds.has(target.id)) {
      throw Error(`Duplicate rendered target ID: ${target.id}`);
    }
    targetIds.add(target.id);

    const allowedPaths = target.allowedPaths.map((prefix) => {
      if (typeof prefix !== "string" || !prefix.endsWith("/")) {
        throw Error(`Invalid allowed path prefix: ${String(prefix)}`);
      }
      managedPath(prefix.slice(0, -1));
      return prefix;
    });

    const folded = new Map();

    for (const [name, bytes] of target.files) {
      managedPath(name);

      if (!allowedPaths.some((prefix) => name.startsWith(prefix))) {
        throw Error(`Rendered path is outside target allowlist: ${name}`);
      }

      if (!Buffer.isBuffer(bytes)) {
        throw Error(`Rendered target is not bytes: ${name}`);
      }

      const key = name.toLowerCase();
      if (folded.has(key)) {
        throw Error(
          `Case-colliding rendered targets: ${folded.get(key)} and ${name}`,
        );
      }
      folded.set(key, name);
    }

    for (const name of target.resources) {
      if (!target.files.has(name)) {
        throw Error(`Rendered resource is not in target files: ${name}`);
      }
    }
  }

  if (!requireCompatibility) return result;

  const declaredCoverage = new Map();
  const components = new Map();

  for (const coverage of result.coverage) {
    if (
      !isRecord(coverage) ||
      !isRecord(coverage.component) ||
      !["agent", "standard", "skill"].includes(coverage.component.kind) ||
      typeof coverage.component.id !== "string" ||
      !Array.isArray(coverage.features) ||
      !coverage.features.length
    ) {
      throw Error("Invalid component compatibility coverage");
    }

    const componentKey =
      `${coverage.component.kind}:${coverage.component.id}`;
    if (components.has(componentKey)) {
      throw Error(`Duplicate component coverage: ${componentKey}`);
    }
    components.set(componentKey, coverage.component);

    let hasRender = false;

    for (const feature of coverage.features) {
      if (
        !isRecord(feature) ||
        typeof feature.feature !== "string" ||
        !COMPATIBILITY_PHASES.has(feature.phase) ||
        typeof feature.required !== "boolean" ||
        !["not-required", "permitted", "forbidden"].includes(
          feature.acknowledgement,
        )
      ) {
        throw Error(`Invalid feature coverage: ${componentKey}`);
      }

      if (feature.phase === "render") hasRender = true;

      const featureKey =
        `${componentKey}:${feature.feature}:${feature.phase}`;
      if (declaredCoverage.has(featureKey)) {
        throw Error(`Duplicate feature coverage: ${featureKey}`);
      }
      declaredCoverage.set(featureKey, feature);
    }

    if (!hasRender) {
      throw Error(`Component coverage requires a render feature: ${componentKey}`);
    }
  }

  for (const requirement of result.activationRequirements) {
    if (
      !isRecord(requirement) ||
      !isRecord(requirement.component) ||
      !["agent", "standard", "skill"].includes(requirement.component.kind) ||
      typeof requirement.component.id !== "string" ||
      !["discovery", "activation", "enforcement"].includes(
        requirement.requirement,
      ) ||
      typeof requirement.detail !== "string"
    ) {
      throw Error("Invalid activation requirement");
    }

    const componentKey =
      `${requirement.component.kind}:${requirement.component.id}`;
    if (!components.has(componentKey)) {
      throw Error(`Activation requirement has no component coverage: ${componentKey}`);
    }
  }

  const coveredActivation = new Set(
    result.activationRequirements.map(
      (requirement) =>
        `${requirement.component.kind}:${requirement.component.id}`,
    ),
  );
  for (const componentKey of components.keys()) {
    if (!coveredActivation.has(componentKey)) {
      throw Error(`Component has no activation requirement: ${componentKey}`);
    }
  }

  const reportedCoverage = new Map();
  for (const report of result.compatibility) {
    if (
      !isRecord(report) ||
      !isRecord(report.component) ||
      !["agent", "standard", "skill"].includes(report.component.kind) ||
      typeof report.component.id !== "string" ||
      typeof report.feature !== "string" ||
      !COMPATIBILITY_STATES.has(report.state) ||
      !COMPATIBILITY_PHASES.has(report.phase) ||
      typeof report.required !== "boolean" ||
      !["not-required", "permitted", "forbidden"].includes(
        report.acknowledgement,
      ) ||
      typeof report.detail !== "string"
    ) {
      throw Error("Invalid compatibility diagnostic");
    }

    const componentKey = `${report.component.kind}:${report.component.id}`;
    const featureKey = `${componentKey}:${report.feature}:${report.phase}`;
    const expected = declaredCoverage.get(featureKey);

    if (!expected) {
      throw Error(`Compatibility diagnostic is not covered: ${featureKey}`);
    }
    if (reportedCoverage.has(featureKey)) {
      throw Error(`Duplicate compatibility diagnostic: ${featureKey}`);
    }
    if (
      expected.required !== report.required ||
      expected.acknowledgement !== report.acknowledgement
    ) {
      throw Error(`Compatibility diagnostic conflicts with coverage: ${featureKey}`);
    }
    reportedCoverage.set(featureKey, report);
  }

  for (const featureKey of declaredCoverage.keys()) {
    if (!reportedCoverage.has(featureKey)) {
      throw Error(`Missing compatibility diagnostic: ${featureKey}`);
    }
  }

  return result;
}

export function assertCompatibilityPolicy(
  result,
  { acceptDegraded = false } = {},
) {
  validateRenderResult(result);

  for (const report of result.compatibility) {
    if (report.state === "unsupported" && report.required) {
      throw Error(
        `Unsupported required semantic: ${report.component.kind} ` +
          `${report.component.id} / ${report.feature} / ${report.phase}`,
      );
    }

    if (report.state !== "degraded" || !report.required) continue;

    if (report.acknowledgement !== "permitted") {
      throw Error(
        `Degraded required semantic cannot be acknowledged: ` +
          `${report.component.kind} ${report.component.id} / ${report.feature}`,
      );
    }

    if (!acceptDegraded) {
      throw Error(
        `Degraded required semantics require --accept-degraded: ` +
          `${report.component.kind} ${report.component.id} / ${report.feature}`,
      );
    }
  }

  return result;
}

function validateSources(source, renderContext = {}) {
  const ir = compileToolkit(source.files, {
    revision: source.revision,
    expectedCounts: { agents: 3, standards: 15, skills: 6 },
  });

  const rendered = render(ir, {
    ...renderContext,
    harness: "copilot",
    sourceRevision: source.revision,
  });

  for (const diagnostic of rendered.diagnostics) {
    console.warn(`DIAGNOSTIC ${diagnostic}`);
  }

  return rendered;
}

function isProtectedPath(target, name) {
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

async function installedHash(target, name) {
  const file = await destination(
    target.root,
    name,
    target.allowedPaths,
  );
  const info = await statOrNull(file);

  if (!info) return null;

  if (!info.isFile()) {
    throw Error(`Not a file: ${file}`);
  }

  return sha256(await readFile(file));
}

async function readManifest(target) {
  const file = await destination(target.root, MANIFEST);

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

  const foldedFiles = new Map();

  for (const [name, digest] of Object.entries(value.files)) {
    managedPath(name);

    if (!target.allowedPaths.some((prefix) => name.startsWith(prefix))) {
      throw Error(`Manifest path is outside target allowlist: ${name}`);
    }

    if (isProtectedPath(target, name)) {
      throw Error(`Manifest claims a protected path: ${name}`);
    }

    if (!SHA256.test(digest)) {
      throw Error(`Invalid manifest hash: ${name}`);
    }

    const folded = name.toLowerCase();
    if (foldedFiles.has(folded)) {
      throw Error(
        `Case-colliding manifest paths: ${foldedFiles.get(folded)} and ${name}`,
      );
    }
    foldedFiles.set(folded, name);
  }

  if (value.pending) {
    managedPath(value.pending.path);

    if (
      !target.allowedPaths.some((prefix) =>
        value.pending.path.startsWith(prefix),
      )
    ) {
      throw Error(
        `Pending manifest path is outside target allowlist: ${value.pending.path}`,
      );
    }

    if (isProtectedPath(target, value.pending.path)) {
      throw Error(`Pending manifest claims a protected path: ${value.pending.path}`);
    }

    if (
      !["write", "delete"].includes(value.pending.action) ||
      (value.pending.before !== null && !SHA256.test(value.pending.before)) ||
      (value.pending.after !== null && !SHA256.test(value.pending.after)) ||
      (value.pending.action === "write" && value.pending.after === null) ||
      (value.pending.action === "delete" && value.pending.after !== null)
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

async function saveManifest(target, manifest) {
  await atomicWrite(
    await destination(target.root, MANIFEST),
    Buffer.from(JSON.stringify(manifest, null, 2) + "\n"),
  );
}

async function assertNoCaseCollision(root, relative) {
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

async function assertWritable(root, relative) {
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

async function assertExistingPathTopology(root, relative) {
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

function pathContains(parent, child) {
  const relative = path.relative(parent, child);
  return (
    relative === "" ||
    (relative !== ".." &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative))
  );
}

async function assertPlannedTopology(states) {
  for (let index = 0; index < states.length; index++) {
    for (let otherIndex = index + 1; otherIndex < states.length; otherIndex++) {
      const left = states[index].target.root;
      const right = states[otherIndex].target.root;

      if (pathContains(left, right) || pathContains(right, left)) {
        throw Error(`Overlapping target roots: ${left} and ${right}`);
      }
    }
  }

  const destinations = [];
  for (const state of states) {
    destinations.push({
      target: state.target.id,
      relative: MANIFEST,
      full: path.join(state.target.root, ...MANIFEST.split("/")),
    });

    for (const [relative] of state.target.files) {
      destinations.push({
        target: state.target.id,
        relative,
        full: path.join(state.target.root, ...relative.split("/")),
      });
    }
  }

  for (let index = 0; index < destinations.length; index++) {
    const left = destinations[index];
    for (let otherIndex = index + 1; otherIndex < destinations.length; otherIndex++) {
      const right = destinations[otherIndex];
      const foldedLeft = left.full.toLowerCase();
      const foldedRight = right.full.toLowerCase();

      if (foldedLeft === foldedRight) {
        throw Error(
          `Colliding planned destinations: [${left.target}] ${left.relative} ` +
            `and [${right.target}] ${right.relative}`,
        );
      }

      const leftContainsRight = pathContains(
        foldedLeft,
        foldedRight,
      );
      const rightContainsLeft = pathContains(
        foldedRight,
        foldedLeft,
      );
      if (leftContainsRight || rightContainsLeft) {
        throw Error(
          `File/directory planned destination collision: ` +
            `[${left.target}] ${left.relative} and ` +
            `[${right.target}] ${right.relative}`,
        );
      }
    }
  }
}

async function prepareLifecycleTargets(
  result,
  { writable = false, requireCompatibility = true } = {},
) {
  validateRenderResult(result, { requireCompatibility });
  const roots = new Map();
  const states = [];

  for (const target of result.targets) {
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

    const physicalTarget = {
      ...target,
      root,
      files: new Map(target.files),
      resources: new Set(target.resources),
      protectedPaths: [...(target.protectedPaths ?? [])],
    };

    for (const [name] of physicalTarget.files) {
      managedPath(name);

      if (isProtectedPath(physicalTarget, name)) {
        throw Error(`Adapter attempted to manage a protected path: ${name}`);
      }

      await destination(root, name, physicalTarget.allowedPaths);
      await assertNoCaseCollision(root, name);
      await assertExistingPathTopology(root, name);
      if (writable) await assertWritable(root, name);
    }

    await destination(root, MANIFEST);
    await assertExistingPathTopology(root, MANIFEST);
    if (writable) {
      await assertWritable(root, MANIFEST);
    }

    const manifest = await readManifest(physicalTarget);
    for (const name of Object.keys(manifest.files)) {
      await destination(root, name, physicalTarget.allowedPaths);
      await assertNoCaseCollision(root, name);
      await assertExistingPathTopology(root, name);
      if (writable) await assertWritable(root, name);
    }
    if (manifest.pending) {
      await destination(
        root,
        manifest.pending.path,
        physicalTarget.allowedPaths,
      );
      await assertNoCaseCollision(root, manifest.pending.path);
      await assertExistingPathTopology(root, manifest.pending.path);
      if (writable) await assertWritable(root, manifest.pending.path);
    }

    states.push({ target: physicalTarget, manifest });
  }

  await assertPlannedTopology(states);

  return states;
}

async function recoveryPlan(states) {
  const recoveries = [];

  for (const state of states) {
    const { pending } = state.manifest;
    if (!pending) continue;

    const found = await installedHash(state.target, pending.path);

    if (found === pending.after) {
      recoveries.push({ state, adopt: pending.after });
    } else if (found === pending.before) {
      recoveries.push({ state, adopt: undefined });
    } else {
      throw Error(
        `Interrupted operation conflict on target ${state.target.id}: ` +
          `${pending.path}`,
      );
    }
  }

  return recoveries;
}

function reconcileRecovery(recoveries) {
  for (const { state, adopt } of recoveries) {
    const { pending } = state.manifest;
    if (!pending) continue;

    if (adopt !== undefined) {
      if (adopt === null) {
        delete state.manifest.files[pending.path];
      } else {
        state.manifest.files[pending.path] = adopt;
      }
    }

    state.manifest.pending = null;
  }
}

async function persistRecovery(recoveries) {
  for (const { state } of recoveries) {
    await saveManifest(state.target, state.manifest);
  }
}

async function installPlan(state) {
  const { target, manifest } = state;
  const sources = target.files;
  const actions = [];
  const conflicts = [];

  for (const [name, bytes] of sources) {
    const before = await installedHash(target, name);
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

    const before = await installedHash(target, name);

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

async function uninstallPlan(state) {
  const { target, manifest } = state;
  const actions = [];
  const conflicts = [];

  for (const [name, digest] of Object.entries(manifest.files)) {
    const before = await installedHash(target, name);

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

async function applyPlan(state, plan) {
  const { target, manifest } = state;

  for (const item of plan.actions) {
    const file = await destination(
      target.root,
      item.path,
      target.allowedPaths,
    );

    if ((await installedHash(target, item.path)) !== item.before) {
      throw Error(`Destination changed: ${item.path}`);
    }

    manifest.pending = {
      action: item.action,
      path: item.path,
      before: item.before,
      after: item.after,
    };

    await saveManifest(target, manifest);

    if (item.action === "delete") {
      if (item.before !== null) {
        await unlink(file);
      }

      delete manifest.files[item.path];
    } else {
      await mkdir(path.dirname(file), { recursive: true });

      if (item.before === null) {
        const temp = path.join(
          path.dirname(file),
          `.${path.basename(file)}.${randomUUID()}.tmp`,
        );

        try {
          await writeFile(temp, item.bytes, {
            flag: "wx",
            mode: 0o600,
          });

          // Never replace an existing unmanaged destination.
          await link(temp, file);
        } finally {
          if (await statOrNull(temp)) {
            await unlink(temp);
          }
        }
      } else {
        await atomicWrite(file, item.bytes);
      }

      manifest.files[item.path] = item.after;
    }

    manifest.pending = null;
    await saveManifest(target, manifest);
  }
}

async function removeEmptyManifest(target) {
  const manifestPath = await destination(target.root, MANIFEST);
  if (await statOrNull(manifestPath)) await unlink(manifestPath);

  try {
    await rmdir(path.join(target.root, ".agent-toolkit"));
  } catch (error) {
    if (!["ENOENT", "ENOTEMPTY"].includes(error.code)) {
      throw error;
    }
  }
}

/**
 * Execute the common lifecycle against an already-rendered, explicit target set.
 * The planner never interprets canonical component metadata.
 *
 * @param {"install" | "status" | "verify" | "uninstall"} command
 * @param {RenderResult} rendered
 * @param {{ dryRun?: boolean, acceptDegraded?: boolean }} [options]
 */
export async function executeLifecycle(command, rendered, options = {}) {
  if (!["install", "status", "verify", "uninstall"].includes(command)) {
    throw Error(`Unsupported lifecycle command: ${command}`);
  }

  if (command === "install") {
    assertCompatibilityPolicy(rendered, {
      acceptDegraded: options.acceptDegraded ?? false,
    });
  } else {
    validateRenderResult(rendered, { requireCompatibility: false });
  }

  const states = await prepareLifecycleTargets(rendered, {
    writable: command === "install" || command === "uninstall",
    requireCompatibility: command === "install",
  });
  const report = {
    harness: rendered.harness,
    targets: [],
    actions: [],
    conflicts: [],
  };

  if (command === "status" || command === "verify") {
    for (const state of states) {
      const files = [];
      let ok =
        !state.manifest.pending &&
        Object.keys(state.manifest.files).length > 0;

      for (const [name, digest] of Object.entries(state.manifest.files)) {
        const current = await installedHash(state.target, name);
        const status =
          current === digest ? "OK" : current === null ? "MISSING" : "MODIFIED";
        files.push({ path: name, status });
        if (status !== "OK") ok = false;
      }

      report.targets.push({
        id: state.target.id,
        root: state.target.root,
        pending: state.manifest.pending,
        files,
        ok,
      });
    }

    report.ok = report.targets.every((target) => target.ok);
    return report;
  }

  const recoveries = await recoveryPlan(states);
  if (recoveries.length && options.dryRun) {
    throw Error("Pending operation; rerun without --dry-run to reconcile");
  }

  reconcileRecovery(recoveries);

  for (const state of states) {
    const plan =
      command === "install"
        ? await installPlan(state)
        : await uninstallPlan(state);
    const targetReport = {
      id: state.target.id,
      root: state.target.root,
      actions: plan.actions,
      conflicts: plan.conflicts,
    };

    report.targets.push(targetReport);
    report.actions.push(
      ...plan.actions.map((action) => ({
        target: state.target.id,
        ...action,
      })),
    );
    report.conflicts.push(
      ...plan.conflicts.map((conflict) => ({
        target: state.target.id,
        message: conflict,
      })),
    );
  }

  if (report.conflicts.length || options.dryRun) return report;

  await persistRecovery(recoveries);

  for (const state of states) {
    const targetReport = report.targets.find(
      (target) => target.id === state.target.id,
    );
    await applyPlan(state, {
      actions: targetReport.actions,
      conflicts: targetReport.conflicts,
    });

    if (
      command === "uninstall" &&
      !Object.keys(state.manifest.files).length
    ) {
      await removeEmptyManifest(state.target);
    }
  }

  return report;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.command === "help") {
    console.log(help);
    return;
  }

  if (options.harness !== "copilot") {
    throw Error(
      `Unsupported harness "${options.harness}"; Stage 02 implements only ` +
        "copilot (claude-code and codex remain Stage 03/04 work)",
    );
  }

  const root = await targetRoot(options);
  let rendered = {
    harness: options.harness,
    targets: [
      {
        id: options.harness,
        root,
        allowedPaths: [...COPILOT_ALLOWED_PATHS],
        files: new Map(),
        resources: new Set(),
        protectedPaths: [],
      },
    ],
    coverage: [],
    activationRequirements: [],
    compatibility: [],
  };

  if (options.command === "install") {
    const useRemote =
      Boolean(options.github || options.ref) || !(await hasLocalSources());

    const repository = options.github ?? DEFAULT_GITHUB;
    const ref = options.ref ?? DEFAULT_REF;

    const source = useRemote
      ? await remoteSource(repository, ref)
      : await localSource();

    rendered = validateSources(source, {
      root,
      targetId: options.harness,
    });

    console.log(
      `Source: ${useRemote ? `${repository}@${source.revision}` : SOURCE}`,
    );
  }

  const report = await executeLifecycle(options.command, rendered, {
    dryRun: options.dryRun,
    acceptDegraded: options.acceptDegraded,
  });
  const multipleTargets = report.targets.length > 1;

  for (const target of report.targets) {
    console.log(
      `Target${multipleTargets && target.id ? ` [${target.id}]` : ""}: ` +
        target.root,
    );

    if (target.pending) {
      console.log(`PENDING ${target.pending.path}`);
    }

    for (const file of target.files ?? []) {
      console.log(`${file.status.padEnd(8)} ${file.path}`);
    }
  }

  if (options.command !== "status" && options.command !== "verify") {
    for (const item of report.actions) {
      console.log(
        `${
          item.action === "delete" ? "REMOVE" : item.before ? "UPDATE" : "CREATE"
        } ${multipleTargets ? `[${item.target}] ` : ""}${item.path}`,
      );
    }

    for (const conflict of report.conflicts) {
      console.error(
        `CONFLICT ${multipleTargets ? `[${conflict.target}] ` : ""}` +
          conflict.message,
      );
    }

    console.log(
      `${report.actions.length} change(s), ` +
        `${report.conflicts.length} conflict(s)`,
    );
  }

  if (report.conflicts.length) {
    process.exitCode = 1;
    return;
  }

  if (options.command === "verify" && !report.ok) {
    process.exitCode = 1;
  }

  if (options.dryRun) return;
  if (options.command === "status" || options.command === "verify") return;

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
