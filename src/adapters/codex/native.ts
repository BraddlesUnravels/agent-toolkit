import type { ToolkitAgent, ToolkitStandard } from "../../contracts/types";

export function tomlBasicString(value: string) {
  let serialized = '"';

  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (codePoint === undefined) continue;

    if (character === '"') serialized += '\\"';
    else if (character === "\\") serialized += "\\\\";
    else if (character === "\b") serialized += "\\b";
    else if (character === "\t") serialized += "\\t";
    else if (character === "\n") serialized += "\\n";
    else if (character === "\f") serialized += "\\f";
    else if (character === "\r") serialized += "\\r";
    else if (codePoint <= 0x1f || codePoint === 0x7f) {
      serialized += `\\u${codePoint.toString(16).padStart(4, "0").toUpperCase()}`;
    } else if (codePoint >= 0xd800 && codePoint <= 0xdfff) {
      throw Error("Cannot serialize an unpaired surrogate in TOML");
    } else {
      serialized += character;
    }
  }

  return `${serialized}"`;
}

export function renderCodexAgent(agent: ToolkitAgent) {
  return Buffer.from(
    [
      `name = ${tomlBasicString(agent.id)}`,
      `description = ${tomlBasicString(agent.description)}`,
      `developer_instructions = ${tomlBasicString(Buffer.from(agent.body).toString("utf8"))}`,
      "",
    ].join("\n"),
    "utf8",
  );
}

function activationLabel(standard: ToolkitStandard) {
  if (standard.activation.kind === "global") return "`global`";

  return standard.activation.patterns
    .map((pattern) => `\`${pattern.replaceAll("`", "\\`")}\``)
    .join(", ");
}

export function renderCodexStandardsIndex(standards: ToolkitStandard[]) {
  const lines = [
    "# Agent Toolkit Codex standard references",
    "",
    "These files are reference copies, not active Codex instructions. Codex",
    "does not discover path-scoped standards beside an `AGENTS.md` file or",
    "apply the patterns below automatically.",
    "",
    "## Manual opt-in",
    "",
    "To use a standard, review its activation scope, then copy the applicable",
    "instruction text into an `AGENTS.md` that you own at the relevant",
    "directory or a parent directory. Do not overwrite another file. Confirm",
    "the resulting unconditional directory scope is intentional, and remove",
    "the copied text yourself during uninstall or scope changes. The index and",
    "reference files below are never evidence of automatic activation.",
    "",
    "## Standards",
    "",
  ];

  for (const standard of standards) {
    lines.push(
      `- \`${standard.id}\` - ${activationLabel(standard)} - ` +
        `\`agent-toolkit/standards/${standard.id}/REFERENCE.md\``,
    );
  }

  lines.push("");
  return Buffer.from(lines.join("\n"), "utf8");
}

export function addRenderedFile(
  files: Map<string, Buffer>,
  name: string,
  bytes: Uint8Array,
) {
  if (files.has(name)) throw Error(`Duplicate rendered target: ${name}`);
  files.set(name, Buffer.from(bytes));
}
