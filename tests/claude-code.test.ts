import assert from "node:assert/strict";
import { mkdir, realpath, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { renderClaudeCode } from "../src/adapters/claude-code/index";
import { locateClaudeCodeRoot } from "../src/adapters/claude-code/location";
import {
  claudePathPattern,
  isClaudePathListRepresentable,
} from "../src/adapters/claude-code/native";
import { compileToolkitDirectory } from "../src/app/prepare";
import { validateRenderResult } from "../src/contracts/render-result";
import type { ToolkitIR } from "../src/contracts/types";
import { executeLifecycle } from "../src/lifecycle/execute";
import { assertCompatibilityPolicy } from "../src/policy/compatibility";
import { resolveTargetRoot } from "../src/cli/target-root";
import { digest, exists, withTemporaryRoot } from "./helpers";
import { claudeCodeAdapter } from "../src/adapters/claude-code/index";

const ROOT = path.resolve(import.meta.dirname, "..");

async function liveIr() {
  return compileToolkitDirectory(ROOT, { revision: "claude-test" });
}

test("Claude Code rendering is deterministic and follows native paths", async () => {
  const ir = await liveIr();
  const first = renderClaudeCode(ir);
  const second = renderClaudeCode(structuredClone(ir));
  const target = first.targets[0];

  validateRenderResult(first);
  assert.equal(first.harness, "claude-code");
  assert.equal(target.files.size, 24);
  assert.equal(target.resources.size, 0);
  assert.deepEqual(
    [...target.files.keys()],
    [...second.targets[0].files.keys()],
  );
  assert.deepEqual(
    [...target.files].map(([name, bytes]) => [name, digest(bytes)]),
    [...second.targets[0].files].map(([name, bytes]) => [name, digest(bytes)]),
  );
  assert.deepEqual(target.allowedPaths, ["agents/", "rules/", "skills/"]);
  assert.ok(target.files.has("agents/coordinator.md"));
  assert.ok(target.files.has("rules/agent-toolkit/typescript.md"));
  assert.ok(target.files.has("skills/architecture-readiness/SKILL.md"));
  assert.equal(
    target.files.get("skills/architecture-readiness/SKILL.md")?.toString(),
    ir.skills
      .find((skill) => skill.name === "architecture-readiness")
      ?.principal.toString(),
  );
});

test("Claude Code agent metadata maps neutral capabilities and identity", async () => {
  const ir = await liveIr();
  const files = renderClaudeCode(ir).targets[0].files;
  const coordinator = files.get("agents/coordinator.md")?.toString();
  const reviewer = files.get("agents/independent-reviewer.md")?.toString();

  assert.match(coordinator ?? "", /^---\nname: "coordinator"/);
  assert.match(
    coordinator ?? "",
    /tools: Read, Grep, Glob, Edit, Write, Bash, Agent\n/,
  );
  assert.match(reviewer ?? "", /tools: Read, Grep, Glob, Bash\n/);
  assert.doesNotMatch(
    coordinator ?? "",
    /strict-tools-list|disable-model-invocation/,
  );
  assert.ok(
    coordinator?.endsWith(
      ir.agents.find((agent) => agent.id === "coordinator")?.body.toString() ??
        "never",
    ),
  );
});

test("Claude Code standards preserve global and path activation", async () => {
  const ir = await liveIr();
  const files = renderClaudeCode(ir).targets[0].files;
  const typescript = files.get("rules/agent-toolkit/typescript.md")?.toString();
  const broad = files
    .get("rules/agent-toolkit/agent-operations.md")
    ?.toString();

  assert.match(
    typescript ?? "",
    /^---\npaths:\n {2}- "\*\*\/\*\.{ts,tsx,mts,cts}"\n {2}- "\*\*\/tsconfig\*\.json"\n---\n/,
  );
  assert.match(broad ?? "", /^---\npaths:\n {2}- "\*\*"\n---\n/);

  const global = structuredClone(ir);
  global.standards[0].activation = { kind: "global" };
  assert.equal(
    renderClaudeCode(global)
      .targets[0].files.get(`rules/agent-toolkit/${global.standards[0].id}.md`)
      ?.toString(),
    Buffer.from(global.standards[0].body).toString(),
  );
});

test("Claude Code preserves root-only globs and rejects native negation semantics", () => {
  assert.equal(claudePathPattern("*.ts"), "/*.ts");
  assert.equal(claudePathPattern("src/*.ts"), "src/*.ts");
  assert.equal(isClaudePathListRepresentable(["**/*.{ts,tsx}"]), true);
  assert.equal(isClaudePathListRepresentable(["!src/generated/**"]), false);
});

test("Claude Code blocks required semantics it cannot represent", async () => {
  const ir = await liveIr();
  const automaticDisabled = structuredClone(ir);
  automaticDisabled.agents[0].invocation.automatic = false;
  assert.throws(
    () => assertCompatibilityPolicy(renderClaudeCode(automaticDisabled)),
    /Unsupported required semantic: agent .*invocation-policy/,
  );

  const explicitDisabled = structuredClone(ir);
  explicitDisabled.agents[0].invocation.explicit = false;
  assert.throws(
    () => assertCompatibilityPolicy(renderClaudeCode(explicitDisabled)),
    /Unsupported required semantic: agent .*invocation-policy/,
  );

  const noInheritance = structuredClone(ir);
  noInheritance.agents[0].instructions.inherit = false;
  assert.throws(
    () => assertCompatibilityPolicy(renderClaudeCode(noInheritance)),
    /Unsupported required semantic: agent .*instruction-inheritance/,
  );

  const nativeNegation = structuredClone(ir);
  nativeNegation.standards[0].activation = {
    kind: "paths",
    patterns: ["!src/generated/**"],
  };
  assert.throws(
    () => assertCompatibilityPolicy(renderClaudeCode(nativeNegation)),
    /Unsupported required semantic: standard .*path-activation/,
  );
});

test("Claude Code copies nested skill resources exactly and blocks ambiguous Markdown resources", async () => {
  const ir = await liveIr();
  const bytes = Buffer.from([0, 1, 2, 255]);
  const resourceIr = structuredClone(ir);
  resourceIr.skills[0].resources.push({
    path: "nested/data.bin",
    bytes,
    sha256: digest(bytes),
  });

  const result = renderClaudeCode(resourceIr);
  const name = `skills/${resourceIr.skills[0].name}/nested/data.bin`;
  assert.deepEqual(result.targets[0].files.get(name), bytes);
  assert.ok(result.targets[0].resources.has(name));
  validateRenderResult(result);

  const ambiguousRule = structuredClone(ir);
  ambiguousRule.standards[0].resources.push({
    path: "reference.md",
    bytes: Buffer.from("# Reference\n"),
    sha256: digest(Buffer.from("# Reference\n")),
  });
  assert.throws(
    () => assertCompatibilityPolicy(renderClaudeCode(ambiguousRule)),
    /supporting-resources/,
  );

  const textAgentResource = structuredClone(ir);
  textAgentResource.agents[0].resources.push({
    path: "reference.txt",
    bytes: Buffer.from("Reference\n"),
    sha256: digest(Buffer.from("Reference\n")),
  });
  assert.throws(
    () => assertCompatibilityPolicy(renderClaudeCode(textAgentResource)),
    /supporting-resources/,
  );
});

test("Claude Code rejects version drift and duplicate native destinations", async () => {
  assert.throws(
    () => renderClaudeCode({ version: 2 } as unknown as ToolkitIR),
    /ToolkitIR v1/,
  );

  const ir = await liveIr();
  ir.agents.push(structuredClone(ir.agents[0]));
  assert.throws(() => renderClaudeCode(ir), /Duplicate rendered target/);
});

test("Claude Code roots respect project and user configuration boundaries", async () => {
  const home = "/home/example";
  assert.deepEqual(
    locateClaudeCodeRoot({
      scope: "project",
      repo: "/repo",
      env: {},
      homeDirectory: home,
    }),
    {
      root: path.join("/repo", ".claude"),
      requiredDirectory: "/repo",
    },
  );
  assert.deepEqual(
    locateClaudeCodeRoot({
      scope: "user",
      env: { CLAUDE_CONFIG_DIR: "/config/claude" },
      homeDirectory: home,
    }),
    {
      root: "/config/claude",
      conflictingRoots: [
        path.join(home, ".copilot"),
        path.join(home, ".codex"),
        path.join(home, ".agents"),
      ],
    },
  );
  assert.deepEqual(
    locateClaudeCodeRoot({
      scope: "user",
      env: {
        CLAUDE_CONFIG_DIR: "/config/claude",
        COPILOT_HOME: "relative",
      },
      homeDirectory: home,
    }),
    {
      root: "/config/claude",
      conflictingRoots: [path.join(home, ".codex"), path.join(home, ".agents")],
    },
  );
  assert.throws(
    () =>
      locateClaudeCodeRoot({
        scope: "user",
        env: { CLAUDE_CONFIG_DIR: "relative" },
        homeDirectory: home,
      }),
    /must be an absolute path/,
  );

  await withTemporaryRoot("agent-toolkit-claude-root-", async (root) => {
    const shared = path.join(root, "shared");
    const configLink = path.join(root, "claude-link");
    const copilotLink = path.join(root, "copilot-link");
    await mkdir(shared);
    await symlink(shared, configLink);
    await symlink(shared, copilotLink);

    await assert.rejects(
      resolveTargetRoot(
        claudeCodeAdapter,
        { scope: "user" },
        {
          env: {
            CLAUDE_CONFIG_DIR: configLink,
            COPILOT_HOME: copilotLink,
          },
          homeDirectory: root,
        },
      ),
      /resolve to the same directory/,
    );
  });
});

test("Claude Code blocks collisions declared by quoted frontmatter keys", async () => {
  await withTemporaryRoot("agent-toolkit-claude-quoted-", async (root) => {
    await mkdir(path.join(root, "agents"), { recursive: true });
    await writeFile(
      path.join(root, "agents/mine.md"),
      '---\n"name": "coordinator"\n---\nforeign\n',
    );

    const rendered = renderClaudeCode(await liveIr(), { root });
    await assert.rejects(
      executeLifecycle("install", rendered),
      /Native name collision: agents\/mine\.md declares "coordinator"/,
    );
    assert.equal(await exists(path.join(root, ".agent-toolkit")), false);
  });
});

test("Claude Code identity errors identify the foreign file and target", async () => {
  await withTemporaryRoot("agent-toolkit-claude-malformed-", async (root) => {
    await mkdir(path.join(root, "agents"), { recursive: true });
    await writeFile(path.join(root, "agents/bad.md"), "---\nname: >\n---\n");

    const targetRoot = await realpath(root);
    const rendered = renderClaudeCode(await liveIr(), { root });
    await assert.rejects(
      executeLifecycle("install", rendered),
      (error: unknown) =>
        error instanceof Error &&
        error.message.includes("agents/bad.md") &&
        error.message.includes(targetRoot) &&
        error.message.includes("Fix the file's frontmatter/TOML") &&
        error.cause instanceof Error,
    );
  });
});

test("Claude Code escapes controls in native identity message paths", async () => {
  for (const content of [
    '---\n"name": "coordinator"\n---\nforeign\n',
    "---\nname: >\n---\n",
  ]) {
    await withTemporaryRoot("agent-toolkit-claude-control-", async (root) => {
      await mkdir(path.join(root, "agents"), { recursive: true });
      const filename = `evil\u001b[2J.md`;
      await writeFile(path.join(root, "agents", filename), content);

      const rendered = renderClaudeCode(await liveIr(), { root });
      const targetRoot = await realpath(root);
      await assert.rejects(
        executeLifecycle("install", rendered),
        (error: unknown) => {
          assert.ok(error instanceof Error);
          for (const character of error.message) {
            const code = character.codePointAt(0) ?? 0;
            assert.ok(code > 0x1f && (code < 0x7f || code > 0x9f));
          }
          assert.match(error.message, /agents\/evil\\u001b\[2J\.md/);
          if (content.includes('"name"')) {
            assert.match(
              error.message,
              /Native name collision: .* declares "coordinator"$/,
            );
          } else {
            assert.ok(
              error.message.startsWith("Cannot read native name from "),
            );
            assert.ok(
              error.message.includes(
                ` in ${targetRoot}: Cannot parse native name frontmatter scalar.`,
              ),
            );
            assert.ok(
              error.message.includes("Fix the file's frontmatter/TOML"),
            );
            assert.ok(error.cause instanceof Error);
          }
          return true;
        },
      );
      assert.equal(await exists(path.join(root, ".agent-toolkit")), false);
    });
  }
});
