import type { ToolkitAgent, ToolkitStandard } from "../../contracts/types";

export function yamlPlain(value: string) {
  if (
    /^[A-Za-z0-9][A-Za-z0-9 ._/@;,-]*$/.test(value) &&
    !value.includes(": ")
  ) {
    return value;
  }

  return JSON.stringify(value);
}

export function renderCopilotAgent(agent: ToolkitAgent) {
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
  metadata.push(`disable-model-invocation: ${!agent.invocation.automatic}`);
  metadata.push("---");

  return Buffer.concat([
    Buffer.from(`${metadata.join("\n")}\n`, "utf8"),
    agent.body,
  ]);
}

export function renderCopilotStandard(standard: ToolkitStandard) {
  if (standard.activation.kind === "global") {
    return Buffer.from(standard.body);
  }

  const patterns = standard.activation.patterns;
  const metadata = `---\napplyTo: ${JSON.stringify(patterns.join(","))}\n---\n`;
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
