import type { ToolkitAgent, ToolkitStandard } from "../../contracts/types";

const TOOL_MAP = {
  read: ["Read"],
  search: ["Grep", "Glob"],
  edit: ["Edit", "Write"],
  execute: ["Bash"],
  delegate: ["Agent"],
  web: ["WebFetch", "WebSearch"],
} as const;

export function claudeToolNames(agent: ToolkitAgent): string[] | undefined {
  if (agent.tools.mode === "inherit") return undefined;

  return [
    ...new Set(
      agent.tools.capabilities.flatMap((capability) => TOOL_MAP[capability]),
    ),
  ];
}

export function claudePathPattern(pattern: string) {
  if (pattern === "**" || pattern.includes("/") || pattern.startsWith("/")) {
    return pattern;
  }

  return `/${pattern}`;
}

function braceExpansionCount(pattern: string): number {
  const open = pattern.indexOf("{");
  if (open < 0) return 1;

  let depth = 0;
  let close = -1;
  for (let index = open; index < pattern.length; index++) {
    if (pattern[index] === "{") depth++;
    if (pattern[index] !== "}") continue;

    depth--;
    if (depth === 0) {
      close = index;
      break;
    }
  }

  const alternatives: string[] = [];
  let start = open + 1;
  depth = 0;

  for (let index = start; index < close; index++) {
    if (pattern[index] === "{") depth++;
    if (pattern[index] === "}") depth--;
    if (pattern[index] === "," && depth === 0) {
      alternatives.push(pattern.slice(start, index));
      start = index + 1;
    }
  }
  alternatives.push(pattern.slice(start, close));

  return alternatives.reduce(
    (count, alternative) =>
      count +
      braceExpansionCount(
        `${pattern.slice(0, open)}${alternative}${pattern.slice(close + 1)}`,
      ),
    0,
  );
}

export function isClaudePathListRepresentable(patterns: string[]) {
  if (patterns.some((pattern) => pattern.startsWith("!"))) return false;

  const expanded = patterns.reduce(
    (total, pattern) => total + braceExpansionCount(pattern),
    0,
  );

  return expanded <= 1000;
}

export function renderClaudeCodeAgent(agent: ToolkitAgent) {
  const metadata = [
    "---",
    `name: ${JSON.stringify(agent.id)}`,
    `description: ${JSON.stringify(agent.description)}`,
  ];
  const tools = claudeToolNames(agent);

  if (tools) metadata.push(`tools: ${tools.join(", ")}`);
  if (!agent.instructions.inherit) metadata.push("omitClaudeMd: true");
  metadata.push("---");

  return Buffer.concat([
    Buffer.from(`${metadata.join("\n")}\n`, "utf8"),
    agent.body,
  ]);
}

export function renderClaudeCodeStandard(standard: ToolkitStandard) {
  if (standard.activation.kind === "global") {
    return Buffer.from(standard.body);
  }

  const paths = standard.activation.patterns.map(claudePathPattern);
  const metadata = [
    "---",
    "paths:",
    ...paths.map((pattern) => `  - ${JSON.stringify(pattern)}`),
    "---",
    "",
  ].join("\n");

  return Buffer.concat([Buffer.from(metadata, "utf8"), standard.body]);
}

export function addRenderedFile(
  files: Map<string, Buffer>,
  name: string,
  bytes: Uint8Array,
) {
  if (files.has(name)) throw Error(`Duplicate rendered target: ${name}`);
  files.set(name, Buffer.from(bytes));
}
