import { sha256, compareText } from "../shared/util";
import type { ToolkitIR } from "../contracts/types";
import { CANONICAL_ROOTS } from "./constants";
import { parseComponentMarkdown } from "./markdown";
import {
  agentMetadata,
  componentResources,
  skillMetadata,
  standardMetadata,
} from "./metadata";
import { validateComponentId, validateRelativeResource } from "./validate";

export function groupedComponents(
  files: Map<string, Buffer>,
  root: string,
): Array<[string, Array<[string, Buffer]>]> {
  const grouped = new Map<string, Array<[string, Buffer]>>();

  for (const [name, bytes] of files) {
    if (!name.startsWith(`${root}/`)) continue;

    const parts = name.split("/");
    if (parts.length < 3) {
      throw Error(`Unexpected file in ${root}: ${name}`);
    }

    const directory = validateComponentId(parts[1], name);
    const key = `${root}/${directory}`;

    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)?.push([name, bytes]);
  }

  return [...grouped].sort(([left], [right]) => compareText(left, right));
}

export function requirePrincipal(
  entries: Array<[string, Buffer]>,
  principal: string,
) {
  if (!entries.some(([name]) => name === principal)) {
    throw Error(`Missing principal file: ${principal}`);
  }
}

/** Compile canonical component files into the adapter-neutral Toolkit IR. */
export function compileToolkit(
  files: Map<string, Buffer>,
  options: { revision?: string } = {},
): ToolkitIR {
  if (!(files instanceof Map))
    throw TypeError("Toolkit source files must be a Map");

  const roots = new Set(CANONICAL_ROOTS);

  for (const [name, bytes] of files) {
    validateRelativeResource(name, "source");
    if (!Buffer.isBuffer(bytes))
      throw Error(`Source value is not bytes: ${name}`);
    if (!roots.has(name.split("/")[0])) {
      throw Error(`Non-canonical source file: ${name}`);
    }
  }

  const agents = groupedComponents(files, "agents").map(([root, entries]) => {
    const directory = root.split("/")[1];
    const principal = `${root}/AGENT.md`;
    requirePrincipal(entries, principal);
    const principalBytes = files.get(principal) as Buffer;
    const { metadata, body } = parseComponentMarkdown(
      principalBytes,
      principal,
    );
    const parsed = agentMetadata(metadata, directory, principal);

    return {
      ...parsed,
      body,
      resources: componentResources(entries, root, principal),
      source: { path: principal, sha256: sha256(principalBytes) },
    };
  });

  const standards = groupedComponents(files, "standards").map(
    ([root, entries]) => {
      const directory = root.split("/")[1];
      const principal = `${root}/STANDARD.md`;
      requirePrincipal(entries, principal);
      const principalBytes = files.get(principal) as Buffer;
      const { metadata, body } = parseComponentMarkdown(
        principalBytes,
        principal,
      );
      const parsed = standardMetadata(metadata, directory, principal);

      return {
        ...parsed,
        body,
        resources: componentResources(entries, root, principal),
        source: { path: principal, sha256: sha256(principalBytes) },
      };
    },
  );

  const skills = groupedComponents(files, "skills").map(([root, entries]) => {
    const directory = root.split("/")[1];
    const principal = `${root}/SKILL.md`;
    requirePrincipal(entries, principal);
    const principalBytes = files.get(principal) as Buffer;
    const { metadata, body } = parseComponentMarkdown(
      principalBytes,
      principal,
    );
    const parsed = skillMetadata(metadata, directory, principal);

    return {
      ...parsed,
      principal: Buffer.from(principalBytes),
      body,
      resources: componentResources(entries, root, principal),
      source: { path: principal, sha256: sha256(principalBytes) },
    };
  });

  for (const collection of [agents, standards, skills] as Array<
    Array<{ id: string } | { name: string }>
  >) {
    const identities = new Set<string>();

    for (const component of collection) {
      const identity = "id" in component ? component.id : component.name;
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

  return {
    version: 1,
    source: { revision: options.revision ?? "local" },
    agents,
    standards,
    skills,
  };
}
