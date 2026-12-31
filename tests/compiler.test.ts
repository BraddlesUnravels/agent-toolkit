import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { compileToolkitDirectory } from "../src/app/prepare";
import { render } from "../src/adapters/index";
import { renderCopilot } from "../src/adapters/copilot/index";
import { compileToolkit } from "../src/compiler/compile";
import { matchesToolkitGlob } from "../src/compiler/glob";
import { validateRenderResult } from "../src/contracts/render-result";
import { extractToolkitArchive } from "../src/source/archive";
import { at, digest, tarEntry } from "./helpers";

const BASELINE_HASHES = {
  "agents/appsec-engineer.agent.md":
    "2ca8078082322575aa92efd4f895466ad9c13269aaac85078f31ae87bf593499",
  "agents/coordinator.agent.md":
    "eb3a50650c8e91cb7629f5594d712efc613f62b67e7304a97bf6410d022c4278",
  "agents/independent-reviewer.agent.md":
    "c231506c440dbd4e6558de7f513caffa28ee3e3f93dc65b9daf856ef1b82d3ed",
  "instructions/core/agent-operations.instructions.md":
    "8c4805b4177d9ff91202db00f91b20c91b49783695efaed0e327914b7242c5bf",
  "instructions/core/implementation-readability.instructions.md":
    "a61643564b0db51ef3b514c7b06ce356f67dc12071b6457c8aa2b09b1b01f6d3",
  "instructions/core/review-verification.instructions.md":
    "45647a73cc43f1238f37c057f6283e8acc34642caeb3c708b18307f9ca9fdcae",
  "instructions/core/test-design.instructions.md":
    "692fd45bb567c783caa131d38fba8ea9de5fed98f52ae7635b4069a43d772afb",
  "instructions/engineering/api-contracts.instructions.md":
    "0879a1680b62c68705f52b11c312cd4c9121cc5799193ff18405b72bd03aabcc",
  "instructions/engineering/application-security.instructions.md":
    "9c803d10e4f59446678ab266968ac9d21a9d36caad01da09e1531ddd3105bb6b",
  "instructions/engineering/async-reliability.instructions.md":
    "e719fcde19e72258731451ec86acf197a6865cde47785f3d6321b67084cbe085",
  "instructions/engineering/database-persistence.instructions.md":
    "18a107c98322c8dbb97c835ae525f6da711603a09e56dd3729173a200ea199b2",
  "instructions/engineering/dependency-ci-security.instructions.md":
    "10f1b480a5517e88fe76bb3a46e1c2468eae07e152ac8e593f5354e8f16a7774",
  "instructions/engineering/deployment-runtime.instructions.md":
    "b26128c2b897abee4f57e3bc3b07bb92a3748f1dba3729f65233c31c63ca5e9c",
  "instructions/engineering/error-handling-logging.instructions.md":
    "57faf8fffca0bc2b3ae438ae4eb8651555f2870fa98422eaebbfcc9c5a31341c",
  "instructions/engineering/runtime-configuration.instructions.md":
    "e35d57d3fe98b9ea99dcb5c5bd0dcefefeb195c1b2217e3400c1159168df8fb2",
  "instructions/languages-and-frameworks/optional-values.instructions.md":
    "37818e7a3e2518be0d4d5e9710404b980aa2005282ef689bbdb88e2752e113da",
  "instructions/languages-and-frameworks/typescript.instructions.md":
    "fb7a5790dc05bd53537a6207e211795fc5c2b944f12ec4f0d70e07434e8ee41c",
  "instructions/languages-and-frameworks/ui-state-accessibility.instructions.md":
    "6489a70782eb5f507cb0c9af4c4c6936914858370f6a382710ef368e7f613d90",
  "skills/architecture-readiness/SKILL.md":
    "53b1fb4d80ef49ddfe0b604c4098f3ef1e7ef057022dfd978314b45d0e8a4afe",
  "skills/azure-infrastructure/SKILL.md":
    "0a7feb75856d60ca048b41f6d71510c9d33ce450e5954fa49d8bf4c87e92f957",
  "skills/database-change/SKILL.md":
    "0dc84d4740a7c6f6029bf4bf79469e1942c8aa746e43aaad3418a810fccef032",
  "skills/engineering-investigation/SKILL.md":
    "e2ef38c50565982ce70fd6dd2a6e6384cbfc6d4118d348c1345ddfdf508f0504",
  "skills/repository-scaffolding/SKILL.md":
    "136743bd2c1e34290db3a30736b5d33e637b4a2750a2b41bb508d302cd478336",
  "skills/ssr-response-verification/SKILL.md":
    "41c940962411328b0b54d82d6e5acb9d6512756b2b529bb892f3a50bb1452b41",
};

const ROOT = path.resolve(import.meta.dirname, "..");

function validFiles() {
  return new Map([
    [
      "agents/demo/AGENT.md",
      Buffer.from(
        `---
id: demo
name: Demo
description: A demonstration agent.
invocation:
  automatic: true
  explicit: true
tools:
  mode: allowlist
  capabilities:
    - read
instructions:
  inherit: true
---

# Demo
`,
      ),
    ],
    [
      "standards/demo/STANDARD.md",
      Buffer.from(
        `---
id: demo
category: test
activation:
  kind: paths
  patterns:
    - '**/*.{js,mjs}'
---

# Demo standard
`,
      ),
    ],
    [
      "skills/demo/SKILL.md",
      Buffer.from(`---
name: demo
description: Demonstrate a skill.
---

# Demo skill
`),
    ],
  ]);
}

test("the live canonical tree compiles and renders the 24 baseline Copilot outputs", async () => {
  const ir = await compileToolkitDirectory(ROOT, {
    revision: "candidate",
  });
  const rendered = renderCopilot(ir);

  assert.equal(ir.version, 1);
  assert.equal(ir.agents.length, 3);
  assert.equal(ir.standards.length, 15);
  assert.equal(ir.skills.length, 6);
  assert.deepEqual(rendered.diagnostics, []);
  assert.equal(rendered.files.size, 24);

  const hashes = Object.fromEntries(
    [...rendered.files].map(([name, bytes]) => [name, digest(bytes)]),
  );

  assert.deepEqual(hashes, BASELINE_HASHES);
});

test("compiler output and adapter output are deterministic", async () => {
  const first = await compileToolkitDirectory(ROOT, { revision: "fixed" });
  const second = await compileToolkitDirectory(ROOT, { revision: "fixed" });
  const firstOutput = renderCopilot(first).files;
  const secondOutput = renderCopilot(second).files;

  assert.deepEqual([...firstOutput.keys()], [...secondOutput.keys()]);

  for (const name of firstOutput.keys()) {
    assert.deepEqual(firstOutput.get(name), secondOutput.get(name));
  }
});

test("the pure adapter result separates targets, resources and compatibility phases", async () => {
  const ir = await compileToolkitDirectory(ROOT, { revision: "contract" });
  const output = render(ir, {
    harness: "copilot",
    root: "/tmp/agent-toolkit-contract",
    targetId: "primary",
  });

  validateRenderResult(output);
  assert.equal(output.harness, "copilot");
  assert.equal(output.targets.length, 1);
  assert.equal(output.targets[0].id, "primary");
  assert.equal(output.targets[0].root, "/tmp/agent-toolkit-contract");
  assert.equal(output.targets[0].files.size, 24);
  assert.equal(output.targets[0].resources.size, 0);
  assert.equal(output.coverage.length, 24);
  assert.equal(output.activationRequirements.length, 27);
  assert.deepEqual(
    [...new Set(output.compatibility.map((report) => report.phase))].sort(),
    ["activate", "discover", "enforce", "render"],
  );
  assert.ok(
    output.compatibility.some(
      (report) =>
        report.component.kind === "agent" &&
        report.feature === "tool-enforcement" &&
        report.phase === "enforce",
    ),
  );
  const claude = render(ir, { harness: "claude-code" });
  validateRenderResult(claude);
  assert.equal(claude.targets[0].files.size, 24);
});

test("the compatibility evidence map covers every component and semantic phase", async () => {
  const ir = await compileToolkitDirectory(ROOT, { revision: "evidence" });
  const output = renderCopilot(ir);
  validateRenderResult(output);

  const expectedComponents = [
    ...ir.agents.map((agent) => `agent:${agent.id}`),
    ...ir.standards.map((standard) => `standard:${standard.id}`),
    ...ir.skills.map((skill) => `skill:${skill.name}`),
  ].sort();
  const expectedFeatures = {
    agent: [
      "agent-definition@render",
      "tool-policy@render",
      "invocation-policy@render",
      "instruction-inheritance@render",
      "discovery@discover",
      "invocation@activate",
      "tool-enforcement@enforce",
    ],
    standard: [
      "standard-definition@render",
      "path-activation@render",
      "discovery@discover",
      "activation@activate",
    ],
    skill: [
      "skill-definition@render",
      "discovery@discover",
      "selection@activate",
    ],
  } as const;

  assert.deepEqual(
    output.coverage
      .map(({ component }) => `${component.kind}:${component.id}`)
      .sort(),
    expectedComponents,
  );

  for (const { component, features } of output.coverage) {
    assert.deepEqual(
      features.map(({ feature, phase }) => `${feature}@${phase}`),
      [...expectedFeatures[component.kind]],
    );
  }

  const requirementsByKind = {
    agent: 2,
    standard: 1,
    skill: 1,
  } as const;

  for (const component of output.coverage.map(({ component }) => component)) {
    assert.equal(
      output.activationRequirements.filter(
        ({ component: requirement }) =>
          requirement.kind === component.kind &&
          requirement.id === component.id,
      ).length,
      requirementsByKind[component.kind],
    );
  }
});

test("canonical globs use POSIX separators and brace alternatives", () => {
  assert.equal(matchesToolkitGlob("**", "README.md"), true);
  assert.equal(matchesToolkitGlob("**", "src/nested/file.ts"), true);
  assert.equal(matchesToolkitGlob("**/*.ts", "file.ts"), true);
  assert.equal(matchesToolkitGlob("**/*.ts", "src/file.ts"), true);
  assert.equal(matchesToolkitGlob("**/*.{ts,tsx}", "src/file.tsx"), true);
  assert.equal(matchesToolkitGlob("**/[!a].ts", "src/b.ts"), true);
  assert.equal(matchesToolkitGlob("**/[!a].ts", "src/a.ts"), false);
  assert.equal(
    matchesToolkitGlob(
      "**/{Dockerfile,compose}.{yaml,yml}",
      "deploy/compose.yaml",
    ),
    true,
  );
  assert.equal(matchesToolkitGlob("**/*.ts", "src/nested/file.ts"), true);
  assert.equal(matchesToolkitGlob("**/*.ts", "src/file.js"), false);
  assert.equal(matchesToolkitGlob("**/*.ts", "../src/file.ts"), false);
  assert.throws(() => matchesToolkitGlob("[!]", "b"), /Invalid glob pattern/);
});

test("compiler preserves skill resources and renders safe component resources", () => {
  const files = validFiles();
  files.set("agents/demo/support.txt", Buffer.from("agent resource\n"));
  files.set("standards/demo/support.txt", Buffer.from("standard resource\n"));
  files.set(
    "skills/demo/scripts/check.mjs",
    Buffer.from("export const ok = true;\n"),
  );

  const ir = compileToolkit(files, { revision: "fixture" });
  const rendered = renderCopilot(ir);
  const output = rendered.files;

  assert.equal(rendered.targets[0].resources.size, 3);
  assert.equal(
    at(output, "agents/demo/support.txt").toString(),
    "agent resource\n",
  );
  assert.equal(
    at(output, "instructions/test/demo/support.txt").toString(),
    "standard resource\n",
  );
  assert.equal(
    at(output, "skills/demo/scripts/check.mjs").toString(),
    "export const ok = true;\n",
  );
});

test("compiler preserves authored UTF-8 body bytes and rejects invalid bytes", () => {
  const files = validFiles();
  const agent = at(files, "agents/demo/AGENT.md");
  const delimiter = Buffer.from("\n---\n");
  const bodyOffset = agent.indexOf(delimiter) + delimiter.length;
  const ir = compileToolkit(files);

  assert.deepEqual(ir.agents[0].body, agent.subarray(bodyOffset));

  files.set(
    "standards/demo/STANDARD.md",
    Buffer.concat([
      at(files, "standards/demo/STANDARD.md"),
      Buffer.from([0xff]),
    ]),
  );
  assert.throws(() => compileToolkit(files), /Invalid UTF-8/);
});

test("compiler rejects invalid metadata and directory semantics", async (t) => {
  const cases = [
    {
      name: "unknown agent metadata",
      mutate(files: Map<string, Buffer>) {
        files.set(
          "agents/demo/AGENT.md",
          Buffer.from(
            at(files, "agents/demo/AGENT.md")
              .toString()
              .replace("id: demo\n", "id: demo\napplyTo: '**'\n"),
          ),
        );
      },
      error: /Unknown metadata field applyTo/,
    },
    {
      name: "duplicate metadata keys",
      mutate(files: Map<string, Buffer>) {
        files.set(
          "agents/demo/AGENT.md",
          Buffer.from(
            at(files, "agents/demo/AGENT.md")
              .toString()
              .replace("id: demo\n", "id: demo\nid: demo\n"),
          ),
        );
      },
      error: /Duplicate metadata field id/,
    },
    {
      name: "prototype metadata key",
      mutate(files: Map<string, Buffer>) {
        files.set(
          "agents/demo/AGENT.md",
          Buffer.from(
            at(files, "agents/demo/AGENT.md")
              .toString()
              .replace("id: demo\n", "id: demo\n__proto__: true\n"),
          ),
        );
      },
      error: /Unknown metadata field __proto__/,
    },
    {
      name: "numeric name",
      mutate(files: Map<string, Buffer>) {
        files.set(
          "agents/demo/AGENT.md",
          Buffer.from(
            at(files, "agents/demo/AGENT.md")
              .toString()
              .replace("name: Demo", "name: 123"),
          ),
        );
      },
      error: /Invalid string: .*\.name/,
    },
    {
      name: "null description",
      mutate(files: Map<string, Buffer>) {
        files.set(
          "agents/demo/AGENT.md",
          Buffer.from(
            at(files, "agents/demo/AGENT.md")
              .toString()
              .replace(
                "description: A demonstration agent.",
                "description: null",
              ),
          ),
        );
      },
      error: /Invalid string: .*\.description/,
    },
    {
      name: "unterminated quoted value",
      mutate(files: Map<string, Buffer>) {
        files.set(
          "agents/demo/AGENT.md",
          Buffer.from(
            at(files, "agents/demo/AGENT.md")
              .toString()
              .replace("name: Demo", 'name: "Demo'),
          ),
        );
      },
      error: /Invalid quoted YAML string/,
    },
    {
      name: "wrong directory identity",
      mutate(files: Map<string, Buffer>) {
        files.set(
          "agents/demo/AGENT.md",
          Buffer.from(
            at(files, "agents/demo/AGENT.md")
              .toString()
              .replace("id: demo", "id: other"),
          ),
        );
      },
      error: /does not match metadata ID/,
    },
    {
      name: "contradictory tool policy",
      mutate(files: Map<string, Buffer>) {
        files.set(
          "agents/demo/AGENT.md",
          Buffer.from(
            at(files, "agents/demo/AGENT.md")
              .toString()
              .replace(
                "mode: allowlist\n  capabilities:\n    - read",
                "mode: inherit\n  capabilities:\n    - read",
              ),
          ),
        );
      },
      error: /Unknown metadata field capabilities/,
    },
    {
      name: "invalid glob",
      mutate(files: Map<string, Buffer>) {
        files.set(
          "standards/demo/STANDARD.md",
          Buffer.from(
            at(files, "standards/demo/STANDARD.md")
              .toString()
              .replace("'**/*.{js,mjs}'", "'**/*.{js,mjs'"),
          ),
        );
      },
      error: /Invalid glob pattern/,
    },
    {
      name: "invalid bracket range",
      mutate(files: Map<string, Buffer>) {
        files.set(
          "standards/demo/STANDARD.md",
          Buffer.from(
            at(files, "standards/demo/STANDARD.md")
              .toString()
              .replace("'**/*.{js,mjs}'", "'**/[z-a].js'"),
          ),
        );
      },
      error: /Invalid glob pattern/,
    },
    {
      name: "dot path segment",
      mutate(files: Map<string, Buffer>) {
        files.set(
          "standards/demo/STANDARD.md",
          Buffer.from(
            at(files, "standards/demo/STANDARD.md")
              .toString()
              .replace("'**/*.{js,mjs}'", "'foo/./bar'"),
          ),
        );
      },
      error: /Invalid glob pattern/,
    },
    {
      name: "unsafe category",
      mutate(files: Map<string, Buffer>) {
        files.set(
          "standards/demo/STANDARD.md",
          Buffer.from(
            at(files, "standards/demo/STANDARD.md")
              .toString()
              .replace("category: test", "category: ../skills"),
          ),
        );
      },
      error: /Invalid component ID/,
    },
    {
      name: "unsafe resource",
      mutate(files: Map<string, Buffer>) {
        files.set("skills/demo/../outside.txt", Buffer.from("unsafe"));
      },
      error: /Unsafe component resource/,
    },
    {
      name: "nested principal",
      mutate(files: Map<string, Buffer>) {
        files.set("skills/demo/nested/SKILL.md", Buffer.from("nested"));
      },
      error: /Unexpected nested principal/,
    },
  ];

  for (const scenario of cases) {
    await t.test(scenario.name, () => {
      const files = validFiles();
      scenario.mutate(files);
      assert.throws(() => compileToolkit(files), scenario.error);
    });
  }
});

test("compiler validates optional Agent Skills metadata", async (t) => {
  const cases: Array<[string, RegExp]> = [
    ["license: []", /Invalid string: .*license/],
    ["license: 7", /Invalid string: .*license/],
    ["compatibility: false", /Invalid string: .*compatibility/],
    ["metadata: text", /Expected object: .*metadata/],
    ["metadata: { answer: 42 }", /Invalid string: .*metadata.answer/],
    ["allowed-tools: []", /Invalid string: .*allowed-tools/],
  ];

  for (const [field, error] of cases) {
    await t.test(field, () => {
      const files = validFiles();
      files.set(
        "skills/demo/SKILL.md",
        Buffer.from(
          at(files, "skills/demo/SKILL.md")
            .toString()
            .replace(
              "description: Demonstrate a skill.\n",
              `description: Demonstrate a skill.\n${field}\n`,
            ),
        ),
      );
      assert.throws(() => compileToolkit(files), error);
    });
  }
});

test("Copilot adapter distinguishes global from path activation", () => {
  const files = validFiles();
  files.set(
    "standards/demo/STANDARD.md",
    Buffer.from(
      at(files, "standards/demo/STANDARD.md")
        .toString()
        .replace(
          `kind: paths
  patterns:
    - '**/*.{js,mjs}'`,
          "kind: global",
        ),
    ),
  );

  const ir = compileToolkit(files);
  const output = at(
    renderCopilot(ir).files,
    "instructions/test/demo.instructions.md",
  );

  assert.equal(output.toString(), "\n# Demo standard\n");
});

test("Copilot adapter safely quotes rendered path activation YAML", () => {
  const files = validFiles();
  files.set(
    "standards/demo/STANDARD.md",
    Buffer.from(
      at(files, "standards/demo/STANDARD.md")
        .toString()
        .replace("'**/*.{js,mjs}'", "'foo\"bar'"),
    ),
  );

  const output = at(
    renderCopilot(compileToolkit(files)).files,
    "instructions/test/demo.instructions.md",
  );

  assert.match(output.toString(), /^applyTo: "foo\\"bar"$/m);
});

test("resource ordering is locale independent", () => {
  const files = validFiles();
  files.set("skills/demo/z.txt", Buffer.from("z"));
  files.set("skills/demo/ä.txt", Buffer.from("a-umlaut"));

  assert.deepEqual(
    compileToolkit(files).skills[0].resources.map((resource) => resource.path),
    ["z.txt", "ä.txt"],
  );

  files.set("skills/demo/\ue000.txt", Buffer.from("private-use"));
  files.set("skills/demo/\u{10000}.txt", Buffer.from("supplementary"));
  assert.deepEqual(
    compileToolkit(files).skills[0].resources.map((resource) => resource.path),
    ["z.txt", "ä.txt", "\ue000.txt", "\u{10000}.txt"],
  );
});

test("directory compiler rejects symlinked components", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "agent-toolkit-symlink-"));

  try {
    for (const [name, bytes] of validFiles()) {
      const target = path.join(root, name);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, bytes);
    }

    await symlink(
      path.join(root, "agents/demo"),
      path.join(root, "agents/alias"),
    );

    await assert.rejects(
      compileToolkitDirectory(root),
      /Unsupported source entry/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("archive extraction treats repository scripts as data and rejects canonical symlinks", () => {
  const regular = Buffer.concat([
    tarEntry("repo/scripts/install.mjs", Buffer.from("throw new Error('x')\n")),
    tarEntry(
      "repo/skills/demo/SKILL.md",
      at(validFiles(), "skills/demo/SKILL.md"),
    ),
    Buffer.alloc(1024),
  ]);

  assert.deepEqual(
    [...extractToolkitArchive(regular).keys()],
    ["skills/demo/SKILL.md"],
  );

  const linked = Buffer.concat([
    tarEntry("repo/agents/demo/link", Buffer.from(""), "2"),
    Buffer.alloc(1024),
  ]);

  assert.throws(
    () => extractToolkitArchive(linked),
    /Unsupported canonical archive entry/,
  );
});
