import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
  symlink,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HARNESSES = ["copilot", "claude-code", "codex"];
const SCOPES = ["user", "project"];
const EXPECTED_FILES = { copilot: 24, "claude-code": 24, codex: 25 };

async function exists(file) {
  try {
    await lstat(file);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

function sha(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function fixture(action) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "agent-toolkit-stage06-"));
  try {
    const source = path.join(dir, "source");
    const home = path.join(dir, "home");
    const project = path.join(dir, "project");
    await Promise.all([
      mkdir(path.join(source, "scripts"), { recursive: true }),
      mkdir(home),
      mkdir(project),
    ]);
    await mkdir(path.join(source, "src"), { recursive: true });
    await writeFile(
      path.join(source, "package.json"),
      JSON.stringify({ name: "agent-toolkit" }),
    );
    await writeFile(path.join(source, "src/main.ts"), "export {};\n");
    for (const component of ["agents", "standards", "skills"]) {
      await cp(path.join(ROOT, component), path.join(source, component), {
        recursive: true,
      });
    }
    await cp(
      path.join(ROOT, "scripts/install.mjs"),
      path.join(source, "scripts/install.mjs"),
    );
    const env = {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      COPILOT_HOME: path.join(home, ".copilot"),
      CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
      CODEX_HOME: path.join(home, ".codex"),
    };
    const installer = path.join(source, "scripts/install.mjs");
    const run = (harness, scope, command, other = []) =>
      spawnSync(
        process.execPath,
        [
          installer,
          command,
          "--harness",
          harness,
          "--scope",
          scope,
          ...(scope === "project" ? ["--repo", project] : []),
          ...other,
        ],
        { cwd: source, env, encoding: "utf8", timeout: 15000 },
      );
    await action({ source, home, project, installer, env, run });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function locations({ home, project }, harness, scope) {
  const base = scope === "project" ? project : home;
  if (harness === "copilot") {
    return [path.join(base, scope === "project" ? ".github" : ".copilot")];
  }
  if (harness === "claude-code") return [path.join(base, ".claude")];
  return [path.join(base, ".agents"), path.join(base, ".codex")];
}

function policyFile(harness) {
  if (harness === "copilot") {
    return "instructions/core/test-design.instructions.md";
  }
  if (harness === "claude-code") return "rules/agent-toolkit/test-design.md";
  return "agent-toolkit/standards/test-design/REFERENCE.md";
}

function reviewFile(harness) {
  if (harness === "copilot") {
    return "instructions/core/review-verification.instructions.md";
  }
  if (harness === "claude-code")
    return "rules/agent-toolkit/review-verification.md";
  return "agent-toolkit/standards/review-verification/REFERENCE.md";
}

for (const harness of HARNESSES) {
  for (const scope of SCOPES) {
    test(`should preserve the ${harness} ${scope} lifecycle across every owned root`, async () => {
      await fixture(async (context) => {
        const roots = locations(context, harness, scope);
        const primary = roots.at(-1);
        const args = harness === "codex" ? ["--accept-degraded"] : [];
        const protectedRoot =
          scope === "project" ? context.project : context.home;
        const sentinel = path.join(protectedRoot, "AGENTS.md");
        const content = Buffer.from("user-owned instructions\n");
        await writeFile(sentinel, content);

        const emptyVerify = context.run(harness, scope, "verify");
        assert.equal(emptyVerify.status, 1);

        if (harness === "codex") {
          const refused = context.run(harness, scope, "install");
          assert.notEqual(
            refused.status,
            0,
            "required degraded semantics must be acknowledged",
          );
          for (const root of roots) assert.equal(await exists(root), false);
        }

        const preview = context.run(harness, scope, "install", [
          ...args,
          "--dry-run",
        ]);
        assert.equal(preview.status, 0, preview.stderr);
        assert.match(
          preview.stdout,
          new RegExp(
            `${EXPECTED_FILES[harness]} change\\(s\\), 0 conflict\\(s\\)`,
          ),
        );
        for (const root of roots) {
          assert.equal(
            await exists(root),
            false,
            "dry-run created a target root",
          );
        }

        const installed = context.run(harness, scope, "install", args);
        assert.equal(installed.status, 0, installed.stderr);
        assert.deepEqual(await readFile(sentinel), content);
        let count = 0;
        for (const root of roots) {
          const manifest = JSON.parse(
            await readFile(
              path.join(root, ".agent-toolkit/manifest.json"),
              "utf8",
            ),
          );
          assert.equal(manifest.version, 1);
          assert.equal(manifest.pending, null);
          for (const [relative, digest] of Object.entries(manifest.files)) {
            assert.equal(
              sha(await readFile(path.join(root, relative))),
              digest,
            );
            count++;
          }
        }
        assert.equal(count, EXPECTED_FILES[harness]);
        const testPolicy = await readFile(
          path.join(primary, policyFile(harness)),
          "utf8",
        );
        const reviewPolicy = await readFile(
          path.join(primary, reviewFile(harness)),
          "utf8",
        );
        assert.match(
          testPolicy,
          /Every new or modified test case description must begin with lowercase should /,
        );
        assert.match(
          reviewPolicy,
          /Completed code or test changes require independent review/,
        );

        const agentsRoot = harness === "codex" ? primary : roots[0];
        const agentExtension =
          harness === "codex"
            ? ".toml"
            : harness === "copilot"
              ? ".agent.md"
              : ".md";
        const coordinator = await readFile(
          path.join(agentsRoot, `agents/coordinator${agentExtension}`),
          "utf8",
        );
        const reviewer = await readFile(
          path.join(agentsRoot, `agents/independent-reviewer${agentExtension}`),
          "utf8",
        );
        assert.match(
          coordinator,
          /Request an `independent-reviewer` for every completed code or test change/,
        );
        assert.match(
          reviewer,
          /Inspect the candidate in a clean, isolated checkout/,
        );
        if (harness === "copilot") {
          assert.match(coordinator, /disable-model-invocation: false/);
          assert.match(coordinator, /include-custom-instructions: true/);
          assert.match(reviewer, /strict-tools-list: true/);
          assert.match(testPolicy, /applyTo: "\*\*"/);
        } else if (harness === "claude-code") {
          assert.match(testPolicy, /paths:\n {2}- "\*\*"/);
          assert.doesNotMatch(reviewer, /^tools:.*\b(?:Write|Edit)\b/m);
        } else {
          const index = await readFile(
            path.join(primary, "agent-toolkit/INDEX.md"),
            "utf8",
          );
          assert.match(
            index,
            /reference copies, not active Codex instructions/,
          );
          assert.match(reviewer, /developer_instructions =/);
        }
        const protectedFile = path.join(
          primary,
          harness === "copilot"
            ? "copilot-instructions.md"
            : harness === "claude-code"
              ? "CLAUDE.md"
              : "config.toml",
        );
        await writeFile(protectedFile, content);

        const repeat = context.run(harness, scope, "install", args);
        assert.equal(repeat.status, 0, repeat.stderr);
        assert.match(repeat.stdout, /0 change\(s\), 0 conflict\(s\)/);
        assert.equal(context.run(harness, scope, "status").status, 0);
        assert.equal(context.run(harness, scope, "verify").status, 0);

        const before = await readFile(path.join(primary, policyFile(harness)));
        await writeFile(
          path.join(primary, policyFile(harness)),
          Buffer.concat([before, Buffer.from("user edit\n")]),
        );
        assert.equal(context.run(harness, scope, "verify").status, 1);
        const conflict = context.run(harness, scope, "install", args);
        assert.equal(conflict.status, 1);
        assert.match(conflict.stderr, /modified since installation/);
        assert.deepEqual(await readFile(sentinel), content);
        await writeFile(path.join(primary, policyFile(harness)), before);

        // Upgrade the local source, not a managed destination. No network is involved.
        const canonical = path.join(
          context.source,
          "standards/test-design/STANDARD.md",
        );
        await writeFile(
          canonical,
          `${await readFile(canonical, "utf8")}\nStage 06 upgrade probe.\n`,
        );
        const upgrade = context.run(harness, scope, "install", args);
        assert.equal(upgrade.status, 0, upgrade.stderr);
        assert.match(upgrade.stdout, /UPDATE/);
        assert.match(
          await readFile(path.join(primary, policyFile(harness)), "utf8"),
          /Stage 06 upgrade probe/,
        );
        assert.equal(context.run(harness, scope, "verify").status, 0);

        const removalPreview = context.run(harness, scope, "uninstall", [
          "--dry-run",
        ]);
        assert.equal(removalPreview.status, 0, removalPreview.stderr);
        const uninstalled = context.run(harness, scope, "uninstall");
        assert.equal(uninstalled.status, 0, uninstalled.stderr);
        assert.equal(context.run(harness, scope, "uninstall").status, 0);
        assert.deepEqual(await readFile(sentinel), content);
        assert.deepEqual(await readFile(protectedFile), content);
        for (const root of roots) {
          assert.equal(
            await exists(path.join(root, policyFile(harness))),
            false,
          );
        }
      });
    });
  }
}

test("should stop a late Codex-root collision before writing the earlier skills root", async () => {
  await fixture(async (context) => {
    const lateFile = path.join(
      context.project,
      ".codex/agents/coordinator.toml",
    );
    await mkdir(path.dirname(lateFile), { recursive: true });
    await writeFile(lateFile, "unmanaged = true\n");
    const result = context.run("codex", "project", "install", [
      "--accept-degraded",
    ]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /CONFLICT|ERROR/);
    assert.equal(await exists(path.join(context.project, ".agents")), false);
    assert.equal(await readFile(lateFile, "utf8"), "unmanaged = true\n");
  });
});

test("should reject an unknown harness without creating any native targets", async () => {
  await fixture(async (context) => {
    const result = context.run("unknown", "project", "install");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unsupported harness/);
    for (const name of [".github", ".claude", ".agents", ".codex"]) {
      assert.equal(await exists(path.join(context.project, name)), false);
    }
  });
});

test("should run a copied standalone installer without dependencies or source files", async () => {
  await fixture(async ({ installer, project, env, run }) => {
    const installed = run("codex", "project", "install", ["--accept-degraded"]);
    assert.equal(installed.status, 0, installed.stderr);

    const isolated = path.join(project, "distribution");
    await mkdir(isolated);
    const copied = path.join(isolated, "install.mjs");
    await cp(installer, copied);
    const help = spawnSync(process.execPath, [copied, "--help"], {
      cwd: isolated,
      env,
      encoding: "utf8",
    });
    assert.equal(help.status, 0, help.stderr);
    assert.match(help.stdout, /copilot\|claude-code\|codex/);
    const status = spawnSync(
      process.execPath,
      [
        copied,
        "status",
        "--harness",
        "codex",
        "--scope",
        "project",
        "--repo",
        project,
      ],
      { cwd: isolated, env, encoding: "utf8" },
    );
    assert.equal(status.status, 0, status.stderr);
    assert.match(status.stdout, /codex-skills/);
    assert.match(status.stdout, /codex-home/);

    const verify = spawnSync(
      process.execPath,
      [
        copied,
        "verify",
        "--harness",
        "codex",
        "--scope",
        "project",
        "--repo",
        project,
      ],
      { cwd: isolated, env, encoding: "utf8" },
    );
    assert.equal(verify.status, 0, verify.stderr);
    assert.equal([...verify.stdout.matchAll(/^OK\s+/gm)].length, 25);
    assert.doesNotMatch(verify.stdout, /(?:MISSING|MODIFIED|ERROR)/);
    assert.equal(await exists(path.join(isolated, "node_modules")), false);
  });
});

test("should reject symlink traversal before any project install changes", async () => {
  await fixture(async (context) => {
    const external = path.join(context.home, "external");
    await mkdir(external);
    const target = path.join(context.project, ".github");
    await mkdir(target);
    await symlink(external, path.join(target, "agents"), "dir");
    const result = context.run("copilot", "project", "install");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /[Ss]ymlink|[Tt]raversal/);
    assert.equal(
      await exists(path.join(external, "coordinator.agent.md")),
      false,
    );
    assert.equal(await exists(path.join(target, "instructions")), false);
  });
});

test("should reject case-colliding names in a late Codex target", async () => {
  await fixture(async (context) => {
    const agents = path.join(context.project, ".codex/agents");
    await mkdir(agents, { recursive: true });
    const unmanaged = path.join(agents, "COORDINATOR.toml");
    await writeFile(unmanaged, "name = 'coordinator'\n");
    const result = context.run("codex", "project", "install", [
      "--accept-degraded",
    ]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /[Cc]ase|[Cc]ollision|[Ii]dentity/);
    assert.equal(await exists(path.join(context.project, ".agents")), false);
    assert.equal(await readFile(unmanaged, "utf8"), "name = 'coordinator'\n");
  });
});

test("should reject invalid canonical metadata without writing native targets", async () => {
  await fixture(async (context) => {
    const source = path.join(
      context.source,
      "standards/test-design/STANDARD.md",
    );
    const current = await readFile(source, "utf8");
    await writeFile(
      source,
      current.replace(
        "id: test-design",
        "id: test-design\ninvalid_property: true",
      ),
    );
    const result = context.run("claude-code", "project", "install");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /[Uu]nknown|[Uu]nexpected|[Ii]nvalid/);
    assert.equal(await exists(path.join(context.project, ".claude")), false);
  });
});

test("should refuse a corrupted ownership manifest without touching managed files", async () => {
  await fixture(async (context) => {
    const installed = context.run("copilot", "project", "install");
    assert.equal(installed.status, 0, installed.stderr);
    const root = path.join(context.project, ".github");
    const file = path.join(root, "agents/coordinator.agent.md");
    const original = await readFile(file);
    const manifest = path.join(root, ".agent-toolkit/manifest.json");
    const ownership = JSON.parse(await readFile(manifest, "utf8"));
    ownership.files["agents/coordinator.agent.md"] = "not-a-sha256";
    await writeFile(manifest, JSON.stringify(ownership));
    const verify = context.run("copilot", "project", "verify");
    assert.equal(verify.status, 1);
    const repairAttempt = context.run("copilot", "project", "install");
    assert.equal(repairAttempt.status, 1);
    assert.deepEqual(await readFile(file), original);
  });
});
