// GENERATED FILE - DO NOT EDIT.
// Built from src/ by `npm run build`; verified in CI with `npm run build:check`.
// Standalone: bundles every dependency and imports only node: built-ins.


// src/main.ts
import { realpath as realpath3 } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// src/cli/main.ts
import { homedir } from "node:os";

// src/shared/util.ts
import { createHash } from "node:crypto";
function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}
function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function compareText(left, right) {
  const leftPoints = Array.from(left, (char) => char.codePointAt(0));
  const rightPoints = Array.from(
    right,
    (char) => char.codePointAt(0)
  );
  const length = Math.min(leftPoints.length, rightPoints.length);
  for (let index = 0; index < length; index++) {
    if (leftPoints[index] < rightPoints[index]) return -1;
    if (leftPoints[index] > rightPoints[index]) return 1;
  }
  return leftPoints.length - rightPoints.length;
}
function errorCode(error) {
  if (!isRecord(error)) return void 0;
  const { code } = error;
  return typeof code === "string" ? code : void 0;
}

// src/adapters/claude-code/native.ts
var TOOL_MAP = {
  read: ["Read"],
  search: ["Grep", "Glob"],
  edit: ["Edit", "Write"],
  execute: ["Bash"],
  delegate: ["Agent"],
  web: ["WebFetch", "WebSearch"]
};
function claudeToolNames(agent) {
  if (agent.tools.mode === "inherit") return void 0;
  return [
    ...new Set(
      agent.tools.capabilities.flatMap((capability) => TOOL_MAP[capability])
    )
  ];
}
function claudePathPattern(pattern) {
  if (pattern === "**" || pattern.includes("/") || pattern.startsWith("/")) {
    return pattern;
  }
  return `/${pattern}`;
}
function braceExpansionCount(pattern) {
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
  const alternatives = [];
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
    (count, alternative) => count + braceExpansionCount(
      `${pattern.slice(0, open)}${alternative}${pattern.slice(close + 1)}`
    ),
    0
  );
}
function isClaudePathListRepresentable(patterns) {
  if (patterns.some((pattern) => pattern.startsWith("!"))) return false;
  const expanded = patterns.reduce(
    (total, pattern) => total + braceExpansionCount(pattern),
    0
  );
  return expanded <= 1e3;
}
function renderClaudeCodeAgent(agent) {
  const metadata = [
    "---",
    `name: ${JSON.stringify(agent.id)}`,
    `description: ${JSON.stringify(agent.description)}`
  ];
  const tools = claudeToolNames(agent);
  if (tools) metadata.push(`tools: ${tools.join(", ")}`);
  if (!agent.instructions.inherit) metadata.push("omitClaudeMd: true");
  metadata.push("---");
  return Buffer.concat([
    Buffer.from(`${metadata.join("\n")}
`, "utf8"),
    agent.body
  ]);
}
function renderClaudeCodeStandard(standard) {
  if (standard.activation.kind === "global") {
    return Buffer.from(standard.body);
  }
  const paths = standard.activation.patterns.map(claudePathPattern);
  const metadata = [
    "---",
    "paths:",
    ...paths.map((pattern) => `  - ${JSON.stringify(pattern)}`),
    "---",
    ""
  ].join("\n");
  return Buffer.concat([Buffer.from(metadata, "utf8"), standard.body]);
}
function addRenderedFile(files, name, bytes) {
  if (files.has(name)) throw Error(`Duplicate rendered target: ${name}`);
  files.set(name, Buffer.from(bytes));
}

// src/adapters/claude-code/compatibility.ts
function compatibility(reports, component, feature, state, phase, {
  required = false,
  acknowledgement = "not-required",
  detail
}) {
  reports.push({
    component: { ...component },
    feature,
    state,
    phase,
    required,
    acknowledgement,
    detail
  });
}
function claudeCodeCompatibility(ir) {
  const reports = [];
  for (const agent of ir.agents) {
    const component = { kind: "agent", id: agent.id };
    const invocationSupported = agent.invocation.automatic && agent.invocation.explicit;
    compatibility(
      reports,
      component,
      "agent-definition",
      "translated",
      "render",
      {
        required: true,
        detail: "Claude agent metadata uses the canonical ID as native name and preserves the authored body."
      }
    );
    const hasResources = agent.resources.length > 0;
    compatibility(
      reports,
      component,
      "supporting-resources",
      hasResources ? "unsupported" : "native",
      "render",
      {
        required: true,
        acknowledgement: "forbidden",
        detail: hasResources ? "Claude's native agent filename relocates the principal from its canonical directory, so supporting resource references cannot be preserved safely." : "This agent has no supporting resources requiring principal-relative resolution."
      }
    );
    compatibility(reports, component, "tool-policy", "translated", "render", {
      required: true,
      detail: agent.tools.mode === "inherit" ? "The native tools field is omitted, inheriting tools available to subagents subject to Claude permissions." : "Neutral capabilities are expanded to documented Claude tool names; the list selects tools but is not a security sandbox."
    });
    compatibility(
      reports,
      component,
      "invocation-policy",
      invocationSupported ? "translated" : "unsupported",
      "render",
      {
        required: true,
        acknowledgement: "forbidden",
        detail: invocationSupported ? "A discovered Claude agent is eligible for model delegation and explicit invocation." : "Claude agent files cannot independently disable automatic delegation or explicit invocation."
      }
    );
    compatibility(
      reports,
      component,
      "instruction-inheritance",
      agent.instructions.inherit ? "native" : "unsupported",
      "render",
      {
        required: true,
        acknowledgement: "forbidden",
        detail: agent.instructions.inherit ? "Claude subagents inherit normal project and user instructions by default." : "Claude's omitClaudeMd setting does not faithfully prevent inherited instructions for every explicit or session-wide invocation mode."
      }
    );
    compatibility(reports, component, "discovery", "unverified", "discover", {
      detail: "Filesystem output does not prove Claude Code agent discovery."
    });
    compatibility(reports, component, "invocation", "unverified", "activate", {
      detail: "Explicit invocation is native; automatic delegation remains model- and task-dependent."
    });
    compatibility(
      reports,
      component,
      "tool-enforcement",
      "unverified",
      "enforce",
      {
        detail: "Native agent tools select available tools, but Claude permissions still apply and execution tools are not read-only enforcement."
      }
    );
  }
  for (const standard of ir.standards) {
    const component = { kind: "standard", id: standard.id };
    const representable = standard.activation.kind === "global" || isClaudePathListRepresentable(standard.activation.patterns);
    compatibility(
      reports,
      component,
      "standard-definition",
      "native",
      "render",
      {
        required: true,
        detail: "The authored standard body is preserved."
      }
    );
    compatibility(
      reports,
      component,
      "path-activation",
      !representable ? "unsupported" : standard.activation.kind === "global" ? "native" : "translated",
      "render",
      {
        required: true,
        acknowledgement: "forbidden",
        detail: !representable ? "The canonical path list cannot be represented safely by Claude paths frontmatter." : standard.activation.kind === "global" ? "Global activation omits native paths frontmatter." : "Canonical path scope is emitted as ordered Claude paths frontmatter without converting it to unconditional loading."
      }
    );
    const hasResources = standard.resources.length > 0;
    compatibility(
      reports,
      component,
      "supporting-resources",
      hasResources ? "unsupported" : "native",
      "render",
      {
        required: true,
        acknowledgement: "forbidden",
        detail: hasResources ? "Claude's native rule filename relocates the principal from its canonical directory, so supporting resource references cannot be preserved safely." : "This standard has no supporting resources requiring principal-relative resolution."
      }
    );
    compatibility(reports, component, "discovery", "unverified", "discover", {
      detail: "Filesystem output does not prove Claude Code rule discovery."
    });
    compatibility(reports, component, "activation", "unverified", "activate", {
      detail: "Actual prompt loading depends on Claude rule discovery and matching file interactions."
    });
  }
  for (const skill of ir.skills) {
    const component = { kind: "skill", id: skill.name };
    compatibility(reports, component, "skill-definition", "native", "render", {
      required: true,
      detail: "Skill principal and supporting resources are copied byte-for-byte."
    });
    compatibility(reports, component, "discovery", "unverified", "discover", {
      detail: "Filesystem output does not prove Claude Code skill discovery."
    });
    compatibility(reports, component, "selection", "unverified", "activate", {
      detail: "Explicit skill invocation is native; model selection remains context-dependent."
    });
  }
  return reports;
}
function claudeCodeCoverage(ir) {
  return claudeCodeCompatibility(ir).map((report) => ({
    component: { ...report.component },
    feature: report.feature,
    phase: report.phase,
    required: report.required,
    acknowledgement: report.acknowledgement
  })).reduce((coverage, entry) => {
    const existing = coverage.find(
      (item) => item.component.kind === entry.component.kind && item.component.id === entry.component.id
    );
    const feature = {
      feature: entry.feature,
      phase: entry.phase,
      required: entry.required,
      acknowledgement: entry.acknowledgement
    };
    if (existing) existing.features.push(feature);
    else coverage.push({ component: entry.component, features: [feature] });
    return coverage;
  }, []);
}
function claudeCodeActivationRequirements(ir) {
  return [
    ...ir.agents.map((agent) => ({
      component: { kind: "agent", id: agent.id },
      requirement: "discovery",
      detail: "Start a fresh Claude Code session and inspect its agent discovery."
    })),
    ...ir.agents.map((agent) => ({
      component: { kind: "agent", id: agent.id },
      requirement: "activation",
      detail: "Invoke the agent explicitly and observe relevant automatic delegation separately."
    })),
    ...ir.standards.map((standard) => ({
      component: { kind: "standard", id: standard.id },
      requirement: "activation",
      detail: standard.activation.kind === "global" ? "A fresh session must discover the unconditional rule." : "A file operation must match the emitted Claude paths metadata; use a nonmatching control."
    })),
    ...ir.skills.map((skill) => ({
      component: { kind: "skill", id: skill.name },
      requirement: "activation",
      detail: "Invoke the skill explicitly and separately observe model selection for a relevant task."
    }))
  ];
}

// src/adapters/claude-code/location.ts
import path2 from "node:path";

// src/adapters/harness-homes.ts
import path from "node:path";
function configuredHome(value, fallback, variable) {
  const root = value || fallback;
  if (!path.isAbsolute(root)) {
    throw Error(`${variable} must be an absolute path`);
  }
  return root;
}
function copilotHome(env, homeDirectory) {
  return configuredHome(
    env.COPILOT_HOME,
    path.join(homeDirectory, ".copilot"),
    "COPILOT_HOME"
  );
}
function claudeCodeHome(env, homeDirectory) {
  return configuredHome(
    env.CLAUDE_CONFIG_DIR,
    path.join(homeDirectory, ".claude"),
    "CLAUDE_CONFIG_DIR"
  );
}
function codexHome(env, homeDirectory) {
  return configuredHome(
    env.CODEX_HOME,
    path.join(homeDirectory, ".codex"),
    "CODEX_HOME"
  );
}
function codexUserSkillsRoot(_env, homeDirectory) {
  return path.join(homeDirectory, ".agents");
}
function conflictingHomes(resolvers) {
  const roots = [];
  for (const resolve of resolvers) {
    try {
      roots.push(resolve());
    } catch {
    }
  }
  return roots;
}

// src/adapters/claude-code/location.ts
function locateClaudeCodeRoot({
  scope,
  repo,
  env,
  homeDirectory
}) {
  if (scope === "project") {
    const repository = path2.resolve(repo ?? "");
    return {
      root: path2.join(repository, ".claude"),
      requiredDirectory: repository
    };
  }
  return {
    root: claudeCodeHome(env, homeDirectory),
    conflictingRoots: conflictingHomes([
      () => copilotHome(env, homeDirectory),
      () => codexHome(env, homeDirectory),
      () => codexUserSkillsRoot(env, homeDirectory)
    ])
  };
}

// src/adapters/claude-code/index.ts
var CLAUDE_CODE_ALLOWED_PATHS = ["agents/", "rules/", "skills/"];
function renderClaudeCode(ir, context = {}) {
  if (!isRecord(ir) || ir.version !== 1) {
    throw Error("Claude Code adapter requires ToolkitIR v1");
  }
  const files = /* @__PURE__ */ new Map();
  const resources = /* @__PURE__ */ new Set();
  for (const agent of ir.agents) {
    addRenderedFile(
      files,
      `agents/${agent.id}.md`,
      renderClaudeCodeAgent(agent)
    );
    for (const resource of agent.resources) {
      const name = `agents/${agent.id}/${resource.path}`;
      addRenderedFile(files, name, resource.bytes);
      resources.add(name);
    }
  }
  for (const standard of ir.standards) {
    addRenderedFile(
      files,
      `rules/agent-toolkit/${standard.id}.md`,
      renderClaudeCodeStandard(standard)
    );
    for (const resource of standard.resources) {
      const name = `rules/agent-toolkit/${standard.id}.resources/${resource.path}`;
      addRenderedFile(files, name, resource.bytes);
      resources.add(name);
    }
  }
  for (const skill of ir.skills) {
    const root = `skills/${skill.name}`;
    addRenderedFile(files, `${root}/SKILL.md`, skill.principal);
    for (const resource of skill.resources) {
      const name = `${root}/${resource.path}`;
      addRenderedFile(files, name, resource.bytes);
      resources.add(name);
    }
  }
  const location2 = context.targetLocations?.[0];
  return {
    harness: "claude-code",
    targets: [
      {
        id: location2?.id ?? context.targetId ?? "claude-code",
        root: location2?.root ?? context.root ?? ".",
        allowedPaths: [
          ...location2?.allowedPaths ?? context.allowedPaths ?? CLAUDE_CODE_ALLOWED_PATHS
        ],
        files,
        resources,
        protectedPaths: [
          ...location2?.protectedPaths ?? context.protectedPaths ?? []
        ],
        identityClaims: [
          {
            directory: "agents/",
            field: "name",
            extensions: [".md"],
            values: ir.agents.map((agent) => agent.id)
          }
        ]
      }
    ],
    coverage: claudeCodeCoverage(ir),
    activationRequirements: claudeCodeActivationRequirements(ir),
    compatibility: claudeCodeCompatibility(ir)
  };
}
var claudeCodeAdapter = {
  id: "claude-code",
  allowedPaths: CLAUDE_CODE_ALLOWED_PATHS,
  locateTargets: (request) => [
    {
      id: "claude-code",
      allowedPaths: CLAUDE_CODE_ALLOWED_PATHS,
      ...locateClaudeCodeRoot(request)
    }
  ],
  render: renderClaudeCode
};

// src/adapters/codex/compatibility.ts
function compatibility2(reports, component, feature, state, phase, {
  required = false,
  acknowledgement = "not-required",
  detail
}) {
  reports.push({
    component: { ...component },
    feature,
    state,
    phase,
    required,
    acknowledgement,
    detail
  });
}
function codexCompatibility(ir) {
  const reports = [];
  for (const agent of ir.agents) {
    const component = { kind: "agent", id: agent.id };
    compatibility2(
      reports,
      component,
      "agent-definition",
      "translated",
      "render",
      {
        required: true,
        detail: "The canonical ID, description and body are safely serialized as Codex custom-agent TOML."
      }
    );
    const hasResources = agent.resources.length > 0;
    compatibility2(
      reports,
      component,
      "supporting-resources",
      hasResources ? "unsupported" : "native",
      "render",
      {
        required: true,
        acknowledgement: "forbidden",
        detail: hasResources ? "A TOML custom agent has no principal-relative resource directory contract equivalent to the canonical AGENT.md directory." : "This agent has no supporting resources requiring principal-relative resolution."
      }
    );
    compatibility2(
      reports,
      component,
      "tool-policy",
      agent.tools.mode === "inherit" ? "translated" : "degraded",
      "render",
      {
        required: true,
        acknowledgement: agent.tools.mode === "inherit" ? "not-required" : "permitted",
        detail: agent.tools.mode === "inherit" ? "No per-agent feature flags are emitted; the Codex agent inherits the parent tool surface." : "Codex does not faithfully map the neutral capability allowlist. No restriction is claimed; the agent inherits parent sandbox, approvals and tools."
      }
    );
    const invocationSupported = agent.invocation.automatic && agent.invocation.explicit;
    compatibility2(
      reports,
      component,
      "invocation-policy",
      invocationSupported ? "translated" : "unsupported",
      "render",
      {
        required: true,
        acknowledgement: "forbidden",
        detail: invocationSupported ? "A discovered Codex custom agent is eligible for explicit delegation and instruction-driven automatic delegation; selection remains model-dependent." : "Codex custom-agent metadata cannot independently disable explicit or automatic delegation."
      }
    );
    compatibility2(
      reports,
      component,
      "instruction-inheritance",
      agent.instructions.inherit ? "unverified" : "unsupported",
      "activate",
      {
        required: true,
        acknowledgement: "forbidden",
        detail: agent.instructions.inherit ? "The custom agent definition is configured to inherit the session, but project instruction inheritance into delegated context requires runtime evidence." : "Codex exposes no faithful per-agent switch that disables normal instruction inheritance."
      }
    );
    compatibility2(reports, component, "discovery", "unverified", "discover", {
      detail: "Rendered TOML placement does not prove Codex discovered the custom agent."
    });
    compatibility2(reports, component, "invocation", "unverified", "activate", {
      detail: "Explicit delegation is supported; actual automatic selection remains task- and model-dependent."
    });
    compatibility2(
      reports,
      component,
      "tool-enforcement",
      "unverified",
      "enforce",
      {
        detail: "Parent sandbox and approval policy govern custom agents; agent prose and TOML metadata are not a security boundary."
      }
    );
  }
  for (const standard of ir.standards) {
    const component = { kind: "standard", id: standard.id };
    compatibility2(
      reports,
      component,
      "standard-definition",
      "native",
      "render",
      {
        required: true,
        detail: "The canonical standard principal and resources are copied byte-for-byte into an adapter-owned reference tree."
      }
    );
    compatibility2(
      reports,
      component,
      "supporting-resources",
      "native",
      "render",
      {
        required: true,
        detail: "Supporting standard resources remain relative to the copied principal."
      }
    );
    compatibility2(
      reports,
      component,
      "path-activation",
      "degraded",
      "activate",
      {
        required: true,
        acknowledgement: "permitted",
        detail: standard.activation.kind === "global" ? "Global intent is documented in the index, but Codex does not automatically activate the non-executable reference; manual AGENTS.md wiring is required." : "The canonical glob list is preserved in a reference index, but Codex has no equivalent path matcher; manual AGENTS.md wiring is required and may broaden the scope."
      }
    );
    compatibility2(reports, component, "discovery", "unverified", "discover", {
      detail: "The reference tree is not a native Codex instruction discovery source."
    });
  }
  for (const skill of ir.skills) {
    const component = { kind: "skill", id: skill.name };
    compatibility2(reports, component, "skill-definition", "native", "render", {
      required: true,
      detail: "The SKILL.md principal and nested resources are copied byte-for-byte into a documented Codex skill root."
    });
    compatibility2(reports, component, "discovery", "unverified", "discover", {
      detail: "Filesystem output does not prove Codex discovered the skill or how duplicate names resolve."
    });
    compatibility2(reports, component, "selection", "unverified", "activate", {
      detail: "Explicit $name or /skills selection is native; implicit selection remains model- and context-dependent."
    });
  }
  return reports;
}
function codexCoverage(ir) {
  return codexCompatibility(ir).map((report) => ({
    component: { ...report.component },
    feature: report.feature,
    phase: report.phase,
    required: report.required,
    acknowledgement: report.acknowledgement
  })).reduce((coverage, entry) => {
    const existing = coverage.find(
      (item) => item.component.kind === entry.component.kind && item.component.id === entry.component.id
    );
    const feature = {
      feature: entry.feature,
      phase: entry.phase,
      required: entry.required,
      acknowledgement: entry.acknowledgement
    };
    if (existing) existing.features.push(feature);
    else coverage.push({ component: entry.component, features: [feature] });
    return coverage;
  }, []);
}
function codexActivationRequirements(ir) {
  return [
    ...ir.agents.map((agent) => ({
      component: { kind: "agent", id: agent.id },
      requirement: "discovery",
      detail: "Start a fresh Codex session in a trusted project when applicable and inspect custom-agent discovery."
    })),
    ...ir.agents.map((agent) => ({
      component: { kind: "agent", id: agent.id },
      requirement: "activation",
      detail: "Delegate to the agent explicitly and separately test instruction-driven automatic delegation."
    })),
    ...ir.standards.map((standard) => ({
      component: { kind: "standard", id: standard.id },
      requirement: "activation",
      detail: "The reference and index are not automatically active. Manually copy applicable instruction text into an owned AGENTS.md and verify the directory scope."
    })),
    ...ir.skills.map((skill) => ({
      component: { kind: "skill", id: skill.name },
      requirement: "activation",
      detail: "Invoke the skill explicitly and separately observe model selection for a relevant task; account for duplicate skill names."
    }))
  ];
}

// src/adapters/codex/location.ts
import path3 from "node:path";
var CODEX_AGENT_ALLOWED_PATHS = ["agents/", "agent-toolkit/"];
var CODEX_SKILL_ALLOWED_PATHS = ["skills/"];
function locateCodexTargets({
  scope,
  repo,
  env,
  homeDirectory
}) {
  const repository = path3.resolve(repo ?? "");
  const codexRoot = scope === "project" ? path3.join(repository, ".codex") : codexHome(env, homeDirectory);
  const skillsRoot = scope === "project" ? path3.join(repository, ".agents") : codexUserSkillsRoot(env, homeDirectory);
  const conflictingRoots = scope === "user" ? conflictingHomes([
    () => copilotHome(env, homeDirectory),
    () => claudeCodeHome(env, homeDirectory)
  ]) : [];
  const requiredDirectory = scope === "project" ? repository : void 0;
  return [
    {
      id: "codex-skills",
      root: skillsRoot,
      allowedPaths: CODEX_SKILL_ALLOWED_PATHS,
      requiredDirectory,
      conflictingRoots
    },
    {
      id: "codex-home",
      root: codexRoot,
      allowedPaths: CODEX_AGENT_ALLOWED_PATHS,
      protectedPaths: [
        "AGENTS.md",
        "AGENTS.override.md",
        "config.toml",
        "rules"
      ],
      requiredDirectory,
      conflictingRoots
    }
  ];
}

// src/adapters/codex/native.ts
function tomlBasicString(value) {
  let serialized = '"';
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (codePoint === void 0) continue;
    if (character === '"') serialized += '\\"';
    else if (character === "\\") serialized += "\\\\";
    else if (character === "\b") serialized += "\\b";
    else if (character === "	") serialized += "\\t";
    else if (character === "\n") serialized += "\\n";
    else if (character === "\f") serialized += "\\f";
    else if (character === "\r") serialized += "\\r";
    else if (codePoint <= 31 || codePoint === 127) {
      serialized += `\\u${codePoint.toString(16).padStart(4, "0").toUpperCase()}`;
    } else if (codePoint >= 55296 && codePoint <= 57343) {
      throw Error("Cannot serialize an unpaired surrogate in TOML");
    } else {
      serialized += character;
    }
  }
  return `${serialized}"`;
}
function renderCodexAgent(agent) {
  return Buffer.from(
    [
      `name = ${tomlBasicString(agent.id)}`,
      `description = ${tomlBasicString(agent.description)}`,
      `developer_instructions = ${tomlBasicString(Buffer.from(agent.body).toString("utf8"))}`,
      ""
    ].join("\n"),
    "utf8"
  );
}
function activationLabel(standard) {
  if (standard.activation.kind === "global") return "`global`";
  return standard.activation.patterns.map((pattern) => `\`${pattern.replaceAll("`", "\\`")}\``).join(", ");
}
function renderCodexStandardsIndex(standards) {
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
    ""
  ];
  for (const standard of standards) {
    lines.push(
      `- \`${standard.id}\` - ${activationLabel(standard)} - \`agent-toolkit/standards/${standard.id}/REFERENCE.md\``
    );
  }
  lines.push("");
  return Buffer.from(lines.join("\n"), "utf8");
}
function addRenderedFile2(files, name, bytes) {
  if (files.has(name)) throw Error(`Duplicate rendered target: ${name}`);
  files.set(name, Buffer.from(bytes));
}

// src/adapters/codex/index.ts
var CODEX_ALLOWED_PATHS = [
  ...CODEX_AGENT_ALLOWED_PATHS,
  ...CODEX_SKILL_ALLOWED_PATHS
];
function location(context, id, fallback) {
  if (!context.targetLocations) return fallback;
  const found = context.targetLocations.find((target) => target.id === id);
  if (!found) throw Error(`Missing Codex target location: ${id}`);
  return found;
}
function renderCodex(ir, context = {}) {
  if (!isRecord(ir) || ir.version !== 1) {
    throw Error("Codex adapter requires ToolkitIR v1");
  }
  const skillsLocation = location(context, "codex-skills", {
    id: "codex-skills",
    root: ".agents",
    allowedPaths: CODEX_SKILL_ALLOWED_PATHS
  });
  const homeLocation = location(context, "codex-home", {
    id: "codex-home",
    root: ".codex",
    allowedPaths: CODEX_AGENT_ALLOWED_PATHS
  });
  const skillFiles = /* @__PURE__ */ new Map();
  const skillResources = /* @__PURE__ */ new Set();
  const homeFiles = /* @__PURE__ */ new Map();
  const homeResources = /* @__PURE__ */ new Set();
  for (const agent of ir.agents) {
    addRenderedFile2(
      homeFiles,
      `agents/${agent.id}.toml`,
      renderCodexAgent(agent)
    );
    for (const resource of agent.resources) {
      const name = `agents/${agent.id}.resources/${resource.path}`;
      addRenderedFile2(homeFiles, name, resource.bytes);
      homeResources.add(name);
    }
  }
  for (const standard of ir.standards) {
    const root = `agent-toolkit/standards/${standard.id}`;
    const principal = `${root}/REFERENCE.md`;
    addRenderedFile2(homeFiles, principal, standard.body);
    for (const resource of standard.resources) {
      const name = `${root}/${resource.path}`;
      addRenderedFile2(homeFiles, name, resource.bytes);
      homeResources.add(name);
    }
  }
  addRenderedFile2(
    homeFiles,
    "agent-toolkit/INDEX.md",
    renderCodexStandardsIndex(ir.standards)
  );
  for (const skill of ir.skills) {
    const root = `skills/${skill.name}`;
    addRenderedFile2(skillFiles, `${root}/SKILL.md`, skill.principal);
    for (const resource of skill.resources) {
      const name = `${root}/${resource.path}`;
      addRenderedFile2(skillFiles, name, resource.bytes);
      skillResources.add(name);
    }
  }
  return {
    harness: "codex",
    targets: [
      {
        id: "codex-skills",
        root: skillsLocation.root,
        allowedPaths: [...skillsLocation.allowedPaths],
        files: skillFiles,
        resources: skillResources,
        protectedPaths: [...skillsLocation.protectedPaths ?? []]
      },
      {
        id: "codex-home",
        root: homeLocation.root,
        allowedPaths: [...homeLocation.allowedPaths],
        files: homeFiles,
        resources: homeResources,
        protectedPaths: [...homeLocation.protectedPaths ?? []],
        identityClaims: [
          {
            directory: "agents/",
            field: "name",
            format: "toml",
            extensions: [".toml"],
            values: ir.agents.map((agent) => agent.id)
          }
        ]
      }
    ],
    coverage: codexCoverage(ir),
    activationRequirements: codexActivationRequirements(ir),
    compatibility: codexCompatibility(ir),
    diagnostics: [
      "Codex standard files are references only. Opt in manually from an AGENTS.md you own; this installer does not create or modify AGENTS.md."
    ]
  };
}
var codexAdapter = {
  id: "codex",
  allowedPaths: CODEX_ALLOWED_PATHS,
  locateTargets: locateCodexTargets,
  render: renderCodex
};

// src/adapters/copilot/location.ts
import path4 from "node:path";
function locateCopilotRoot({
  scope,
  repo,
  env,
  homeDirectory
}) {
  if (scope === "project") {
    const repository = path4.resolve(repo ?? "");
    return {
      root: path4.join(repository, ".github"),
      requiredDirectory: repository
    };
  }
  return {
    root: copilotHome(env, homeDirectory),
    conflictingRoots: conflictingHomes([
      () => claudeCodeHome(env, homeDirectory),
      () => codexHome(env, homeDirectory),
      () => codexUserSkillsRoot(env, homeDirectory)
    ])
  };
}

// src/adapters/copilot/compatibility.ts
function compatibility3(reports, component, feature, state, phase, {
  required = false,
  acknowledgement = "not-required",
  detail
}) {
  reports.push({
    component: { ...component },
    feature,
    state,
    phase,
    required,
    acknowledgement,
    detail
  });
}
function copilotCompatibility(ir) {
  const reports = [];
  for (const agent of ir.agents) {
    const component = { kind: "agent", id: agent.id };
    compatibility3(
      reports,
      component,
      "agent-definition",
      "translated",
      "render",
      { required: true, detail: "Native Copilot agent metadata and body." }
    );
    compatibility3(reports, component, "tool-policy", "translated", "render", {
      required: true,
      detail: agent.tools.mode === "inherit" ? "No tools list is emitted; strict-tools-list false keeps inherited session tools available subject to Copilot permissions." : "Neutral capabilities become Copilot aliases. strict-tools-list limits delegated subagents but is not a directly selected session sandbox."
    });
    compatibility3(
      reports,
      component,
      "invocation-policy",
      "translated",
      "render",
      {
        required: true,
        detail: "Model invocation and user selection are represented by disable-model-invocation and user-invocable metadata."
      }
    );
    compatibility3(
      reports,
      component,
      "instruction-inheritance",
      "translated",
      "render",
      {
        required: true,
        detail: "include-custom-instructions governs delegated subagents; a directly selected session follows normal custom-instruction rules."
      }
    );
    compatibility3(reports, component, "discovery", "unverified", "discover", {
      detail: "Filesystem output does not prove Copilot discovery."
    });
    compatibility3(reports, component, "invocation", "unverified", "activate", {
      detail: "Explicit selection is a native interaction; automatic selection remains model- and task-dependent."
    });
    compatibility3(
      reports,
      component,
      "tool-enforcement",
      "unverified",
      "enforce",
      {
        detail: "Delegated subagent tools are selected from native metadata, but permission settings still apply and the profile is not a sandbox."
      }
    );
  }
  for (const standard of ir.standards) {
    const component = { kind: "standard", id: standard.id };
    compatibility3(
      reports,
      component,
      "standard-definition",
      "native",
      "render",
      { required: true, detail: "Authored standard body is preserved." }
    );
    compatibility3(
      reports,
      component,
      "path-activation",
      standard.activation.kind === "global" ? "native" : "translated",
      "render",
      {
        required: true,
        detail: standard.activation.kind === "global" ? "Global activation omits native path metadata." : "Canonical globs are emitted as ordered Copilot applyTo metadata."
      }
    );
    compatibility3(reports, component, "discovery", "unverified", "discover", {
      detail: "Filesystem output does not prove Copilot instruction discovery."
    });
    compatibility3(reports, component, "activation", "unverified", "activate", {
      detail: "Path applicability and actual prompt loading require runtime checks."
    });
  }
  for (const skill of ir.skills) {
    const component = { kind: "skill", id: skill.name };
    compatibility3(reports, component, "skill-definition", "native", "render", {
      required: true,
      detail: "Skill principal and resources are copied byte-for-byte."
    });
    compatibility3(reports, component, "discovery", "unverified", "discover", {
      detail: "Filesystem output does not prove Copilot skill discovery."
    });
    compatibility3(reports, component, "selection", "unverified", "activate", {
      detail: "Skill selection remains model- and context-dependent."
    });
  }
  return reports;
}
function copilotCoverage(ir) {
  return copilotCompatibility(ir).map((report) => ({
    component: { ...report.component },
    feature: report.feature,
    phase: report.phase,
    required: report.required,
    acknowledgement: report.acknowledgement
  })).reduce((coverage, entry) => {
    const found = coverage.find(
      (item) => item.component.kind === entry.component.kind && item.component.id === entry.component.id
    );
    if (found) {
      found.features.push({
        feature: entry.feature,
        phase: entry.phase,
        required: entry.required,
        acknowledgement: entry.acknowledgement
      });
    } else {
      coverage.push({
        component: entry.component,
        features: [
          {
            feature: entry.feature,
            phase: entry.phase,
            required: entry.required,
            acknowledgement: entry.acknowledgement
          }
        ]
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
      detail: "Start a fresh Copilot session and inspect /agent discovery."
    })),
    ...ir.agents.map((agent) => ({
      component: { kind: "agent", id: agent.id },
      requirement: "activation",
      detail: "Explicit selection starts the agent as the session; model-driven delegation creates a subagent. Automatic invocation is not guaranteed."
    })),
    ...ir.standards.map((standard) => ({
      component: { kind: "standard", id: standard.id },
      requirement: "activation",
      detail: standard.activation.kind === "global" ? "A fresh session must discover the global standard." : "A file must match the emitted applyTo metadata in the harness."
    })),
    ...ir.skills.map((skill) => ({
      component: { kind: "skill", id: skill.name },
      requirement: "activation",
      detail: "The skill must be discovered and selected for a relevant task; use /skills reload after updates."
    }))
  ];
}

// src/adapters/copilot/native.ts
function yamlPlain(value) {
  if (/^[A-Za-z0-9][A-Za-z0-9 ._/@;,-]*$/.test(value) && !value.includes(": ")) {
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
  metadata.push(`disable-model-invocation: ${!agent.invocation.automatic}`);
  metadata.push("---");
  return Buffer.concat([
    Buffer.from(`${metadata.join("\n")}
`, "utf8"),
    agent.body
  ]);
}
function renderCopilotStandard(standard) {
  if (standard.activation.kind === "global") {
    return Buffer.from(standard.body);
  }
  const patterns = standard.activation.patterns;
  const metadata = `---
applyTo: ${JSON.stringify(patterns.join(","))}
---
`;
  return Buffer.concat([Buffer.from(metadata, "utf8"), standard.body]);
}
function addRenderedFile3(files, name, bytes) {
  if (files.has(name)) throw Error(`Duplicate rendered target: ${name}`);
  files.set(name, Buffer.from(bytes));
}

// src/adapters/copilot/index.ts
var COPILOT_ALLOWED_PATHS = ["agents/", "skills/", "instructions/"];
function renderCopilot(ir, context = {}) {
  if (!isRecord(ir) || ir.version !== 1) {
    throw Error("Copilot adapter requires ToolkitIR v1");
  }
  const files = /* @__PURE__ */ new Map();
  const resources = /* @__PURE__ */ new Set();
  for (const agent of ir.agents) {
    addRenderedFile3(
      files,
      `agents/${agent.id}.agent.md`,
      renderCopilotAgent(agent)
    );
    for (const resource of agent.resources) {
      addRenderedFile3(
        files,
        `agents/${agent.id}/${resource.path}`,
        resource.bytes
      );
      resources.add(`agents/${agent.id}/${resource.path}`);
    }
  }
  for (const standard of ir.standards) {
    const prefix = standard.category === void 0 ? "instructions" : `instructions/${standard.category}`;
    addRenderedFile3(
      files,
      `${prefix}/${standard.id}.instructions.md`,
      renderCopilotStandard(standard)
    );
    for (const resource of standard.resources) {
      addRenderedFile3(
        files,
        `${prefix}/${standard.id}/${resource.path}`,
        resource.bytes
      );
      resources.add(`${prefix}/${standard.id}/${resource.path}`);
    }
  }
  for (const skill of ir.skills) {
    const root = `skills/${skill.name}`;
    addRenderedFile3(files, `${root}/SKILL.md`, skill.principal);
    for (const resource of skill.resources) {
      addRenderedFile3(files, `${root}/${resource.path}`, resource.bytes);
      resources.add(`${root}/${resource.path}`);
    }
  }
  const compatibility4 = copilotCompatibility(ir);
  const location2 = context.targetLocations?.[0];
  const targets = [
    {
      id: location2?.id ?? context.targetId ?? "copilot",
      root: location2?.root ?? context.root ?? ".",
      allowedPaths: [
        ...location2?.allowedPaths ?? context.allowedPaths ?? COPILOT_ALLOWED_PATHS
      ],
      files,
      resources,
      protectedPaths: [
        ...location2?.protectedPaths ?? context.protectedPaths ?? []
      ]
    }
  ];
  return {
    harness: "copilot",
    targets,
    coverage: copilotCoverage(ir),
    activationRequirements: copilotActivationRequirements(ir),
    compatibility: compatibility4,
    files,
    diagnostics: []
  };
}
var copilotAdapter = {
  id: "copilot",
  allowedPaths: COPILOT_ALLOWED_PATHS,
  locateTargets: (request) => [
    {
      id: "copilot",
      allowedPaths: COPILOT_ALLOWED_PATHS,
      ...locateCopilotRoot(request)
    }
  ],
  render: renderCopilot
};

// src/adapters/index.ts
var ADAPTERS = /* @__PURE__ */ new Map([
  [claudeCodeAdapter.id, claudeCodeAdapter],
  [codexAdapter.id, codexAdapter],
  [copilotAdapter.id, copilotAdapter]
]);
function resolveAdapter(harness = "copilot") {
  const adapter = ADAPTERS.get(harness);
  if (!adapter) {
    throw Error(
      `Unsupported harness "${harness}"; implemented harnesses are copilot, claude-code and codex`
    );
  }
  return adapter;
}
function render(ir, context = {}) {
  return resolveAdapter(context.harness).render(ir, context);
}
function emptyRenderResult(harness, root) {
  const adapter = resolveAdapter(harness);
  const targets = typeof root === "string" ? [
    {
      id: adapter.id,
      root,
      allowedPaths: [...adapter.allowedPaths],
      protectedPaths: []
    }
  ] : root;
  return {
    harness: adapter.id,
    targets: targets.map((target) => ({
      ...target,
      allowedPaths: [...target.allowedPaths],
      files: /* @__PURE__ */ new Map(),
      resources: /* @__PURE__ */ new Set(),
      protectedPaths: [...target.protectedPaths ?? []]
    })),
    coverage: [],
    activationRequirements: [],
    compatibility: []
  };
}

// src/source/local.ts
import { readFile, realpath, readdir } from "node:fs/promises";
import path5 from "node:path";

// src/shared/fs.ts
import { lstat } from "node:fs/promises";
async function statOrNull(location2) {
  try {
    return await lstat(location2);
  } catch (error) {
    if (errorCode(error) === "ENOENT") return null;
    throw error;
  }
}

// src/compiler/constants.ts
var CANONICAL_ROOTS = ["agents", "standards", "skills"];
function wantedSource(name) {
  return CANONICAL_ROOTS.includes(name.split("/")[0]);
}
var COMPONENT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
var CAPABILITIES = /* @__PURE__ */ new Set([
  "read",
  "search",
  "edit",
  "execute",
  "delegate",
  "web"
]);
var SKILL_METADATA_KEYS = /* @__PURE__ */ new Set([
  "name",
  "description",
  "license",
  "compatibility",
  "metadata",
  "allowed-tools"
]);

// src/source/local.ts
var MAX_PACKAGE_JSON_BYTES = 64 * 1024;
async function readLocalTree(directory, prefix = "") {
  const info = await statOrNull(directory);
  if (!info?.isDirectory() || info.isSymbolicLink()) {
    throw Error(`Missing or unsafe source directory: ${directory}`);
  }
  const results = /* @__PURE__ */ new Map();
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === ".DS_Store" || entry.name.startsWith("._")) {
      continue;
    }
    const name = path5.posix.join(prefix, entry.name);
    const file = path5.join(directory, entry.name);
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
async function hasLocalSources(sourceRoot) {
  const sources = await Promise.all(
    CANONICAL_ROOTS.map((name) => statOrNull(path5.join(sourceRoot, name)))
  );
  return sources.every(
    (info) => info?.isDirectory() === true && !info.isSymbolicLink()
  );
}
function isInside(parent, child) {
  const relative = path5.relative(parent, child);
  return relative !== "" && relative !== ".." && !relative.startsWith(`..${path5.sep}`) && !path5.isAbsolute(relative);
}
async function installerBelongsToCheckout(sourceRoot, installerPath) {
  const installer = await statOrNull(installerPath);
  const scripts = await statOrNull(path5.join(sourceRoot, "scripts"));
  const src = await statOrNull(path5.join(sourceRoot, "src"));
  if (!installer?.isFile() || installer.isSymbolicLink() || !scripts?.isDirectory() || scripts.isSymbolicLink() || !src?.isDirectory() || src.isSymbolicLink())
    return false;
  try {
    const [installerReal, scriptsReal, srcReal] = await Promise.all([
      realpath(installerPath),
      realpath(path5.join(sourceRoot, "scripts")),
      realpath(path5.join(sourceRoot, "src"))
    ]);
    return isInside(scriptsReal, installerReal) || isInside(srcReal, installerReal);
  } catch {
    return false;
  }
}
function hasDuplicateJsonKeys(json) {
  const containers = [];
  for (let index = 0; index < json.length; index++) {
    const character = json[index];
    if (character === '"') {
      const start = index++;
      while (index < json.length && json[index] !== '"') {
        if (json[index] === "\\") index++;
        index++;
      }
      if (index >= json.length) return false;
      const container = containers.at(-1);
      if (container?.keys && container.expectingKey) {
        const key = JSON.parse(json.slice(start, index + 1));
        if (typeof key !== "string" || container.keys.has(key)) return true;
        container.keys.add(key);
        container.expectingKey = false;
      }
      continue;
    }
    if (character === "{") {
      containers.push({ closer: "}", keys: /* @__PURE__ */ new Set(), expectingKey: true });
    } else if (character === "[") {
      containers.push({ closer: "]", keys: null, expectingKey: false });
    } else if (character === "}" || character === "]") {
      const container = containers.at(-1);
      if (container?.closer === character) containers.pop();
    } else if (character === ",") {
      const container = containers.at(-1);
      if (container?.keys) container.expectingKey = true;
    }
  }
  return false;
}
async function isToolkitCheckout(sourceRoot, installerPath) {
  const [root, packageFile, srcDirectory, mainFile, localSources] = await Promise.all([
    statOrNull(sourceRoot),
    statOrNull(path5.join(sourceRoot, "package.json")),
    statOrNull(path5.join(sourceRoot, "src")),
    statOrNull(path5.join(sourceRoot, "src/main.ts")),
    hasLocalSources(sourceRoot)
  ]);
  if (!root?.isDirectory() || root.isSymbolicLink() || !packageFile?.isFile() || packageFile.isSymbolicLink() || packageFile.size > MAX_PACKAGE_JSON_BYTES || !srcDirectory?.isDirectory() || srcDirectory.isSymbolicLink() || !mainFile?.isFile() || mainFile.isSymbolicLink() || !localSources)
    return false;
  let packageValue;
  try {
    const packageJson = await readFile(
      path5.join(sourceRoot, "package.json"),
      "utf8"
    );
    if (hasDuplicateJsonKeys(packageJson)) return false;
    packageValue = JSON.parse(packageJson);
  } catch {
    return false;
  }
  if (!isRecord(packageValue) || packageValue.name !== "agent-toolkit")
    return false;
  return installerPath === void 0 || await installerBelongsToCheckout(sourceRoot, installerPath);
}
async function readCanonicalTree(directory) {
  const files = /* @__PURE__ */ new Map();
  for (const root of CANONICAL_ROOTS) {
    for (const [name, bytes] of await readLocalTree(
      path5.join(directory, root),
      root
    )) {
      files.set(name, bytes);
    }
  }
  return files;
}
async function localSource(sourceRoot) {
  return {
    files: await readCanonicalTree(sourceRoot),
    revision: "local",
    commit: null
  };
}

// src/source/remote.ts
import { gunzipSync } from "node:zlib";

// src/compiler/validate.ts
function validateComponentId(id, location2) {
  if (typeof id !== "string" || !COMPONENT_ID.test(id)) {
    throw Error(`Invalid component ID: ${location2}`);
  }
  return id;
}
function validateRelativeResource(path14, location2) {
  if (typeof path14 !== "string" || !path14 || path14.includes("\\") || path14.includes("\0") || path14.startsWith("/") || path14.split("/").some(
    (part) => !part || part === "." || part === ".." || part.includes(":")
  )) {
    throw Error(`Unsafe component resource: ${location2}/${path14}`);
  }
  return path14;
}

// src/source/archive.ts
function tarText(block, start, length) {
  return block.toString("utf8", start, start + length).split("\0", 1)[0] ?? "";
}
function paxFields(data) {
  const fields = {};
  for (let at = 0; at < data.length; ) {
    const space = data.indexOf(32, at);
    const length = Number(data.toString("ascii", at, space));
    if (space < at || !Number.isSafeInteger(length) || length < 5 || at + length > data.length) {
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
function readArchiveCommit(tar) {
  if (tar.length < 512) return null;
  const header = tar.subarray(0, 512);
  if (String.fromCharCode(header[156]) !== "g") return null;
  const rawSize = tarText(header, 124, 12).trim();
  if (!/^[0-7]+$/.test(rawSize)) return null;
  const size = Number.parseInt(rawSize, 8);
  const end = 512 + size;
  if (!Number.isSafeInteger(size) || end > tar.length) return null;
  try {
    const commit = paxFields(tar.subarray(512, end)).comment;
    return /^[0-9a-f]{40}$/.test(commit) ? commit : null;
  } catch {
    return null;
  }
}
function assertHeaderChecksum(header) {
  const stored = tarText(header, 148, 8).trim();
  if (!/^[0-7]+$/.test(stored)) throw Error("Invalid tar header checksum");
  let sum = 0;
  for (let index = 0; index < 512; index++) {
    sum += index >= 148 && index < 156 ? 32 : header[index];
  }
  if (sum !== Number.parseInt(stored, 8)) {
    throw Error("Tar header checksum mismatch");
  }
}
function extractToolkitArchive(tar) {
  const files = /* @__PURE__ */ new Map();
  let extended = {};
  let longName;
  let foundEnd = false;
  for (let at = 0; at + 512 <= tar.length; ) {
    const header = tar.subarray(at, at + 512);
    if (header.every((byte) => byte === 0)) {
      const end2 = tar.subarray(at, at + 1024);
      if (end2.length < 1024 || !end2.every((byte) => byte === 0)) {
        throw Error("Truncated GitHub archive end marker");
      }
      foundEnd = true;
      break;
    }
    assertHeaderChecksum(header);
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
    if (type === "g") {
    } else if (type === "x") {
      extended = paxFields(data);
    } else if (type === "L") {
      longName = data.toString("utf8").replace(/\0.*$/s, "").trimEnd();
    } else {
      const archivedName = extended.path ?? longName ?? originalName;
      extended = {};
      longName = void 0;
      if (type === "0" || type === "\0") {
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
        const relative = separator < 0 ? "" : archivedName.slice(separator + 1);
        if (wantedSource(relative)) {
          throw Error(`Unsupported canonical archive entry: ${relative}`);
        }
      }
    }
    at = start + Math.ceil(size / 512) * 512;
  }
  if (!foundEnd) throw Error("Missing GitHub archive end marker");
  return files;
}

// src/source/remote.ts
var MAX_COMPRESSED_BYTES = 20 * 1024 * 1024;
var MAX_TAR_BYTES = 100 * 1024 * 1024;
var REMOTE_TIMEOUT_MS = 3e4;
function normalizedRef(ref) {
  return /^[0-9a-fA-F]{40}$/.test(ref) ? ref.toLowerCase() : ref;
}
function archiveRefs(ref) {
  return /^[0-9a-f]{40}$/.test(ref) || ref.startsWith("refs/") ? [ref] : [`refs/heads/${ref}`, `refs/tags/${ref}`];
}
async function fetchArchive(repo, ref, fetchImpl, signal) {
  let response;
  for (const candidate of archiveRefs(ref)) {
    const archiveRef = candidate.split("/").map(encodeURIComponent).join("/");
    const url = `https://github.com/${repo}/archive/${archiveRef}.tar.gz`;
    response = await fetchImpl(url, { signal });
    if (response.ok || response.status !== 404) break;
  }
  if (!response?.ok) {
    if (response?.status === 404 && /^[0-9a-fA-F]{7,39}$/.test(ref)) {
      throw Error(
        `GitHub ref "${ref}" was not found. Abbreviated commit SHAs are not supported; pass the full 40-character SHA.`
      );
    }
    throw Error(`GitHub archive HTTP ${response?.status}`);
  }
  if (response.body === null)
    throw Error("GitHub archive response had no body");
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.byteLength;
    if (total > MAX_COMPRESSED_BYTES) {
      throw Error("Compressed archive exceeds 20 MB");
    }
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}
function inflateGithubArchive(compressed) {
  return gunzipSync(compressed, { maxOutputLength: MAX_TAR_BYTES });
}
async function remoteSource(repo, ref, fetchImpl = globalThis.fetch, timeoutMs = REMOTE_TIMEOUT_MS) {
  const controller = new AbortController();
  let timer;
  const revision = normalizedRef(ref);
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(Error(`Remote archive request timed out after ${timeoutMs} ms`));
    }, timeoutMs);
  });
  let compressed;
  try {
    compressed = await Promise.race([
      fetchArchive(repo, revision, fetchImpl, controller.signal),
      deadline
    ]);
  } finally {
    if (timer !== void 0) clearTimeout(timer);
  }
  const tar = inflateGithubArchive(compressed);
  return {
    files: extractToolkitArchive(tar),
    revision,
    commit: /^[0-9a-f]{40}$/.test(revision) ? revision : readArchiveCommit(tar)
  };
}

// src/version.ts
var INSTALLER_VERSION = true ? "0.5.0" : "0.0.0-dev";

// src/app/acquire.ts
var DEFAULT_GITHUB = "BraddlesUnravels/agent-toolkit";
var DEFAULT_REF = "main";
async function acquireSource(options, { sourceRoot, installerPath, fetchImpl, log }) {
  const explicitlyRemote = Boolean(options.github || options.ref);
  const canonicalDirectories = !explicitlyRemote && await hasLocalSources(sourceRoot);
  const trustedCheckout = canonicalDirectories && await isToolkitCheckout(sourceRoot, installerPath);
  if (trustedCheckout) {
    return {
      source: await localSource(sourceRoot),
      description: sourceRoot,
      provenance: {
        kind: "local",
        commit: null,
        installer: INSTALLER_VERSION
      }
    };
  }
  const repository = options.github ?? DEFAULT_GITHUB;
  const ref = options.ref ?? DEFAULT_REF;
  if (canonicalDirectories && log)
    log(
      `NOTE: Ignoring canonical-looking directories at ${sourceRoot}: not an agent-toolkit checkout. Using ${repository}@${ref}.`
    );
  const source = await remoteSource(repository, ref, fetchImpl);
  const commit = source.commit ?? null;
  return {
    source,
    description: `${repository}@${source.revision} (commit ${commit ?? "unknown"})`,
    provenance: {
      kind: "github",
      repository,
      ref: source.revision,
      commit,
      installer: INSTALLER_VERSION
    }
  };
}

// src/compiler/assert.ts
function assertRecord(value, location2) {
  if (!isRecord(value)) throw Error(`Expected object: ${location2}`);
  return value;
}
function assertKeys(value, {
  required = [],
  optional = []
}, location2) {
  const record = assertRecord(value, location2);
  const known = /* @__PURE__ */ new Set([...required, ...optional]);
  for (const key of required) {
    if (!Object.hasOwn(record, key)) {
      throw Error(`Missing metadata field ${key}: ${location2}`);
    }
  }
  for (const key of Object.keys(record)) {
    if (!known.has(key)) {
      throw Error(`Unknown metadata field ${key}: ${location2}`);
    }
  }
  return record;
}
function assertString(value, location2, allowEmpty = false) {
  if (typeof value !== "string" || !allowEmpty && !value.trim()) {
    throw Error(`Invalid string: ${location2}`);
  }
  return value;
}
function assertBoolean(value, location2) {
  if (typeof value !== "boolean") {
    throw Error(`Invalid boolean: ${location2}`);
  }
  return value;
}

// src/compiler/yaml.ts
function indentOf(text) {
  return /^ */.exec(text)[0].length;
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
function parseYamlScalar(value, location2) {
  const trimmed = value.trim();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (trimmed === "null" || trimmed === "Null" || trimmed === "NULL" || trimmed === "~") {
    return null;
  }
  if (/^[-+]?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?$/.test(trimmed) && Number.isFinite(Number(trimmed))) {
    return Number(trimmed);
  }
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    const body = trimmed.slice(1, -1).trim();
    if (!body) return [];
    return splitYamlInline(body).map(
      (item) => parseYamlScalar(item, `${location2}[]`)
    );
  }
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    const body = trimmed.slice(1, -1).trim();
    const result = /* @__PURE__ */ Object.create(null);
    for (const part of body ? splitYamlInline(body) : []) {
      const match = /^([\w-]+):(?:\s*(.*))?$/.exec(part);
      if (!match) throw Error(`Invalid inline YAML object: ${location2}`);
      if (Object.hasOwn(result, match[1])) {
        throw Error(`Duplicate metadata field ${match[1]}: ${location2}`);
      }
      result[match[1]] = parseYamlScalar(match[2] || "", location2);
    }
    return result;
  }
  if (trimmed.startsWith('"')) {
    if (!trimmed.endsWith('"') || trimmed.length < 2) {
      throw Error(`Invalid quoted YAML string: ${location2}`);
    }
    try {
      return JSON.parse(trimmed);
    } catch {
      throw Error(`Invalid quoted YAML string: ${location2}`);
    }
  }
  if (trimmed.startsWith("'")) {
    if (!trimmed.endsWith("'") || trimmed.length < 2) {
      throw Error(`Invalid quoted YAML string: ${location2}`);
    }
    return trimmed.slice(1, -1).replaceAll("''", "'");
  }
  if (trimmed.endsWith('"') || trimmed.endsWith("'")) {
    throw Error(`Invalid quoted YAML string: ${location2}`);
  }
  if (!trimmed || trimmed.startsWith("- ") || trimmed.includes("\0") || /^[>|!&*%@`]/.test(trimmed)) {
    throw Error(`Unsupported YAML value: ${location2}`);
  }
  return trimmed;
}
function parseMetadataYaml(source, location2) {
  const lines = source.replace(/\r\n/g, "\n").split("\n").map((text, index) => ({ text, index })).filter(({ text }) => {
    const trimmed = text.trim();
    return trimmed && !trimmed.startsWith("#");
  });
  function parseBlock(at, indent) {
    if (at >= lines.length) return [void 0, at];
    const first = lines[at];
    const firstIndent = indentOf(first.text);
    if (firstIndent !== indent) {
      throw Error(
        `Invalid YAML indentation at line ${first.index + 1}: ${location2}`
      );
    }
    const sequence = first.text.slice(indent).startsWith("- ");
    if (sequence) {
      const values = [];
      while (at < lines.length) {
        const line = lines[at];
        const currentIndent = indentOf(line.text);
        if (currentIndent < indent) break;
        if (currentIndent !== indent || !line.text.slice(indent).startsWith("- ")) {
          throw Error(
            `Invalid YAML sequence at line ${line.index + 1}: ${location2}`
          );
        }
        const value2 = line.text.slice(indent + 2).trim();
        if (value2) {
          values.push(parseYamlScalar(value2, `${location2}:${line.index + 1}`));
          at++;
        } else {
          const [child, next] = parseBlock(at + 1, indent + 2);
          if (child === void 0) {
            throw Error(`Missing YAML sequence value: ${location2}`);
          }
          values.push(child);
          at = next;
        }
      }
      return [values, at];
    }
    const value = /* @__PURE__ */ Object.create(null);
    while (at < lines.length) {
      const line = lines[at];
      const currentIndent = indentOf(line.text);
      if (currentIndent < indent) break;
      if (currentIndent !== indent) {
        throw Error(
          `Invalid YAML indentation at line ${line.index + 1}: ${location2}`
        );
      }
      const pair = /^([\w-]+):(?:\s*(.*?))?\s*$/.exec(line.text.slice(indent));
      if (!pair) {
        throw Error(
          `Invalid YAML mapping at line ${line.index + 1}: ${location2}`
        );
      }
      if (Object.hasOwn(value, pair[1])) {
        throw Error(`Duplicate metadata field ${pair[1]}: ${location2}`);
      }
      if (pair[2]) {
        value[pair[1]] = parseYamlScalar(
          pair[2],
          `${location2}:${line.index + 1}`
        );
        at++;
        continue;
      }
      const [child, next] = parseBlock(at + 1, indent + 2);
      if (child === void 0) {
        throw Error(`Missing YAML value for ${pair[1]}: ${location2}`);
      }
      value[pair[1]] = child;
      at = next;
    }
    return [value, at];
  }
  if (!lines.length) throw Error(`Empty metadata: ${location2}`);
  const [metadata, consumed] = parseBlock(0, 0);
  if (consumed !== lines.length) throw Error(`Invalid metadata: ${location2}`);
  return assertRecord(metadata, location2);
}

// src/compiler/markdown.ts
function parseComponentMarkdown(bytes, location2) {
  if (bytes.length >= 3 && bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191) {
    throw Error(`BOM is not permitted in canonical frontmatter: ${location2}`);
  }
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw Error(`Invalid UTF-8: ${location2}`);
  }
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) {
    throw Error(`Frontmatter must start on line 1: ${location2}`);
  }
  return {
    metadata: parseMetadataYaml(match[1], location2),
    body: Buffer.from(
      bytes.subarray(Buffer.byteLength(text.slice(0, match[0].length), "utf8"))
    )
  };
}

// src/compiler/glob.ts
function validateGlob(pattern, location2) {
  if (typeof pattern !== "string" || !pattern || pattern.includes("\\") || // Control characters are rejected deliberately.
  // eslint-disable-next-line no-control-regex
  /[\x00-\x1f\x7f]/.test(pattern) || pattern.startsWith("/") || pattern.startsWith("./") || pattern.split("/").some((part) => part === "." || part === "..") || pattern.includes("//")) {
    throw Error(`Invalid glob pattern at ${location2}: ${String(pattern)}`);
  }
  const stack = [];
  for (const char of pattern) {
    if (char === "{" || char === "[") stack.push(char);
    if (char === "}" || char === "]") {
      const expected = char === "}" ? "{" : "[";
      if (stack.pop() !== expected) {
        throw Error(`Unbalanced glob pattern at ${location2}: ${pattern}`);
      }
    }
  }
  if (stack.length || /{\s*}/.test(pattern) || /\[\s*\]/.test(pattern)) {
    throw Error(`Invalid glob pattern at ${location2}: ${pattern}`);
  }
  try {
    for (const expanded of expandBraces(pattern)) {
      new RegExp(`^(?:${globExpression(expanded)})$`);
    }
  } catch {
    throw Error(`Invalid glob pattern at ${location2}: ${pattern}`);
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
  return alternatives.flatMap(
    (alternative) => expandBraces(
      `${pattern.slice(0, open)}${alternative}${pattern.slice(close + 1)}`
    )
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
function matchesToolkitGlob(pattern, candidate) {
  validateGlob(pattern, "matchesToolkitGlob");
  if (typeof candidate !== "string" || !candidate || candidate.startsWith("/") || candidate.includes("\\") || candidate.split("/").includes("..")) {
    return false;
  }
  const expressions = expandBraces(pattern).map(globExpression);
  return new RegExp(`^(?:${expressions.join("|")})$`).test(candidate);
}

// src/compiler/metadata.ts
function componentResources(entries, componentRoot, principal) {
  return [...entries].filter(([path14]) => path14 !== principal).map(([path14, bytes]) => {
    const resource = path14.slice(`${componentRoot}/`.length);
    validateRelativeResource(resource, componentRoot);
    const basename = resource.split("/").at(-1);
    if (["AGENT.md", "STANDARD.md", "SKILL.md"].includes(basename ?? "")) {
      throw Error(`Unexpected nested principal: ${path14}`);
    }
    return {
      path: resource,
      bytes: Buffer.from(bytes),
      sha256: sha256(bytes)
    };
  }).sort((left, right) => compareText(left.path, right.path));
}
function agentMetadata(metadata, directory, location2) {
  const fields = assertKeys(
    metadata,
    {
      required: [
        "id",
        "name",
        "description",
        "invocation",
        "tools",
        "instructions"
      ]
    },
    location2
  );
  const id = validateComponentId(fields.id, location2);
  if (id !== directory) {
    throw Error(`Agent directory does not match metadata ID: ${location2}`);
  }
  const invocation = assertKeys(
    fields.invocation,
    { required: ["automatic", "explicit"] },
    `${location2}.invocation`
  );
  const tools = assertRecord(fields.tools, `${location2}.tools`);
  const mode = tools.mode;
  if (mode === "inherit") {
    assertKeys(tools, { required: ["mode"] }, `${location2}.tools`);
  } else if (mode === "allowlist") {
    assertKeys(
      tools,
      { required: ["mode", "capabilities"] },
      `${location2}.tools`
    );
    if (!Array.isArray(tools.capabilities) || !tools.capabilities.length) {
      throw Error(`Tool allowlist must not be empty: ${location2}`);
    }
    const duplicates = /* @__PURE__ */ new Set();
    for (const capability of tools.capabilities) {
      if (!CAPABILITIES.has(capability)) {
        throw Error(
          `Unknown tool capability ${String(capability)}: ${location2}`
        );
      }
      if (duplicates.has(capability)) {
        throw Error(`Duplicate tool capability ${capability}: ${location2}`);
      }
      duplicates.add(capability);
    }
  } else {
    throw Error(`Invalid tool mode ${String(mode)}: ${location2}`);
  }
  const instructions = assertKeys(
    fields.instructions,
    { required: ["inherit"] },
    `${location2}.instructions`
  );
  return {
    id,
    name: assertString(fields.name, `${location2}.name`),
    description: assertString(fields.description, `${location2}.description`),
    invocation: {
      automatic: assertBoolean(
        invocation.automatic,
        `${location2}.invocation.automatic`
      ),
      explicit: assertBoolean(
        invocation.explicit,
        `${location2}.invocation.explicit`
      )
    },
    tools: mode === "inherit" ? { mode: "inherit" } : {
      mode: "allowlist",
      capabilities: [...tools.capabilities]
    },
    instructions: {
      inherit: assertBoolean(
        instructions.inherit,
        `${location2}.instructions.inherit`
      )
    }
  };
}
function standardMetadata(metadata, directory, location2) {
  const fields = assertKeys(
    metadata,
    { required: ["id", "activation"], optional: ["category"] },
    location2
  );
  const id = validateComponentId(fields.id, location2);
  if (id !== directory) {
    throw Error(`Standard directory does not match metadata ID: ${location2}`);
  }
  if (fields.category !== void 0) {
    validateComponentId(
      assertString(fields.category, `${location2}.category`),
      `${location2}.category`
    );
  }
  const activation = assertRecord(fields.activation, `${location2}.activation`);
  if (activation.kind === "global") {
    assertKeys(activation, { required: ["kind"] }, `${location2}.activation`);
  } else if (activation.kind === "paths") {
    assertKeys(
      activation,
      { required: ["kind", "patterns"] },
      `${location2}.activation`
    );
    if (!Array.isArray(activation.patterns) || !activation.patterns.length) {
      throw Error(`Path activation requires patterns: ${location2}`);
    }
    const seen = /* @__PURE__ */ new Set();
    for (const pattern of activation.patterns) {
      validateGlob(pattern, location2);
      if (seen.has(pattern)) {
        throw Error(`Duplicate activation glob ${pattern}: ${location2}`);
      }
      seen.add(pattern);
    }
  } else {
    throw Error(`Invalid activation kind: ${location2}`);
  }
  return {
    id,
    category: fields.category === void 0 ? void 0 : fields.category,
    activation: activation.kind === "global" ? { kind: "global" } : { kind: "paths", patterns: [...activation.patterns] }
  };
}
function skillMetadata(metadata, directory, location2) {
  const fields = assertKeys(
    metadata,
    {
      required: ["name", "description"],
      optional: [...SKILL_METADATA_KEYS].filter(
        (key) => key !== "name" && key !== "description"
      )
    },
    location2
  );
  const name = validateComponentId(fields.name, `${location2}.name`);
  if (name !== directory) {
    throw Error(`Skill directory does not match metadata name: ${location2}`);
  }
  const description = assertString(
    fields.description,
    `${location2}.description`
  );
  for (const key of ["license", "compatibility", "allowed-tools"]) {
    if (fields[key] !== void 0) {
      assertString(fields[key], `${location2}.${key}`);
    }
  }
  if (fields.metadata !== void 0) {
    const custom = assertRecord(fields.metadata, `${location2}.metadata`);
    for (const [key, value] of Object.entries(custom)) {
      assertString(key, `${location2}.metadata key`, false);
      assertString(value, `${location2}.metadata.${key}`, true);
    }
  }
  return {
    name,
    description,
    metadata: { ...fields }
  };
}

// src/compiler/compile.ts
function groupedComponents(files, root) {
  const grouped = /* @__PURE__ */ new Map();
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
function requirePrincipal(entries, principal) {
  if (!entries.some(([name]) => name === principal)) {
    throw Error(`Missing principal file: ${principal}`);
  }
}
function compileToolkit(files, options = {}) {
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
    const principalBytes = files.get(principal);
    const { metadata, body } = parseComponentMarkdown(
      principalBytes,
      principal
    );
    const parsed = agentMetadata(metadata, directory, principal);
    return {
      ...parsed,
      body,
      resources: componentResources(entries, root, principal),
      source: { path: principal, sha256: sha256(principalBytes) }
    };
  });
  const standards = groupedComponents(files, "standards").map(
    ([root, entries]) => {
      const directory = root.split("/")[1];
      const principal = `${root}/STANDARD.md`;
      requirePrincipal(entries, principal);
      const principalBytes = files.get(principal);
      const { metadata, body } = parseComponentMarkdown(
        principalBytes,
        principal
      );
      const parsed = standardMetadata(metadata, directory, principal);
      return {
        ...parsed,
        body,
        resources: componentResources(entries, root, principal),
        source: { path: principal, sha256: sha256(principalBytes) }
      };
    }
  );
  const skills = groupedComponents(files, "skills").map(([root, entries]) => {
    const directory = root.split("/")[1];
    const principal = `${root}/SKILL.md`;
    requirePrincipal(entries, principal);
    const principalBytes = files.get(principal);
    const { metadata, body } = parseComponentMarkdown(
      principalBytes,
      principal
    );
    const parsed = skillMetadata(metadata, directory, principal);
    return {
      ...parsed,
      principal: Buffer.from(principalBytes),
      body,
      resources: componentResources(entries, root, principal),
      source: { path: principal, sha256: sha256(principalBytes) }
    };
  });
  for (const collection of [agents, standards, skills]) {
    const identities = /* @__PURE__ */ new Set();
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
    skills
  };
}

// src/app/prepare.ts
function renderSource(source, {
  harness,
  root,
  targetLocations,
  targetId
}) {
  const ir = compileToolkit(source.files, { revision: source.revision });
  return render(ir, {
    harness,
    root,
    targetLocations,
    targetId: targetId ?? harness,
    sourceRevision: source.revision
  });
}
async function compileToolkitDirectory(directory, options = {}) {
  return compileToolkit(await readCanonicalTree(directory), options);
}

// src/lifecycle/execute.ts
import { isDeepStrictEqual } from "node:util";

// src/shared/paths.ts
import path6 from "node:path";
function managedPath(name) {
  if (typeof name !== "string" || !/^[^\0]+$/.test(name) || name.includes("\\") || name.startsWith("/") || name.split("/").some(
    (part) => !part || part === "." || part === ".." || part.includes(":")
  )) {
    throw Error(`Unsafe file path: ${String(name)}`);
  }
  return name;
}
function isProtectedPath(target, name) {
  const basename = path6.posix.basename(name).toLowerCase();
  if (["agents.md", "claude.md", "settings"].includes(basename) || basename.startsWith("settings.")) {
    return true;
  }
  return (target.protectedPaths ?? []).some(
    (protectedPath) => name === protectedPath || name.startsWith(`${protectedPath}/`)
  );
}
function pathContains(parent, child) {
  const relative = path6.relative(parent, child);
  return relative === "" || relative !== ".." && !relative.startsWith(`..${path6.sep}`) && !path6.isAbsolute(relative);
}

// src/contracts/render-result.ts
function oneOf(options, value) {
  return typeof value === "string" && options.includes(value);
}
var COMPATIBILITY_STATES = /* @__PURE__ */ new Set([
  "native",
  "translated",
  "degraded",
  "unsupported",
  "unverified"
]);
var COMPATIBILITY_PHASES = /* @__PURE__ */ new Set([
  "render",
  "discover",
  "activate",
  "enforce"
]);
function validateRenderResult(input, { requireCompatibility = true } = {}) {
  if (!isRecord(input) || typeof input.harness !== "string") {
    throw Error("Invalid render result");
  }
  const result = input;
  if (!Array.isArray(result.targets) || !result.targets.length) {
    throw Error("Render result requires at least one target");
  }
  if (requireCompatibility && !Array.isArray(result.activationRequirements)) {
    throw Error("Render result requires activation requirements");
  }
  if (requireCompatibility && !Array.isArray(result.compatibility)) {
    throw Error("Render result requires a compatibility report");
  }
  if (requireCompatibility && (!Array.isArray(result.coverage) || !result.coverage.length)) {
    throw Error("Render result requires component compatibility coverage");
  }
  const targetIds = /* @__PURE__ */ new Set();
  for (const target of result.targets) {
    if (!isRecord(target) || typeof target.id !== "string" || !target.id || typeof target.root !== "string" || !Array.isArray(target.allowedPaths) || !target.allowedPaths.length || !(target.files instanceof Map) || !(target.resources instanceof Set)) {
      throw Error("Invalid rendered target");
    }
    if (target.protectedPaths !== void 0 && (!Array.isArray(target.protectedPaths) || target.protectedPaths.some((name) => typeof name !== "string"))) {
      throw Error("Invalid protected target paths");
    }
    for (const protectedPath of target.protectedPaths ?? []) {
      managedPath(protectedPath);
    }
    if (target.identityClaims !== void 0 && (!Array.isArray(target.identityClaims) || target.identityClaims.some(
      (claim) => !isRecord(claim) || typeof claim.directory !== "string" || !claim.directory.endsWith("/") || typeof claim.field !== "string" || !claim.field || claim.format !== void 0 && !oneOf(["frontmatter", "toml"], claim.format) || !Array.isArray(claim.extensions) || !claim.extensions.length || claim.extensions.some(
        (extension) => typeof extension !== "string" || !extension.startsWith(".")
      ) || !Array.isArray(claim.values) || !claim.values.length || claim.values.some((value) => typeof value !== "string" || !value)
    ))) {
      throw Error("Invalid rendered identity claims");
    }
    for (const claim of target.identityClaims ?? []) {
      managedPath(claim.directory.slice(0, -1));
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
    const folded = /* @__PURE__ */ new Map();
    for (const [rawName, bytes] of target.files) {
      const name = managedPath(rawName);
      if (!allowedPaths.some((prefix) => name.startsWith(prefix))) {
        throw Error(`Rendered path is outside target allowlist: ${name}`);
      }
      if (!Buffer.isBuffer(bytes)) {
        throw Error(`Rendered target is not bytes: ${name}`);
      }
      const key = name.toLowerCase();
      if (folded.has(key)) {
        throw Error(
          `Case-colliding rendered targets: ${folded.get(key)} and ${name}`
        );
      }
      folded.set(key, name);
    }
    for (const name of target.resources) {
      if (!target.files.has(name)) {
        throw Error(
          `Rendered resource is not in target files: ${String(name)}`
        );
      }
    }
  }
  if (!requireCompatibility) return result;
  const declaredCoverage = /* @__PURE__ */ new Map();
  const components = /* @__PURE__ */ new Map();
  for (const coverage of result.coverage) {
    if (!isRecord(coverage) || !isRecord(coverage.component) || !oneOf(["agent", "standard", "skill"], coverage.component.kind) || typeof coverage.component.id !== "string" || !Array.isArray(coverage.features) || !coverage.features.length) {
      throw Error("Invalid component compatibility coverage");
    }
    const componentKey = `${String(coverage.component.kind)}:${coverage.component.id}`;
    if (components.has(componentKey)) {
      throw Error(`Duplicate component coverage: ${componentKey}`);
    }
    components.set(componentKey, coverage.component);
    let hasRender = false;
    for (const feature of coverage.features) {
      if (!isRecord(feature) || typeof feature.feature !== "string" || !COMPATIBILITY_PHASES.has(feature.phase) || typeof feature.required !== "boolean" || !oneOf(
        ["not-required", "permitted", "forbidden"],
        feature.acknowledgement
      )) {
        throw Error(`Invalid feature coverage: ${componentKey}`);
      }
      if (feature.phase === "render") hasRender = true;
      const featureKey = `${componentKey}:${feature.feature}:${String(feature.phase)}`;
      if (declaredCoverage.has(featureKey)) {
        throw Error(`Duplicate feature coverage: ${featureKey}`);
      }
      declaredCoverage.set(featureKey, feature);
    }
    if (!hasRender) {
      throw Error(
        `Component coverage requires a render feature: ${componentKey}`
      );
    }
  }
  for (const requirement of result.activationRequirements) {
    if (!isRecord(requirement) || !isRecord(requirement.component) || !oneOf(["agent", "standard", "skill"], requirement.component.kind) || typeof requirement.component.id !== "string" || !oneOf(
      ["discovery", "activation", "enforcement"],
      requirement.requirement
    ) || typeof requirement.detail !== "string") {
      throw Error("Invalid activation requirement");
    }
    const componentKey = `${String(requirement.component.kind)}:${requirement.component.id}`;
    if (!components.has(componentKey)) {
      throw Error(
        `Activation requirement has no component coverage: ${componentKey}`
      );
    }
  }
  const coveredActivation = new Set(
    result.activationRequirements.map(
      (requirement) => `${requirement.component.kind}:${requirement.component.id}`
    )
  );
  for (const componentKey of components.keys()) {
    if (!coveredActivation.has(componentKey)) {
      throw Error(`Component has no activation requirement: ${componentKey}`);
    }
  }
  const reportedCoverage = /* @__PURE__ */ new Map();
  for (const report of result.compatibility) {
    if (!isRecord(report) || !isRecord(report.component) || !oneOf(["agent", "standard", "skill"], report.component.kind) || typeof report.component.id !== "string" || typeof report.feature !== "string" || !COMPATIBILITY_STATES.has(report.state) || !COMPATIBILITY_PHASES.has(report.phase) || typeof report.required !== "boolean" || !oneOf(
      ["not-required", "permitted", "forbidden"],
      report.acknowledgement
    ) || typeof report.detail !== "string") {
      throw Error("Invalid compatibility diagnostic");
    }
    const componentKey = `${String(report.component.kind)}:${report.component.id}`;
    const featureKey = `${componentKey}:${report.feature}:${String(report.phase)}`;
    const expected = declaredCoverage.get(featureKey);
    if (!expected) {
      throw Error(`Compatibility diagnostic is not covered: ${featureKey}`);
    }
    if (reportedCoverage.has(featureKey)) {
      throw Error(`Duplicate compatibility diagnostic: ${featureKey}`);
    }
    if (expected.required !== report.required || expected.acknowledgement !== report.acknowledgement) {
      throw Error(
        `Compatibility diagnostic conflicts with coverage: ${featureKey}`
      );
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

// src/policy/compatibility.ts
function assertCompatibilityPolicy(input, { acceptDegraded = false } = {}) {
  const result = validateRenderResult(input);
  for (const report of result.compatibility) {
    if (report.state === "unsupported" && report.required) {
      throw Error(
        `Unsupported required semantic: ${report.component.kind} ${report.component.id} / ${report.feature} / ${report.phase}`
      );
    }
    if (report.state !== "degraded" || !report.required) continue;
    if (report.acknowledgement !== "permitted") {
      throw Error(
        `Degraded required semantic cannot be acknowledged: ${report.component.kind} ${report.component.id} / ${report.feature}`
      );
    }
    if (!acceptDegraded) {
      throw Error(
        `Degraded required semantics require --accept-degraded: ${report.component.kind} ${report.component.id} / ${report.feature}`
      );
    }
  }
  return result;
}

// src/lifecycle/apply.ts
import { randomUUID as randomUUID2 } from "node:crypto";
import { link, mkdir as mkdir2, unlink as unlink3, writeFile as writeFile2 } from "node:fs/promises";
import path10 from "node:path";

// src/lifecycle/fs.ts
import { randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import {
  access,
  lstat as lstat2,
  mkdir,
  readdir as readdir2,
  readFile as readFile2,
  realpath as realpath2,
  rename,
  unlink,
  writeFile
} from "node:fs/promises";
import path7 from "node:path";

// src/lifecycle/constants.ts
var MANIFEST = ".agent-toolkit/manifest.json";
var SHA256 = /^[a-f0-9]{64}$/;

// src/lifecycle/fs.ts
async function physicalDirectory(location2) {
  let cursor = path7.resolve(location2);
  const missing = [];
  for (; ; ) {
    try {
      const resolved = await realpath2(cursor);
      if (!(await lstat2(resolved)).isDirectory()) {
        throw Error(`Not a directory: ${cursor}`);
      }
      return path7.join(resolved, ...missing.reverse());
    } catch (error) {
      if (errorCode(error) !== "ENOENT") throw error;
      const entry = await statOrNull(cursor);
      if (entry?.isSymbolicLink()) {
        throw Error(`Broken directory symlink: ${cursor}`, { cause: error });
      }
      const parent = path7.dirname(cursor);
      if (parent === cursor) {
        throw Error(`Cannot resolve directory: ${location2}`, { cause: error });
      }
      missing.push(path7.basename(cursor));
      cursor = parent;
    }
  }
}
async function destination(root, relative, allowedPaths) {
  if (relative !== MANIFEST) {
    managedPath(relative);
    if (!allowedPaths.some((prefix) => relative.startsWith(prefix))) {
      throw Error(`Path is outside the adapter's allowed paths: ${relative}`);
    }
  }
  const full = path7.resolve(root, ...relative.split("/"));
  let cursor = path7.parse(full).root;
  for (const part of path7.relative(cursor, full).split(path7.sep)) {
    if (!part) continue;
    cursor = path7.join(cursor, part);
    if ((await statOrNull(cursor))?.isSymbolicLink()) {
      throw Error(`Symlink inside destination: ${cursor}`);
    }
  }
  return full;
}
async function installedHash(target, name) {
  const file = await destination(target.root, name, target.allowedPaths);
  const info = await statOrNull(file);
  if (!info) return null;
  if (!info.isFile()) {
    throw Error(`Not a file: ${file}`);
  }
  return sha256(await readFile2(file));
}
async function atomicWrite(file, bytes, { mode = 420 } = {}) {
  await mkdir(path7.dirname(file), { recursive: true });
  const temp = path7.join(
    path7.dirname(file),
    `.${path7.basename(file)}.${randomUUID()}.tmp`
  );
  try {
    await writeFile(temp, bytes, {
      flag: "wx",
      mode
    });
    await rename(temp, file);
  } finally {
    if (await statOrNull(temp)) {
      await unlink(temp);
    }
  }
}
async function assertNoCaseCollision(root, relative) {
  const parts = relative.split("/");
  let cursor = root;
  for (const part of parts) {
    const info = await statOrNull(cursor);
    if (!info) return;
    if (!info.isDirectory()) return;
    for (const entry of await readdir2(cursor)) {
      if (entry !== part && entry.toLowerCase() === part.toLowerCase()) {
        throw Error(
          `Case-colliding destination: ${path7.join(cursor, entry)} and ${part}`
        );
      }
    }
    cursor = path7.join(cursor, part);
  }
}
async function assertWritable(root, relative) {
  let cursor = path7.dirname(path7.join(root, ...relative.split("/")));
  while (!await statOrNull(cursor)) {
    const parent = path7.dirname(cursor);
    if (parent === cursor) {
      throw Error(`Cannot find writable ancestor for: ${relative}`);
    }
    cursor = parent;
  }
  const info = await lstat2(cursor);
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw Error(`Writable ancestor is not a physical directory: ${cursor}`);
  }
  await access(cursor, fsConstants.W_OK);
}
async function assertExistingPathTopology(root, relative) {
  const parts = relative.split("/");
  let cursor = root;
  for (let index = 0; index < parts.length; index++) {
    cursor = path7.join(cursor, parts[index]);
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

// src/lifecycle/manifest-store.ts
import { readFile as readFile3, rmdir, unlink as unlink2 } from "node:fs/promises";
import path8 from "node:path";

// src/lifecycle/journal.ts
var pendingRoots = /* @__PURE__ */ new WeakMap();
function rememberPendingRoot(pending, root) {
  pendingRoots.set(pending, root);
}
function classifyPending(pending, found, targetId) {
  if (found === pending.after) return { adopt: pending.after };
  if (found === pending.before) return { adopt: void 0 };
  const root = pendingRoots.get(pending);
  throw Error(
    `Interrupted operation conflict on target ${targetId}` + (root ? ` at ${root}` : "") + `: pending ${pending.action} ${pending.path}. See docs/installation.md#recovering-from-an-interrupted-operation`
  );
}
function reconcileRecovery(recoveries) {
  for (const { state, adopt } of recoveries) {
    const { pending } = state.manifest;
    if (!pending) continue;
    if (adopt !== void 0) {
      if (adopt === null) {
        Reflect.deleteProperty(state.manifest.files, pending.path);
      } else {
        state.manifest.files[pending.path] = adopt;
      }
    }
    state.manifest.pending = null;
  }
}

// src/lifecycle/manifest.ts
var SOURCE_KEYS = /* @__PURE__ */ new Set([
  "kind",
  "repository",
  "ref",
  "commit",
  "installer"
]);
var COMMIT = /^[0-9a-f]{40}$/;
function isGithubRepository(value) {
  const parts = value.split("/");
  if (parts.length !== 2) return false;
  const [owner, repository] = parts;
  return /^[A-Za-z0-9-]+$/.test(owner) && /^[A-Za-z0-9_.-]+$/.test(repository) && repository !== "." && repository !== "..";
}
function hasControlCharacter(value) {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code <= 31 || code === 127) return true;
  }
  return false;
}
function emptyManifest() {
  return { version: 1, files: {}, pending: null };
}
function assertManagedByTarget(target, name, label) {
  managedPath(name);
  if (!target.allowedPaths.some((prefix) => name.startsWith(prefix))) {
    throw Error(`${label} path is outside target allowlist: ${name}`);
  }
  if (isProtectedPath(target, name)) {
    throw Error(`${label} claims a protected path: ${name}`);
  }
}
function validateOwnedFiles(files, target) {
  const folded = /* @__PURE__ */ new Map();
  for (const [name, digest] of Object.entries(files)) {
    assertManagedByTarget(target, name, "Manifest");
    if (typeof digest !== "string" || !SHA256.test(digest)) {
      throw Error(`Invalid manifest hash: ${name}`);
    }
    const key = name.toLowerCase();
    if (folded.has(key)) {
      throw Error(
        `Case-colliding manifest paths: ${folded.get(key)} and ${name}`
      );
    }
    folded.set(key, name);
  }
}
function validatePending(pending, target) {
  assertManagedByTarget(target, pending.path, "Pending manifest");
  if (!["write", "delete"].includes(pending.action) || pending.before !== null && !SHA256.test(pending.before) || pending.after !== null && !SHA256.test(pending.after) || pending.action === "write" && pending.after === null || pending.action === "delete" && pending.after !== null) {
    throw Error("Invalid pending operation");
  }
}
function parseManifestSource(value) {
  if (!isRecord(value) || Object.keys(value).some((key) => !SOURCE_KEYS.has(key)) || value.kind !== "github" && value.kind !== "local" || typeof value.installer !== "string" || value.installer.length === 0 || value.installer.length > 64 || hasControlCharacter(value.installer) || value.commit !== null && (typeof value.commit !== "string" || !COMMIT.test(value.commit)))
    throw Error("Invalid manifest source record");
  if (value.kind === "local") {
    if (value.commit !== null || value.repository !== void 0 || value.ref !== void 0)
      throw Error("Invalid manifest source record");
    return {
      kind: "local",
      commit: null,
      installer: value.installer
    };
  }
  if (typeof value.repository !== "string" || !isGithubRepository(value.repository) || typeof value.ref !== "string" || !/^[\w./-]+$/.test(value.ref) || value.ref.includes(".."))
    throw Error("Invalid manifest source record");
  return {
    kind: "github",
    repository: value.repository,
    ref: value.ref,
    commit: value.commit,
    installer: value.installer
  };
}
function parseManifest(value, target) {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.files) || Array.isArray(value.files)) {
    throw Error("Invalid ownership manifest");
  }
  validateOwnedFiles(value.files, target);
  const pending = value.pending ?? null;
  if (pending) validatePending(pending, target);
  if (value.source === void 0) {
    return {
      version: 1,
      files: value.files,
      pending
    };
  }
  return {
    version: 1,
    files: value.files,
    pending,
    source: parseManifestSource(value.source)
  };
}
function serializeManifest(manifest) {
  const value = {
    version: manifest.version,
    files: manifest.files,
    pending: manifest.pending,
    ...manifest.source === void 0 ? {} : { source: manifest.source }
  };
  return Buffer.from(JSON.stringify(value, null, 2) + "\n");
}

// src/lifecycle/manifest-store.ts
async function readManifest(target) {
  const file = await destination(target.root, MANIFEST, target.allowedPaths);
  if (!await statOrNull(file)) return emptyManifest();
  const contents = await readFile3(file, "utf8");
  let manifest;
  try {
    manifest = parseManifest(JSON.parse(contents), target);
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw Error(
      `Invalid ownership manifest at ${file}: ${reason}. The installer will not modify this target until the manifest is repaired or restored. See docs/installation.md#recovering-from-a-damaged-manifest`,
      { cause }
    );
  }
  if (manifest.pending) rememberPendingRoot(manifest.pending, target.root);
  return manifest;
}
async function saveManifest(target, manifest) {
  await atomicWrite(
    await destination(target.root, MANIFEST, target.allowedPaths),
    serializeManifest(manifest),
    { mode: 384 }
  );
}
async function removeEmptyManifest(target) {
  const manifestPath = await destination(
    target.root,
    MANIFEST,
    target.allowedPaths
  );
  if (await statOrNull(manifestPath)) await unlink2(manifestPath);
  try {
    await rmdir(path8.join(target.root, ".agent-toolkit"));
  } catch (error) {
    if (!["ENOENT", "ENOTEMPTY"].includes(errorCode(error) ?? "")) throw error;
  }
}

// src/lifecycle/prune.ts
import { lstat as lstat3, rmdir as rmdir2 } from "node:fs/promises";
import path9 from "node:path";
function pathDepth(value) {
  return value.split(path9.sep).filter(Boolean).length;
}
async function pruneEmptyParents(target, deletedPaths) {
  const candidates = /* @__PURE__ */ new Set();
  for (const deletedPath of deletedPaths) {
    const prefix = [...target.allowedPaths].filter((allowed) => deletedPath.startsWith(allowed)).sort((left, right) => right.length - left.length)[0];
    if (!prefix) continue;
    const file = await destination(
      target.root,
      deletedPath,
      target.allowedPaths
    );
    const boundary = path9.resolve(
      target.root,
      ...prefix.replace(/\/$/, "").split("/")
    );
    let directory = path9.dirname(file);
    while (directory !== boundary && directory.length > boundary.length) {
      candidates.add(directory);
      directory = path9.dirname(directory);
    }
  }
  for (const directory of [...candidates].sort(
    (left, right) => pathDepth(right) - pathDepth(left)
  )) {
    let info;
    try {
      info = await lstat3(directory);
    } catch (error) {
      if (errorCode(error) === "ENOENT") continue;
      throw error;
    }
    if (!info.isDirectory() || info.isSymbolicLink()) continue;
    try {
      await rmdir2(directory);
    } catch (error) {
      if (["ENOTEMPTY", "EEXIST", "ENOENT"].includes(errorCode(error) ?? ""))
        continue;
      throw error;
    }
  }
}

// src/lifecycle/apply.ts
async function createExclusive(file, bytes) {
  const temp = path10.join(
    path10.dirname(file),
    `.${path10.basename(file)}.${randomUUID2()}.tmp`
  );
  try {
    await writeFile2(temp, bytes, { flag: "wx", mode: 420 });
    await link(temp, file);
  } finally {
    if (await statOrNull(temp)) await unlink3(temp);
  }
}
async function applyAction(manifest, item, file) {
  if (item.action === "delete") {
    if (item.before !== null) await unlink3(file);
    Reflect.deleteProperty(manifest.files, item.path);
    return;
  }
  await mkdir2(path10.dirname(file), { recursive: true });
  if (item.before === null) {
    await createExclusive(file, item.bytes);
  } else {
    await atomicWrite(file, item.bytes);
  }
  manifest.files[item.path] = item.after;
}
async function applyPlan(state, plan) {
  const { target, manifest } = state;
  const deletedPaths = [];
  for (const item of plan.actions) {
    const file = await destination(target.root, item.path, target.allowedPaths);
    if (await installedHash(target, item.path) !== item.before) {
      throw Error(`Destination changed: ${item.path}`);
    }
    manifest.pending = {
      action: item.action,
      path: item.path,
      before: item.before,
      after: item.after
    };
    await saveManifest(target, manifest);
    await applyAction(manifest, item, file);
    if (item.action === "delete") deletedPaths.push(item.path);
    manifest.pending = null;
    await saveManifest(target, manifest);
  }
  await pruneEmptyParents(target, deletedPaths);
}

// src/lifecycle/inspect.ts
async function observeHashes(target, names) {
  const observed = /* @__PURE__ */ new Map();
  for (const name of names) {
    observed.set(name, await installedHash(target, name));
  }
  return observed;
}

// src/lifecycle/plan.ts
function installObservationPaths(files, owned) {
  return [.../* @__PURE__ */ new Set([...files.keys(), ...Object.keys(owned)])];
}
function planInstall(files, owned, observed) {
  const actions = [];
  const conflicts = [];
  for (const [name, bytes] of files) {
    const before = observed.get(name) ?? null;
    const recorded = owned[name] ?? null;
    const after = sha256(bytes);
    if (recorded && before !== recorded && before !== null) {
      conflicts.push(`${name}: modified since installation`);
    } else if (!recorded && before !== null) {
      conflicts.push(`${name}: existing unmanaged file`);
    } else if (before !== after) {
      actions.push({ action: "write", path: name, before, after, bytes });
    }
  }
  for (const [name, recorded] of Object.entries(owned)) {
    if (files.has(name)) continue;
    const before = observed.get(name) ?? null;
    if (before !== null && before !== recorded) {
      conflicts.push(`${name}: modified; cannot remove`);
    } else {
      actions.push({ action: "delete", path: name, before, after: null });
    }
  }
  return { actions, conflicts };
}
function planUninstall(owned, observed) {
  const actions = [];
  const conflicts = [];
  for (const [name, digest] of Object.entries(owned)) {
    const before = observed.get(name) ?? null;
    if (before !== null && before !== digest) {
      conflicts.push(`${name}: modified since installation`);
    } else {
      actions.push({ action: "delete", path: name, before, after: null });
    }
  }
  return { actions, conflicts };
}
function planVerification(manifest, observed) {
  const files = [];
  let ok = !manifest.pending && Object.keys(manifest.files).length > 0;
  for (const [name, digest] of Object.entries(manifest.files)) {
    const current = observed.get(name) ?? null;
    const status = current === digest ? "OK" : current === null ? "MISSING" : "MODIFIED";
    files.push({ path: name, status });
    if (status !== "OK") ok = false;
  }
  return { files, ok };
}

// src/lifecycle/preflight.ts
import path12 from "node:path";
import { readdir as readdir3, readFile as readFile4 } from "node:fs/promises";

// src/lifecycle/native-identity.ts
function frontmatterFieldValue(line, field) {
  const quoted = line.match(/^\s*"((?:\\.|[^"\\])*)"\s*:\s*(.*)$/);
  if (quoted) {
    if (quoted[1].includes("\\")) {
      throw Error(`Cannot parse native ${field} frontmatter key`);
    }
    return quoted[1] === field ? quoted[2] : void 0;
  }
  const literal = line.match(/^\s*'((?:''|[^'])*)'\s*:\s*(.*)$/);
  if (literal) {
    if (literal[1].includes("''")) {
      throw Error(`Cannot parse native ${field} frontmatter key`);
    }
    return literal[1] === field ? literal[2] : void 0;
  }
  const escapedField = field.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return line.match(new RegExp(`^\\s*${escapedField}\\s*:\\s*(.*)$`))?.[1];
}
function frontmatterScalar(frontmatter, lineIndex, field) {
  const value = frontmatterFieldValue(frontmatter[lineIndex], field);
  if (value === void 0) return void 0;
  const trimmed = value.trim();
  if (!trimmed) {
    const continuation = [];
    for (const next of frontmatter.slice(lineIndex + 1)) {
      if (!next.trim() || next.trimStart().startsWith("#")) continue;
      if (!/^\s/.test(next)) break;
      const scalar2 = next.trim().replace(/\s+#.*$/, "");
      if (!scalar2 || scalar2.startsWith("- ") || scalar2.startsWith("'") || scalar2.startsWith('"') || scalar2.startsWith(">") || scalar2.startsWith("|") || /^[*!&[{]/.test(scalar2) || /^[-?:](?:\s|$)/.test(scalar2)) {
        throw Error(`Cannot parse native ${field} frontmatter scalar`);
      }
      continuation.push(scalar2);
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
      const parsed = JSON.parse(trimmed.slice(0, closing + 1));
      return typeof parsed === "string" ? parsed : void 0;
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
function frontmatterIdentity(bytes, field) {
  const text = bytes.toString("utf8").replaceAll("\r\n", "\n");
  if (!text.startsWith("---\n")) return void 0;
  const end = text.indexOf("\n---\n", 4);
  if (end < 0) return void 0;
  const frontmatter = text.slice(4, end).split("\n");
  const firstContent = frontmatter.find((line) => line.trim() && !line.trimStart().startsWith("#"))?.trimStart();
  if (frontmatter.some((line) => /^\s*(?:<<\s*:|\?)(?:\s|$)/.test(line)) || firstContent?.startsWith("{")) {
    throw Error(`Cannot parse native ${field} frontmatter structure`);
  }
  let identity;
  let declared = false;
  for (let lineIndex = 0; lineIndex < frontmatter.length; lineIndex++) {
    const parsed = frontmatterScalar(frontmatter, lineIndex, field);
    if (parsed === void 0) continue;
    if (declared) {
      throw Error(`Cannot parse native ${field} frontmatter structure`);
    }
    declared = true;
    identity = parsed;
  }
  return identity;
}
function decodeTomlBasicString(value, multiline = false) {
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
    const simple = {
      b: "\b",
      t: "	",
      n: "\n",
      f: "\f",
      r: "\r",
      '"': '"',
      "\\": "\\"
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
function tomlStringDelimiter(text) {
  return text.startsWith('"""') || text.startsWith("'''") ? text.slice(0, 3) : text[0] === '"' || text[0] === "'" ? text[0] : void 0;
}
function findBasicStringEnd(text, start, delimiter) {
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
  return void 0;
}
function tomlStringIdentity(value) {
  const text = value.trimStart();
  const delimiter = tomlStringDelimiter(text);
  if (!delimiter) throw Error("Cannot parse TOML identity scalar");
  const start = delimiter.length;
  const closing = findBasicStringEnd(text, start, delimiter);
  if (closing === void 0) {
    throw Error("Cannot parse TOML identity scalar");
  }
  const remainder = text.slice(closing + delimiter.length).trim();
  if (remainder && !remainder.startsWith("#")) {
    throw Error("Cannot parse TOML identity scalar");
  }
  const raw = text.slice(start, closing);
  const multiline = delimiter.length === 3;
  const normalized = multiline && raw.startsWith("\n") ? raw.slice(1) : raw;
  return delimiter.startsWith('"') ? decodeTomlBasicString(normalized, multiline) : normalized;
}
function tomlQuotedKey(value) {
  const quote = value[0];
  if (quote !== '"' && quote !== "'") return void 0;
  for (let index = 1; index < value.length; index++) {
    if (quote === '"' && value[index] === "\\") {
      index++;
      continue;
    }
    if (value[index] !== quote) continue;
    const raw = value.slice(1, index);
    return {
      key: quote === '"' ? decodeTomlBasicString(raw) : raw,
      rest: value.slice(index + 1)
    };
  }
  throw Error("Cannot parse TOML identity key");
}
function tomlAssignment(line) {
  const trimmed = line.trimStart();
  if (!trimmed || trimmed.startsWith("#")) return void 0;
  if (trimmed.startsWith("[")) return { table: true };
  const quoted = tomlQuotedKey(trimmed);
  if (quoted) {
    const match2 = quoted.rest.match(/^\s*=(.*)$/);
    if (!match2) return void 0;
    return { key: quoted.key, value: match2[1] };
  }
  const match = trimmed.match(/^([A-Za-z0-9_-]+)\s*=(.*)$/);
  return match ? { key: match[1], value: match[2] } : void 0;
}
function tomlIdentity(bytes, field) {
  const text = bytes.toString("utf8").replaceAll("\r\n", "\n");
  const lines = text.split("\n");
  for (let index = 0; index < lines.length; index++) {
    const assignment = tomlAssignment(lines[index]);
    if (!assignment) continue;
    if ("table" in assignment) return void 0;
    if (assignment.key !== field) continue;
    let expression = assignment.value;
    if (!expression.trimStart().startsWith('"""') && !expression.trimStart().startsWith("'''")) {
      return tomlStringIdentity(expression);
    }
    for (let continuation = index + 1; ; continuation++) {
      const trimmed = expression.trimStart();
      const delimiter = tomlStringDelimiter(trimmed);
      if (delimiter && findBasicStringEnd(trimmed, delimiter.length, delimiter) !== void 0) {
        break;
      }
      if (continuation >= lines.length) break;
      expression += `
${lines[continuation]}`;
    }
    return tomlStringIdentity(expression);
  }
  return void 0;
}

// src/lifecycle/topology.ts
import path11 from "node:path";
function assertPlannedTopology(states) {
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
      full: path11.join(state.target.root, ...MANIFEST.split("/"))
    });
    for (const [relative] of state.target.files) {
      destinations.push({
        target: state.target.id,
        relative,
        full: path11.join(state.target.root, ...relative.split("/"))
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
          `Colliding planned destinations: [${left.target}] ${left.relative} and [${right.target}] ${right.relative}`
        );
      }
      const leftContainsRight = pathContains(foldedLeft, foldedRight);
      const rightContainsLeft = pathContains(foldedRight, foldedLeft);
      if (leftContainsRight || rightContainsLeft) {
        throw Error(
          `File/directory planned destination collision: [${left.target}] ${left.relative} and [${right.target}] ${right.relative}`
        );
      }
    }
  }
}

// src/lifecycle/preflight.ts
async function assertSafeDestination(root, relative, allowedPaths, writable) {
  await destination(root, relative, allowedPaths);
  await assertNoCaseCollision(root, relative);
  await assertExistingPathTopology(root, relative);
  if (writable) await assertWritable(root, relative);
}
async function physicalRoot(target, roots) {
  if (!path12.isAbsolute(target.root)) {
    throw Error(`Target root must be absolute: ${target.root}`);
  }
  const root = await physicalDirectory(target.root);
  const rootKey = root.toLowerCase();
  if (roots.has(rootKey)) {
    throw Error(
      `Rendered targets resolve to the same or case-colliding root: ${roots.get(rootKey)} and ${root}`
    );
  }
  roots.set(rootKey, root);
  return root;
}
function identityMessagePath(value) {
  let safe = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    safe += code > 31 && (code < 127 || code > 159) ? character : `\\u${code.toString(16).padStart(4, "0")}`;
  }
  return safe;
}
async function assertNoIdentityCollision(target, manifest) {
  for (const claim of target.identityClaims ?? []) {
    const directory = path12.join(
      target.root,
      ...claim.directory.split("/").filter(Boolean)
    );
    const pending = manifest.pending?.path;
    const expected = new Set(claim.values.map((value) => value.toLowerCase()));
    const entries = [];
    const visit = async (current, relativePrefix) => {
      let children;
      try {
        children = await readdir3(current, { withFileTypes: true });
      } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
          return;
        }
        throw error;
      }
      for (const child of children) {
        if (child.isSymbolicLink() || !child.isDirectory() && !child.isFile()) {
          continue;
        }
        const full = path12.join(current, child.name);
        const relative = `${relativePrefix}${child.name}`;
        if (child.isDirectory()) await visit(full, `${relative}/`);
        else if (claim.extensions.some(
          (extension) => child.name.toLowerCase().endsWith(extension.toLowerCase())
        )) {
          entries.push({
            full,
            relative: `${claim.directory}${relative}`
          });
        }
      }
    };
    await visit(directory, "");
    for (const entry of entries) {
      if (target.files.has(entry.relative) || Object.hasOwn(manifest.files, entry.relative) || pending === entry.relative) {
        continue;
      }
      const bytes = await readFile4(entry.full);
      let identity;
      try {
        identity = claim.format === "toml" ? tomlIdentity(bytes, claim.field) : frontmatterIdentity(bytes, claim.field);
      } catch (cause) {
        const detail = cause instanceof Error ? cause.message : String(cause);
        throw Error(
          `Cannot read native ${claim.field} from ${identityMessagePath(entry.relative)} in ${identityMessagePath(target.root)}: ${detail}. Fix the file's frontmatter/TOML or move it out of ${identityMessagePath(claim.directory)}, then rerun.`,
          { cause }
        );
      }
      if (identity && expected.has(identity.toLowerCase())) {
        throw Error(
          `Native ${claim.field} collision: ${identityMessagePath(entry.relative)} declares ${JSON.stringify(identity)}`
        );
      }
    }
  }
}
async function prepareTarget(target, root, writable) {
  const physicalTarget = {
    ...target,
    root,
    files: new Map(target.files),
    resources: new Set(target.resources),
    protectedPaths: [...target.protectedPaths ?? []]
  };
  const { allowedPaths } = physicalTarget;
  for (const [name] of physicalTarget.files) {
    managedPath(name);
    if (isProtectedPath(physicalTarget, name)) {
      throw Error(`Adapter attempted to manage a protected path: ${name}`);
    }
    await assertSafeDestination(root, name, allowedPaths, writable);
  }
  await destination(root, MANIFEST, allowedPaths);
  await assertExistingPathTopology(root, MANIFEST);
  if (writable) await assertWritable(root, MANIFEST);
  const manifest = await readManifest(physicalTarget);
  const recorded = Object.keys(manifest.files);
  if (manifest.pending) recorded.push(manifest.pending.path);
  for (const name of recorded) {
    await assertSafeDestination(root, name, allowedPaths, writable);
  }
  await assertNoIdentityCollision(physicalTarget, manifest);
  return { target: physicalTarget, manifest };
}
async function prepareLifecycleTargets(result, {
  writable = false,
  requireCompatibility = true
} = {}) {
  validateRenderResult(result, { requireCompatibility });
  const roots = /* @__PURE__ */ new Map();
  const states = [];
  for (const target of result.targets) {
    const root = await physicalRoot(target, roots);
    states.push(await prepareTarget(target, root, writable));
  }
  assertPlannedTopology(states);
  return states;
}

// src/lifecycle/recovery.ts
async function recoveryPlan(states) {
  const recoveries = [];
  for (const state of states) {
    const { pending } = state.manifest;
    if (!pending) continue;
    const found = await installedHash(state.target, pending.path);
    const { adopt } = classifyPending(pending, found, state.target.id);
    recoveries.push({ state, adopt });
  }
  return recoveries;
}
async function persistRecovery(recoveries) {
  for (const { state } of recoveries) {
    if (!state.target) continue;
    await saveManifest(state.target, state.manifest);
  }
}

// src/lifecycle/execute.ts
var COMMANDS = [
  "install",
  "status",
  "verify",
  "uninstall"
];
async function inspectTargets(states, report) {
  for (const { target, manifest } of states) {
    const observed = await observeHashes(target, Object.keys(manifest.files));
    const { files, ok } = planVerification(manifest, observed);
    report.targets.push({
      id: target.id,
      root: target.root,
      pending: manifest.pending,
      files,
      ok,
      source: manifest.source ?? null
    });
  }
  report.ok = report.targets.every((target) => target.ok);
  return report;
}
async function planTarget(command, { target, manifest }) {
  if (command === "uninstall") {
    const owned = manifest.files;
    return planUninstall(
      owned,
      await observeHashes(target, Object.keys(owned))
    );
  }
  const paths = installObservationPaths(target.files, manifest.files);
  return planInstall(
    target.files,
    manifest.files,
    await observeHashes(target, paths)
  );
}
async function planTargets(command, states, report) {
  for (const state of states) {
    const plan = await planTarget(command, state);
    const id = state.target.id;
    report.targets.push({
      id,
      root: state.target.root,
      actions: plan.actions,
      conflicts: plan.conflicts
    });
    report.actions.push(
      ...plan.actions.map((action) => ({ target: id, ...action }))
    );
    report.conflicts.push(
      ...plan.conflicts.map((conflict) => ({ target: id, message: conflict }))
    );
  }
}
async function applyTargets(command, states, report) {
  for (const state of states) {
    const planned = report.targets.find(
      (target) => target.id === state.target.id
    );
    const actions = planned?.actions ?? [];
    const conflicts = planned?.conflicts ?? [];
    await applyPlan(state, { actions, conflicts });
    if (command === "uninstall" && !Object.keys(state.manifest.files).length) {
      await removeEmptyManifest(state.target);
    }
  }
}
async function executeLifecycle(command, rendered, options = {}) {
  if (!COMMANDS.includes(command)) {
    throw Error(`Unsupported lifecycle command: ${command}`);
  }
  if (command === "install") {
    assertCompatibilityPolicy(rendered, {
      acceptDegraded: options.acceptDegraded ?? false
    });
  } else {
    validateRenderResult(rendered, { requireCompatibility: false });
  }
  const states = await prepareLifecycleTargets(rendered, {
    writable: command === "install" || command === "uninstall",
    requireCompatibility: command === "install"
  });
  const report = {
    harness: rendered.harness,
    targets: [],
    actions: [],
    conflicts: []
  };
  if (command === "status" || command === "verify") {
    return inspectTargets(states, report);
  }
  const recoveries = await recoveryPlan(states);
  if (recoveries.length && options.dryRun) {
    throw Error("Pending operation; rerun without --dry-run to reconcile");
  }
  reconcileRecovery(recoveries);
  await planTargets(command, states, report);
  if (report.conflicts.length || options.dryRun) return report;
  await persistRecovery(recoveries);
  await applyTargets(command, states, report);
  if (command === "install" && options.provenance !== void 0) {
    for (const state of states) {
      if (isDeepStrictEqual(state.manifest.source, options.provenance))
        continue;
      state.manifest.source = options.provenance;
      await saveManifest(state.target, state.manifest);
    }
  }
  return report;
}

// src/cli/args.ts
import path13 from "node:path";
var help = `agent-toolkit installer ${INSTALLER_VERSION}

Usage:
  node install.mjs --version
  node install.mjs install --scope user|project [--harness copilot|claude-code|codex] [--repo ABSOLUTE_PATH] [--dry-run] [--accept-degraded]
  node install.mjs install --scope user|project [--harness copilot|claude-code|codex] [--repo ABSOLUTE_PATH] [--github OWNER/REPO] [--ref BRANCH_TAG_OR_FULL_SHA] [--dry-run] [--accept-degraded]
  node install.mjs status|verify|uninstall --scope user|project [--harness copilot|claude-code|codex] [--repo ABSOLUTE_PATH] [--dry-run for uninstall]

A complete local checkout is used when present; otherwise files are fetched from
BraddlesUnravels/agent-toolkit@main. Override with --github and/or --ref.
Implemented harnesses are copilot, claude-code and codex; --harness defaults
to copilot. Codex standards require explicit --accept-degraded because their
references are not natively path-activated. Private repositories are not
supported.`;
var COMMANDS2 = ["install", "status", "verify", "uninstall"];
var VALUE_FLAGS = ["--scope", "--repo", "--github", "--ref", "--harness"];
function parseArgs(argv) {
  const [command, ...args] = argv;
  if (command === "help" || command === "--help" || !command) {
    return { command: "help" };
  }
  if (command === "--version") {
    if (args.length) throw Error(`Unknown argument: ${args[0]}`);
    return { command: "version" };
  }
  if (!COMMANDS2.includes(command)) {
    throw Error(help);
  }
  const values = {};
  let dryRun = false;
  let acceptDegraded = false;
  const supplied = /* @__PURE__ */ new Set();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (supplied.has(arg)) {
      throw Error(`Duplicate argument: ${arg}`);
    }
    supplied.add(arg);
    if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--accept-degraded") {
      acceptDegraded = true;
    } else if (VALUE_FLAGS.includes(arg)) {
      const value = args[++i];
      if (!value || value.startsWith("--")) {
        throw Error(`Missing value for ${arg}`);
      }
      values[arg.slice(2)] = value;
    } else {
      throw Error(`Unknown argument: ${arg}`);
    }
  }
  const { scope, repo, github, ref } = values;
  if (scope !== "user" && scope !== "project") {
    throw Error("--scope must be user or project");
  }
  const options = {
    command,
    dryRun,
    harness: values.harness ?? "copilot",
    acceptDegraded,
    scope,
    repo,
    github,
    ref
  };
  if (options.scope === "project" && !options.repo) {
    throw Error("--repo is required for project scope");
  }
  if (options.repo && !path13.isAbsolute(options.repo)) {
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
  if (options.github && !isGithubRepository(options.github))
    throw Error("--github must be OWNER/REPO");
  if (options.ref && (!/^[\w./-]+$/.test(options.ref) || options.ref.includes(".."))) {
    throw Error("Invalid Git ref");
  }
  return options;
}

// src/cli/report.ts
function sourceLine(source) {
  if (source.kind === "local")
    return `Source: local checkout, installer ${source.installer}`;
  return `Source: ${source.repository ?? "unknown"}@${source.ref ?? "unknown"} (commit ${source.commit ?? "unknown"}), installer ${source.installer}`;
}
function verifyReasons(target) {
  const reasons = [];
  const files = target.files ?? [];
  if (!files.length) reasons.push("no installation recorded");
  if (target.pending)
    reasons.push(`pending operation on ${target.pending.path}`);
  const missing = files.filter((file) => file.status === "MISSING").length;
  const modified = files.filter((file) => file.status === "MODIFIED").length;
  if (missing) reasons.push(`${missing} missing`);
  if (modified) reasons.push(`${modified} modified`);
  return reasons.join(", ");
}
function presentReport(options, report) {
  const out = [];
  const err = [];
  const multipleTargets = report.targets.length > 1;
  const inspecting = options.command === "status" || options.command === "verify";
  for (const target of report.targets) {
    const label = multipleTargets && target.id ? ` [${target.id}]` : "";
    out.push(`Target${label}: ${target.root}`);
    const files = target.files ?? [];
    if (inspecting && !files.length && !target.pending)
      out.push("No toolkit installation recorded");
    if (target.source) out.push(sourceLine(target.source));
    else if (inspecting && files.length)
      out.push(
        "Source: not recorded (installed by an earlier installer version)"
      );
    if (target.pending) out.push(`PENDING ${target.pending.path}`);
    for (const file of files) {
      out.push(`${file.status.padEnd(8)} ${file.path}`);
    }
    if (options.command === "verify" && !target.ok) {
      err.push(`Verify failed${label}: ${verifyReasons(target)}`);
    }
  }
  if (!inspecting) {
    for (const item of report.actions) {
      const verb = item.action === "delete" ? "REMOVE" : item.before ? "UPDATE" : "CREATE";
      out.push(
        `${verb} ${multipleTargets ? `[${item.target}] ` : ""}${item.path}`
      );
    }
    for (const conflict of report.conflicts) {
      err.push(
        `CONFLICT ${multipleTargets ? `[${conflict.target}] ` : ""}` + conflict.message
      );
    }
    out.push(
      `${report.actions.length} change(s), ${report.conflicts.length} conflict(s)`
    );
  }
  if (report.conflicts.length) return { out, err, exitCode: 1 };
  if (options.command === "verify" && !report.ok) {
    return { out, err, exitCode: 1 };
  }
  if (!options.dryRun && !inspecting) {
    out.push(
      `${options.command} complete (filesystem checks only; validate ${report.harness} discovery separately).`
    );
  }
  return { out, err, exitCode: 0 };
}

// src/cli/target-root.ts
async function resolveTargetRoots(adapter, options, environment) {
  const locations = adapter.locateTargets({
    scope: options.scope,
    repo: options.repo,
    ...environment
  });
  const resolved = [];
  const ids = /* @__PURE__ */ new Set();
  const roots = /* @__PURE__ */ new Map();
  for (const location2 of locations) {
    if (ids.has(location2.id)) {
      throw Error(`Adapter returned duplicate target ID: ${location2.id}`);
    }
    ids.add(location2.id);
    if (location2.requiredDirectory && !(await statOrNull(location2.requiredDirectory))?.isDirectory()) {
      throw Error(
        `Repository directory does not exist: ${location2.requiredDirectory}`
      );
    }
    const physicalRoot2 = await physicalDirectory(location2.root);
    const rootKey = physicalRoot2.toLowerCase();
    const existing = roots.get(rootKey);
    if (existing) {
      throw Error(
        `${adapter.id} target roots resolve to the same directory: ${existing} and ${physicalRoot2}`
      );
    }
    roots.set(rootKey, physicalRoot2);
    for (const conflictingRoot of location2.conflictingRoots ?? []) {
      const physicalConflict = await physicalDirectory(conflictingRoot);
      if (physicalConflict.toLowerCase() === rootKey) {
        throw Error(
          `Harness user roots resolve to the same directory: ${physicalRoot2}`
        );
      }
    }
    resolved.push({
      id: location2.id,
      root: physicalRoot2,
      allowedPaths: [...location2.allowedPaths],
      protectedPaths: [...location2.protectedPaths ?? []]
    });
  }
  if (!resolved.length) throw Error(`${adapter.id} returned no target roots`);
  return resolved;
}

// src/cli/main.ts
async function runCli(argv, environment) {
  const {
    sourceRoot,
    installerPath,
    env = process.env,
    homeDirectory = homedir(),
    fetchImpl,
    log = console.log,
    error = console.error
  } = environment;
  const options = parseArgs(argv);
  if (options.command === "help") {
    log(help);
    return 0;
  }
  if (options.command === "version") {
    log(INSTALLER_VERSION);
    return 0;
  }
  const adapter = resolveAdapter(options.harness);
  const targetLocations = await resolveTargetRoots(adapter, options, {
    env,
    homeDirectory
  });
  let rendered = emptyRenderResult(adapter.id, targetLocations);
  let provenance;
  if (options.command === "install") {
    const acquired = await acquireSource(options, {
      sourceRoot,
      installerPath,
      fetchImpl,
      log
    });
    rendered = renderSource(acquired.source, {
      harness: adapter.id,
      targetLocations
    });
    provenance = acquired.provenance;
    for (const diagnostic of rendered.diagnostics ?? []) {
      error(`DIAGNOSTIC ${diagnostic}`);
    }
    log(`Source: ${acquired.description}`);
  }
  const report = await executeLifecycle(options.command, rendered, {
    dryRun: options.dryRun,
    acceptDegraded: options.acceptDegraded,
    provenance
  });
  const { out, err, exitCode } = presentReport(options, report);
  for (const line of out) log(line);
  for (const line of err) error(line);
  return exitCode;
}

// src/main.ts
var SOURCE_ROOT = fileURLToPath(new URL("..", import.meta.url));
async function isInvokedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return await realpath3(process.argv[1]) === await realpath3(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}
if (await isInvokedDirectly()) {
  try {
    process.exitCode = await runCli(process.argv.slice(2), {
      sourceRoot: SOURCE_ROOT,
      installerPath: fileURLToPath(import.meta.url)
    });
  } catch (cause) {
    console.error(
      `ERROR: ${cause instanceof Error ? cause.message : String(cause)}`
    );
    process.exitCode = 1;
  }
}
export {
  assertCompatibilityPolicy,
  compileToolkit,
  compileToolkitDirectory,
  executeLifecycle,
  extractToolkitArchive,
  matchesToolkitGlob,
  render,
  renderCopilot,
  validateRenderResult
};
