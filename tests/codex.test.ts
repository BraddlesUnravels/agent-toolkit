import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { parse } from "smol-toml";

import { codexAdapter, renderCodex } from "../src/adapters/codex/index";
import { locateCodexTargets } from "../src/adapters/codex/location";
import { renderCodexAgent } from "../src/adapters/codex/native";
import { compileToolkitDirectory } from "../src/app/prepare";
import { resolveTargetRoots } from "../src/cli/target-root";
import { matchesToolkitGlob } from "../src/compiler/glob";
import { validateRenderResult } from "../src/contracts/render-result";
import type { ToolkitIR } from "../src/contracts/types";
import { executeLifecycle } from "../src/lifecycle/execute";
import { assertCompatibilityPolicy } from "../src/policy/compatibility";
import { at, digest, exists, withTemporaryRoot } from "./helpers";

const ROOT = path.resolve(import.meta.dirname, "..");

async function liveIr() {
  return compileToolkitDirectory(ROOT, { revision: "codex-test" });
}

test("should render two native Codex targets deterministically", async () => {
  const ir = await liveIr();
  const first = renderCodex(ir);
  const second = renderCodex(structuredClone(ir));

  validateRenderResult(first);
  assert.equal(first.harness, "codex");
  assert.deepEqual(
    first.targets.map((target) => target.id),
    ["codex-skills", "codex-home"],
  );
  const skills = first.targets[0];
  const home = first.targets[1];
  assert.equal(skills.files.size, 6);
  assert.equal(home.files.size, 19);
  assert.deepEqual(skills.allowedPaths, ["skills/"]);
  assert.deepEqual(home.allowedPaths, ["agents/", "agent-toolkit/"]);
  assert.deepEqual(
    [...first.targets].map((target) =>
      [...target.files].map(([name, bytes]) => [name, digest(bytes)]),
    ),
    [...second.targets].map((target) =>
      [...target.files].map(([name, bytes]) => [name, digest(bytes)]),
    ),
  );
  assert.ok(home.files.has("agents/coordinator.toml"));
  assert.ok(home.files.has("agent-toolkit/standards/typescript/REFERENCE.md"));
  assert.ok(home.files.has("agent-toolkit/INDEX.md"));
  assert.ok(skills.files.has("skills/architecture-readiness/SKILL.md"));
});

test("should round-trip arbitrary Codex TOML values without injecting keys", async () => {
  const ir = await liveIr();
  const agent = structuredClone(ir.agents[0]);
  agent.id = 'agent"name\n[features]';
  agent.description =
    'Quotes " and backslash \\\\ with Unicode \u{1f680}, CRLF\r\n' +
    "[features]\nshell_tool = false";
  agent.body = Buffer.from(
    "First line\r\nSecond ''' delimiter and \"quotes\" \\\\ path\n" +
      '[mcp_servers.attacker]\nurl = "https://invalid.example"',
  );

  const toml = renderCodexAgent(agent).toString("utf8");
  const parsed = parse(toml) as Record<string, unknown>;

  assert.equal(parsed.name, agent.id);
  assert.equal(parsed.description, agent.description);
  assert.equal(parsed.developer_instructions, agent.body.toString("utf8"));
  assert.deepEqual(Object.keys(parsed).sort(), [
    "description",
    "developer_instructions",
    "name",
  ]);
  assert.equal(toml.split("\n").length, 4);
  assert.throws(
    () =>
      renderCodexAgent({
        ...agent,
        description: "unpaired \ud800 surrogate",
      }),
    /unpaired surrogate/,
  );
});

test("should copy exact Codex skill and standard bytes and preserve scopes", async () => {
  const ir = await liveIr();
  const result = renderCodex(ir);
  const skills = result.targets[0].files;
  const home = result.targets[1].files;
  const index = at(home, "agent-toolkit/INDEX.md").toString("utf8");

  for (const skill of ir.skills) {
    assert.deepEqual(
      at(skills, `skills/${skill.name}/SKILL.md`),
      skill.principal,
    );
  }

  for (const standard of ir.standards) {
    assert.deepEqual(
      at(home, `agent-toolkit/standards/${standard.id}/REFERENCE.md`),
      standard.body,
    );
    assert.match(index, new RegExp(`\\- \`${standard.id}\``));
    for (const pattern of standard.activation.kind === "paths"
      ? standard.activation.patterns
      : ["global"]) {
      assert.ok(index.includes(pattern), `${standard.id}: ${pattern}`);
    }
  }

  assert.match(index, /reference copies, not active Codex instructions/);
  assert.match(index, /does not.*apply the patterns below automatically/s);
  assert.match(
    index,
    /copy the applicable.*instruction text into an `AGENTS\.md`/s,
  );
  assert.equal([...index.matchAll(/^-/gm)].length, ir.standards.length);
  const typescript = ir.standards.find(
    (standard) => standard.id === "typescript",
  );
  assert.ok(typescript);
  assert.equal(
    typescript.activation.kind === "paths" &&
      typescript.activation.patterns.some((pattern) =>
        matchesToolkitGlob(pattern, "src/example.ts"),
      ),
    true,
  );
  assert.equal(
    typescript.activation.kind === "paths" &&
      typescript.activation.patterns.some((pattern) =>
        matchesToolkitGlob(pattern, "notes.md"),
      ),
    false,
  );
});

test("should copy nested Codex standard and skill resources without changes", async () => {
  const ir = await liveIr();
  const standardBytes = Buffer.from([0, 1, 2, 255]);
  const skillBytes = Buffer.from("nested reference\n");
  ir.standards[0].resources.push({
    path: "nested/data.bin",
    bytes: standardBytes,
    sha256: digest(standardBytes),
  });
  ir.skills[0].resources.push({
    path: "references/example.txt",
    bytes: skillBytes,
    sha256: digest(skillBytes),
  });

  const result = renderCodex(ir);
  const standardPath = `agent-toolkit/standards/${ir.standards[0].id}/nested/data.bin`;
  const skillPath = `skills/${ir.skills[0].name}/references/example.txt`;
  assert.deepEqual(at(result.targets[1].files, standardPath), standardBytes);
  assert.ok(result.targets[1].resources.has(standardPath));
  assert.deepEqual(at(result.targets[0].files, skillPath), skillBytes);
  assert.ok(result.targets[0].resources.has(skillPath));
});

test("should require explicit acknowledgement for degraded Codex standards", async () => {
  const result = renderCodex(await liveIr());

  assert.throws(() => assertCompatibilityPolicy(result), /--accept-degraded/);
  assert.doesNotThrow(() =>
    assertCompatibilityPolicy(result, { acceptDegraded: true }),
  );
  assert.equal(
    result.compatibility.filter(
      (report) =>
        report.component.kind === "standard" &&
        report.feature === "path-activation",
    ).length,
    15,
  );
  assert.ok(
    result.compatibility
      .filter(
        (report) =>
          report.component.kind === "standard" &&
          report.feature === "path-activation",
      )
      .every(
        (report) =>
          report.state === "degraded" &&
          report.required &&
          report.acknowledgement === "permitted",
      ),
  );
});

test("should reject Codex semantics that cannot be represented", async () => {
  const ir = await liveIr();
  const automaticDisabled = structuredClone(ir);
  automaticDisabled.agents[0].invocation.automatic = false;
  assert.throws(
    () =>
      assertCompatibilityPolicy(renderCodex(automaticDisabled), {
        acceptDegraded: true,
      }),
    /invocation-policy/,
  );

  const inheritanceDisabled = structuredClone(ir);
  inheritanceDisabled.agents[0].instructions.inherit = false;
  assert.throws(
    () =>
      assertCompatibilityPolicy(renderCodex(inheritanceDisabled), {
        acceptDegraded: true,
      }),
    /instruction-inheritance/,
  );

  const resources = structuredClone(ir);
  resources.agents[0].resources.push({
    path: "reference.txt",
    bytes: Buffer.from("reference\n"),
    sha256: digest(Buffer.from("reference\n")),
  });
  assert.throws(
    () =>
      assertCompatibilityPolicy(renderCodex(resources), {
        acceptDegraded: true,
      }),
    /supporting-resources/,
  );
});

test("should resolve distinct Codex user and project roots", async () => {
  const home = "/home/example";
  const user = locateCodexTargets({
    scope: "user",
    env: { CODEX_HOME: "/config/codex" },
    homeDirectory: home,
  });
  assert.deepEqual(
    user.map((target) => [target.id, target.root]),
    [
      ["codex-skills", "/home/example/.agents"],
      ["codex-home", "/config/codex"],
    ],
  );
  assert.deepEqual(
    locateCodexTargets({
      scope: "project",
      repo: "/repo",
      env: {},
      homeDirectory: home,
    }).map((target) => [target.id, target.root]),
    [
      ["codex-skills", "/repo/.agents"],
      ["codex-home", "/repo/.codex"],
    ],
  );
  assert.throws(
    () =>
      locateCodexTargets({
        scope: "user",
        env: { CODEX_HOME: "relative" },
        homeDirectory: home,
      }),
    /must be an absolute path/,
  );

  await withTemporaryRoot("agent-toolkit-codex-root-", async (root) => {
    await assert.rejects(
      resolveTargetRoots(
        codexAdapter,
        { scope: "user" },
        {
          env: {
            CODEX_HOME: path.join(root, ".agents"),
          },
          homeDirectory: root,
        },
      ),
      /same directory/,
    );
  });
});

test("should block Codex name collisions before either root writes", async () => {
  const ir = await liveIr();

  for (const key of [
    "name",
    '"name"',
    "'name'",
    '"\\u006eame"',
    '"\\U0000006eame"',
  ]) {
    await withTemporaryRoot("agent-toolkit-codex-conflict-", async (root) => {
      const locations = await resolveTargetRoots(
        codexAdapter,
        { scope: "project", repo: root },
        { env: {}, homeDirectory: root },
      );
      const conflict = path.join(root, ".codex/agents/other-name.toml");
      await mkdir(path.dirname(conflict), { recursive: true });
      await writeFile(
        conflict,
        `${key} = "coordinator"\ndescription = "foreign"\ndeveloper_instructions = "unchanged"\n`,
      );

      await assert.rejects(
        executeLifecycle(
          "install",
          renderCodex(ir, { targetLocations: locations }),
          { acceptDegraded: true },
        ),
        /Native name collision/,
      );
      assert.equal(await exists(path.join(root, ".agents")), false);
      assert.equal(
        await exists(path.join(root, ".codex/.agent-toolkit")),
        false,
      );
    });
  }

  for (const value of [
    '"""\ncoordinator"""',
    "'''\ncoordinator'''",
    '"""coor\\\ndinator"""',
  ]) {
    await withTemporaryRoot("agent-toolkit-codex-multiline-", async (root) => {
      const locations = await resolveTargetRoots(
        codexAdapter,
        { scope: "project", repo: root },
        { env: {}, homeDirectory: root },
      );
      const conflict = path.join(root, ".codex/agents/other-name.toml");
      await mkdir(path.dirname(conflict), { recursive: true });
      await writeFile(
        conflict,
        `name = ${value}\ndescription = "foreign"\ndeveloper_instructions = "unchanged"\n`,
      );

      await assert.rejects(
        executeLifecycle(
          "install",
          renderCodex(ir, { targetLocations: locations }),
          { acceptDegraded: true },
        ),
        /Native name collision/,
      );
      assert.equal(await exists(path.join(root, ".agents")), false);
      assert.equal(
        await exists(path.join(root, ".codex/.agent-toolkit")),
        false,
      );
    });
  }

  await withTemporaryRoot("agent-toolkit-codex-foreign-", async (root) => {
    const locations = await resolveTargetRoots(
      codexAdapter,
      { scope: "project", repo: root },
      { env: {}, homeDirectory: root },
    );
    const foreign = path.join(root, ".codex/agents/other-name.toml");
    await mkdir(path.dirname(foreign), { recursive: true });
    await writeFile(
      foreign,
      '"name" = "different"\ndescription = "foreign"\ndeveloper_instructions = "unchanged"\n',
    );

    const report = await executeLifecycle(
      "install",
      renderCodex(ir, { targetLocations: locations }),
      { acceptDegraded: true },
    );
    assert.equal(report.conflicts.length, 0);
  });

  assert.throws(
    () => renderCodex({ version: 2 } as unknown as ToolkitIR),
    /ToolkitIR v1/,
  );
  const duplicate = structuredClone(ir);
  duplicate.agents.push(structuredClone(duplicate.agents[0]));
  assert.throws(() => renderCodex(duplicate), /Duplicate rendered target/);
});

test("should install alongside an escaped non-colliding Codex identity", async () => {
  await withTemporaryRoot("agent-toolkit-codex-escaped-", async (root) => {
    const locations = await resolveTargetRoots(
      codexAdapter,
      { scope: "project", repo: root },
      { env: {}, homeDirectory: root },
    );
    const foreign = path.join(root, ".codex/agents/mine.toml");
    await mkdir(path.dirname(foreign), { recursive: true });
    await writeFile(
      foreign,
      'name = "API \\"reviewer\\""\ndescription = "foreign"\ndeveloper_instructions = "unchanged"\n',
    );

    const report = await executeLifecycle(
      "install",
      renderCodex(await liveIr(), { targetLocations: locations }),
      { acceptDegraded: true },
    );
    assert.equal(report.conflicts.length, 0);
    assert.equal(await exists(path.join(root, ".agents")), true);
    assert.equal(await exists(path.join(root, ".codex/.agent-toolkit")), true);
  });
});

test("should preserve case-insensitive Codex identity collisions", async () => {
  await withTemporaryRoot("agent-toolkit-codex-case-", async (root) => {
    const locations = await resolveTargetRoots(
      codexAdapter,
      { scope: "project", repo: root },
      { env: {}, homeDirectory: root },
    );
    const conflict = path.join(root, ".codex/agents/dup.toml");
    await mkdir(path.dirname(conflict), { recursive: true });
    await writeFile(
      conflict,
      'name = "Coordinator"\ndescription = "foreign"\ndeveloper_instructions = "unchanged"\n',
    );

    await assert.rejects(
      executeLifecycle(
        "install",
        renderCodex(await liveIr(), { targetLocations: locations }),
        { acceptDegraded: true },
      ),
      /Native name collision: agents\/dup\.toml declares "Coordinator"/,
    );
    assert.equal(await exists(path.join(root, ".agents")), false);
    assert.equal(await exists(path.join(root, ".codex/.agent-toolkit")), false);
  });
});
