import type {
  Capability,
  ToolkitAgent,
  ToolkitResource,
  ToolkitSkill,
  ToolkitStandard,
} from "../contracts/types";
import { compareText, sha256 } from "../shared/util";
import {
  assertBoolean,
  assertKeys,
  assertRecord,
  assertString,
} from "./assert";
import { CAPABILITIES, SKILL_METADATA_KEYS } from "./constants";
import { validateGlob } from "./glob";
import { validateComponentId, validateRelativeResource } from "./validate";

type Described<T> = Omit<T, "body" | "resources" | "source">;

export function componentResources(
  entries: Array<[string, Buffer]>,
  componentRoot: string,
  principal: string,
): ToolkitResource[] {
  return [...entries]
    .filter(([path]) => path !== principal)
    .map(([path, bytes]) => {
      const resource = path.slice(`${componentRoot}/`.length);
      validateRelativeResource(resource, componentRoot);

      const basename = resource.split("/").at(-1);
      if (["AGENT.md", "STANDARD.md", "SKILL.md"].includes(basename ?? "")) {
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

export function agentMetadata(
  metadata: unknown,
  directory: string,
  location: string,
): Described<ToolkitAgent> {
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

    const duplicates = new Set<unknown>();

    for (const capability of tools.capabilities) {
      if (!CAPABILITIES.has(capability as string)) {
        throw Error(
          `Unknown tool capability ${String(capability)}: ${location}`,
        );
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
        : {
            mode: "allowlist",
            capabilities: [...(tools.capabilities as Capability[])],
          },
    instructions: {
      inherit: assertBoolean(
        instructions.inherit,
        `${location}.instructions.inherit`,
      ),
    },
  };
}

export function standardMetadata(
  metadata: unknown,
  directory: string,
  location: string,
): Described<ToolkitStandard> {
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
      fields.category === undefined ? undefined : (fields.category as string),
    activation:
      activation.kind === "global"
        ? { kind: "global" }
        : { kind: "paths", patterns: [...(activation.patterns as string[])] },
  };
}

export function skillMetadata(
  metadata: unknown,
  directory: string,
  location: string,
): Omit<ToolkitSkill, "principal" | "body" | "resources" | "source"> {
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
