import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cp,
  mkdir,
  readFile,
  readdir,
  realpath,
  symlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { exists, readManifest, tarEntry, withTemporaryRoot } from "./helpers";

const ROOT = path.resolve(import.meta.dirname, "..");
const INSTALLER = path.join(ROOT, "scripts/install.mjs");

function run(
  args: string[],
  {
    env = {},
    preload,
  }: { env?: Record<string, string>; preload?: string } = {},
) {
  const command: string[] = preload
    ? [process.execPath, "--import", preload, INSTALLER, ...args]
    : [process.execPath, INSTALLER, ...args];

  return spawnSync(process.execPath, command.slice(1), {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

test("project lifecycle preserves managed paths, idempotence and recovery", async () => {
  await withTemporaryRoot("agent-toolkit-test-", async (root) => {
    const repo = path.join(root, "project");
    await mkdir(repo);

    const emptyStatus = run(["status", "--scope", "project", "--repo", repo]);
    assert.equal(emptyStatus.status, 0);
    assert.match(emptyStatus.stdout, /Target:/);
    assert.match(emptyStatus.stdout, /No toolkit installation recorded/);

    const emptyVerify = run(["verify", "--scope", "project", "--repo", repo]);
    assert.equal(emptyVerify.status, 1);
    assert.match(emptyVerify.stderr, /Verify failed: no installation recorded/);

    const preview = run([
      "install",
      "--scope",
      "project",
      "--repo",
      repo,
      "--dry-run",
    ]);
    assert.equal(preview.status, 0, preview.stderr);
    assert.match(preview.stdout, /24 change\(s\), 0 conflict\(s\)/);
    const outputLines = preview.stdout.trimEnd().split("\n");
    assert.equal(outputLines.length, 27);
    assert.equal(outputLines[0], `Source: ${ROOT}${path.sep}`);
    assert.equal(
      outputLines[1],
      `Target: ${path.join(await realpath(repo), ".github")}`,
    );
    assert.deepEqual(
      outputLines.slice(2, -1).map((line) => line.split(" ")[0]),
      Array(24).fill("CREATE"),
    );
    assert.equal(outputLines.at(-1), "24 change(s), 0 conflict(s)");
    assert.equal(preview.stderr, "");
    assert.equal(await exists(path.join(repo, ".github")), false);

    const installed = run(["install", "--scope", "project", "--repo", repo]);
    assert.equal(installed.status, 0, installed.stderr);
    assert.match(installed.stdout, /install complete/);

    const target = path.join(repo, ".github");
    const manifest = await readManifest(target);
    assert.equal(Object.keys(manifest.files).length, 24);

    const repeat = run(["install", "--scope", "project", "--repo", repo]);
    assert.equal(repeat.status, 0, repeat.stderr);
    assert.match(repeat.stdout, /0 change\(s\), 0 conflict\(s\)/);

    const status = run(["status", "--scope", "project", "--repo", repo]);
    assert.equal(status.status, 0, status.stderr);
    assert.equal((status.stdout.match(/^OK\s+/gm) ?? []).length, 24);

    const verify = run(["verify", "--scope", "project", "--repo", repo]);
    assert.equal(verify.status, 0, verify.stderr);

    const selectedPath = Object.keys(manifest.files)[0];
    const selectedHash = manifest.files[selectedPath];
    manifest.pending = {
      action: "write",
      path: selectedPath,
      before: selectedHash,
      after: selectedHash,
    };
    await writeFile(
      path.join(target, ".agent-toolkit/manifest.json"),
      JSON.stringify(manifest, null, 2) + "\n",
    );

    const pendingPreview = run([
      "install",
      "--scope",
      "project",
      "--repo",
      repo,
      "--dry-run",
    ]);
    assert.equal(pendingPreview.status, 1);
    assert.match(pendingPreview.stderr, /Pending operation/);

    const recovered = run(["install", "--scope", "project", "--repo", repo]);
    assert.equal(recovered.status, 0, recovered.stderr);
    assert.match(recovered.stdout, /0 change\(s\), 0 conflict\(s\)/);
    assert.equal((await readManifest(target)).pending, null);

    await mkdir(path.join(target, "logs"));
    const removePreview = run([
      "uninstall",
      "--scope",
      "project",
      "--repo",
      repo,
      "--dry-run",
    ]);
    assert.equal(removePreview.status, 0, removePreview.stderr);
    assert.match(removePreview.stdout, /24 change\(s\), 0 conflict\(s\)/);

    const removed = run(["uninstall", "--scope", "project", "--repo", repo]);
    assert.equal(removed.status, 0, removed.stderr);
    assert.equal(await exists(path.join(target, ".agent-toolkit")), false);
    assert.equal(await exists(path.join(target, "logs")), true);

    const uninstallAgain = run([
      "uninstall",
      "--scope",
      "project",
      "--repo",
      repo,
    ]);
    assert.equal(uninstallAgain.status, 0, uninstallAgain.stderr);
  });
});

test("should select every supported harness without changing the default", async () => {
  await withTemporaryRoot("agent-toolkit-test-", async (root) => {
    const repo = path.join(root, "project");
    await mkdir(repo);

    for (const harness of ["copilot", "claude-code"]) {
      const explicit = run([
        "install",
        "--scope",
        "project",
        "--repo",
        repo,
        "--harness",
        harness,
        "--dry-run",
      ]);
      assert.equal(explicit.status, 0, explicit.stderr);
      assert.match(explicit.stdout, /24 change\(s\), 0 conflict\(s\)/);
    }

    const degraded = run([
      "install",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "codex",
      "--dry-run",
    ]);
    assert.equal(degraded.status, 1);
    assert.match(degraded.stderr, /--accept-degraded/);
    assert.equal(await exists(path.join(repo, ".codex")), false);
    assert.equal(await exists(path.join(repo, ".agents")), false);

    const acknowledged = run([
      "install",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "codex",
      "--accept-degraded",
      "--dry-run",
    ]);
    assert.equal(acknowledged.status, 0, acknowledged.stderr);
    assert.match(acknowledged.stdout, /25 change\(s\), 0 conflict\(s\)/);
  });
});

test("Claude Code project lifecycle uses native paths and preserves unrelated files", async () => {
  await withTemporaryRoot("agent-toolkit-claude-project-", async (root) => {
    const repo = path.join(root, "project");
    const target = path.join(repo, ".claude");
    const unrelated = path.join(target, "custom-rule.md");
    await mkdir(path.join(target, "rules"), { recursive: true });
    await writeFile(unrelated, "unrelated\n");

    const preview = run([
      "install",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "claude-code",
      "--dry-run",
    ]);
    assert.equal(preview.status, 0, preview.stderr);
    assert.match(preview.stdout, /24 change\(s\), 0 conflict\(s\)/);
    assert.equal(await exists(path.join(target, "agents")), false);

    const installed = run([
      "install",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "claude-code",
    ]);
    assert.equal(installed.status, 0, installed.stderr);
    assert.match(installed.stdout, /claude-code discovery separately/);
    assert.equal(
      await exists(path.join(target, "agents/coordinator.md")),
      true,
    );
    assert.equal(
      await exists(path.join(target, "rules/agent-toolkit/typescript.md")),
      true,
    );
    assert.equal(
      await exists(path.join(target, "skills/architecture-readiness/SKILL.md")),
      true,
    );
    assert.equal(await exists(path.join(repo, "CLAUDE.md")), false);
    assert.equal(await exists(path.join(repo, "AGENTS.md")), false);
    assert.equal(await exists(path.join(target, "settings.json")), false);

    const repeat = run([
      "install",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "claude-code",
    ]);
    assert.equal(repeat.status, 0, repeat.stderr);
    assert.match(repeat.stdout, /0 change\(s\), 0 conflict\(s\)/);

    const verify = run([
      "verify",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "claude-code",
    ]);
    assert.equal(verify.status, 0, verify.stderr);

    const removed = run([
      "uninstall",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "claude-code",
    ]);
    assert.equal(removed.status, 0, removed.stderr);
    assert.equal(await readFile(unrelated, "utf8"), "unrelated\n");
    assert.equal(
      await exists(path.join(target, "agents/coordinator.md")),
      false,
    );
  });
});

test("Claude Code user lifecycle respects CLAUDE_CONFIG_DIR", async () => {
  await withTemporaryRoot("agent-toolkit-claude-user-", async (root) => {
    const config = path.join(root, "config");
    const copilot = path.join(root, "copilot");
    const unrelated = path.join(config, "agents/custom.md");
    const env = {
      CLAUDE_CONFIG_DIR: config,
      COPILOT_HOME: copilot,
    };
    await mkdir(path.dirname(unrelated), { recursive: true });
    await writeFile(unrelated, "user owned\n");

    const installed = run(
      ["install", "--scope", "user", "--harness", "claude-code"],
      { env },
    );
    assert.equal(installed.status, 0, installed.stderr);
    assert.match(installed.stdout, new RegExp(config));
    assert.equal(Object.keys((await readManifest(config)).files).length, 24);
    assert.equal(
      run(["verify", "--scope", "user", "--harness", "claude-code"], {
        env,
      }).status,
      0,
    );

    const removed = run(
      ["uninstall", "--scope", "user", "--harness", "claude-code"],
      { env },
    );
    assert.equal(removed.status, 0, removed.stderr);
    assert.equal(await readFile(unrelated, "utf8"), "user owned\n");
  });
});

test("should keep the Codex project lifecycle symmetric across both roots", async () => {
  await withTemporaryRoot("agent-toolkit-codex-project-", async (root) => {
    const repo = path.join(root, "project");
    const codexRoot = path.join(repo, ".codex");
    const skillsRoot = path.join(repo, ".agents");
    const agentsFile = path.join(codexRoot, "AGENTS.md");
    const config = path.join(codexRoot, "config.toml");
    await mkdir(codexRoot, { recursive: true });
    await writeFile(agentsFile, "user owned project guidance\n");
    await writeFile(config, "[features]\nomit_skill_descriptions = true\n");

    const blocked = run([
      "install",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "codex",
      "--dry-run",
    ]);
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /--accept-degraded/);
    assert.equal(await exists(skillsRoot), false);
    assert.equal(await exists(path.join(codexRoot, "agent-toolkit")), false);

    const preview = run([
      "install",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "codex",
      "--accept-degraded",
      "--dry-run",
    ]);
    assert.equal(preview.status, 0, preview.stderr);
    assert.match(preview.stdout, /Target \[codex-skills\]:/);
    assert.match(preview.stdout, /Target \[codex-home\]:/);
    assert.match(preview.stdout, /25 change\(s\), 0 conflict\(s\)/);
    assert.equal(await exists(skillsRoot), false);

    const installed = run([
      "install",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "codex",
      "--accept-degraded",
    ]);
    assert.equal(installed.status, 0, installed.stderr);
    assert.match(installed.stderr, /Codex standard files are references only/);
    assert.equal(Object.keys((await readManifest(skillsRoot)).files).length, 6);
    assert.equal(Object.keys((await readManifest(codexRoot)).files).length, 19);
    assert.equal(
      await readFile(agentsFile, "utf8"),
      "user owned project guidance\n",
    );
    assert.equal(
      await readFile(config, "utf8"),
      "[features]\nomit_skill_descriptions = true\n",
    );
    assert.equal(
      await exists(
        path.join(codexRoot, "agent-toolkit/standards/typescript/REFERENCE.md"),
      ),
      true,
    );
    assert.equal(
      await exists(path.join(skillsRoot, "skills/database-change/SKILL.md")),
      true,
    );

    for (const command of ["status", "verify"]) {
      const result = run([
        command,
        "--scope",
        "project",
        "--repo",
        repo,
        "--harness",
        "codex",
      ]);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Target \[codex-skills\]:/);
      assert.match(result.stdout, /Target \[codex-home\]:/);
    }

    const repeated = run([
      "install",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "codex",
      "--accept-degraded",
    ]);
    assert.equal(repeated.status, 0, repeated.stderr);
    assert.match(repeated.stdout, /0 change\(s\), 0 conflict\(s\)/);

    const removed = run([
      "uninstall",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "codex",
    ]);
    assert.equal(removed.status, 0, removed.stderr);
    assert.equal(await exists(skillsRoot), true);
    assert.equal(await exists(path.join(skillsRoot, ".agent-toolkit")), false);
    assert.equal(await exists(path.join(codexRoot, ".agent-toolkit")), false);
    assert.equal(
      await readFile(agentsFile, "utf8"),
      "user owned project guidance\n",
    );
    assert.equal(
      await readFile(config, "utf8"),
      "[features]\nomit_skill_descriptions = true\n",
    );

    const repeatedRemoval = run([
      "uninstall",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "codex",
    ]);
    assert.equal(repeatedRemoval.status, 0, repeatedRemoval.stderr);
  });
});

test("should keep Codex user agents and skills in distinct configured roots", async () => {
  await withTemporaryRoot("agent-toolkit-codex-user-", async (root) => {
    const home = path.join(root, "home");
    const codexHome = path.join(root, "codex");
    const copilotHome = path.join(root, "copilot");
    const agentsFile = path.join(codexHome, "AGENTS.md");
    await mkdir(codexHome, { recursive: true });
    await mkdir(home, { recursive: true });
    await writeFile(agentsFile, "personal guidance\n");
    const env = {
      HOME: home,
      CODEX_HOME: codexHome,
      COPILOT_HOME: copilotHome,
    };

    const installed = run(
      ["install", "--scope", "user", "--harness", "codex", "--accept-degraded"],
      { env },
    );
    assert.equal(installed.status, 0, installed.stderr);
    assert.equal(await readFile(agentsFile, "utf8"), "personal guidance\n");
    assert.equal(
      Object.keys((await readManifest(path.join(home, ".agents"))).files)
        .length,
      6,
    );
    assert.equal(Object.keys((await readManifest(codexHome)).files).length, 19);
    assert.equal(
      run(["verify", "--scope", "user", "--harness", "codex"], { env }).status,
      0,
    );

    const removed = run(
      ["uninstall", "--scope", "user", "--harness", "codex"],
      { env },
    );
    assert.equal(removed.status, 0, removed.stderr);
    assert.equal(await readFile(agentsFile, "utf8"), "personal guidance\n");
  });
});

test("Claude Code refuses unmanaged native agent name collisions", async () => {
  await withTemporaryRoot("agent-toolkit-claude-collision-", async (root) => {
    const repo = path.join(root, "project");
    const collision = path.join(repo, ".claude/agents/custom-reviewer.md");
    await mkdir(path.dirname(collision), { recursive: true });
    await writeFile(
      collision,
      '---\r\nname: "Independent-Reviewer" # existing agent\r\ndescription: User-owned reviewer\r\n---\r\n\r\n# Custom\r\n',
    );

    const result = run([
      "install",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "claude-code",
    ]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Native name collision/);
    assert.equal(
      await exists(path.join(repo, ".claude/agents/independent-reviewer.md")),
      false,
    );

    await writeFile(
      collision,
      `---
name:
  independent-reviewer
description: User-owned reviewer
---

# Custom
`,
    );
    const continued = run([
      "install",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "claude-code",
    ]);
    assert.equal(continued.status, 1);
    assert.match(continued.stderr, /Native name collision/);

    for (const scalar of [
      '  "independent-reviewer"',
      "  >-\n    independent-reviewer",
      "  *agent",
    ]) {
      await writeFile(
        collision,
        `---
name:
${scalar}
description: User-owned reviewer
---
`,
      );
      const unsupported = run([
        "install",
        "--scope",
        "project",
        "--repo",
        repo,
        "--harness",
        "claude-code",
      ]);
      assert.equal(unsupported.status, 1);
      assert.match(
        unsupported.stderr,
        /Cannot parse native name frontmatter scalar/,
      );
    }

    for (const scalar of ["*agent", "!!str independent-reviewer"]) {
      await writeFile(
        collision,
        `---
base: &agent independent-reviewer
name: ${scalar}
description: User-owned reviewer
---
`,
      );
      const unsupported = run([
        "install",
        "--scope",
        "project",
        "--repo",
        repo,
        "--harness",
        "claude-code",
      ]);
      assert.equal(unsupported.status, 1);
      assert.match(
        unsupported.stderr,
        /Cannot parse native name frontmatter scalar/,
      );
    }

    for (const frontmatter of [
      "base: &agent { name: independent-reviewer }\n<<: *agent",
      '{ "name": "independent-reviewer" }',
    ]) {
      await writeFile(
        collision,
        `---
${frontmatter}
description: User-owned reviewer
---
`,
      );
      const unsupported = run([
        "install",
        "--scope",
        "project",
        "--repo",
        repo,
        "--harness",
        "claude-code",
      ]);
      assert.equal(unsupported.status, 1);
      assert.match(
        unsupported.stderr,
        /Cannot parse native name frontmatter structure/,
      );
    }

    await writeFile(
      collision,
      `---
  name: independent-reviewer
  description: User-owned reviewer
---
`,
    );
    const indentedKey = run([
      "install",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "claude-code",
    ]);
    assert.equal(indentedKey.status, 1);
    assert.match(indentedKey.stderr, /Native name collision/);
  });
});

test("Claude Code project lifecycle refuses managed-path and symlink tampering and recovers journals", async () => {
  await withTemporaryRoot("agent-toolkit-claude-safety-", async (root) => {
    const repo = path.join(root, "project");
    await mkdir(repo);
    const args = [
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "claude-code",
    ];

    assert.equal(run(["install", ...args]).status, 0);
    assert.match(run(["status", ...args]).stdout, /^OK\s+/m);

    const target = path.join(repo, ".claude");
    const managed = path.join(target, "agents/coordinator.md");
    const original = await readFile(managed);
    await writeFile(managed, "local modification\n");
    const modified = run(["install", ...args]);
    assert.equal(modified.status, 1);
    assert.match(modified.stderr, /modified since installation/);
    assert.equal(await readFile(managed, "utf8"), "local modification\n");
    await writeFile(managed, original);

    const manifest = await readManifest(target);
    const selectedPath = Object.keys(manifest.files)[0];
    const selectedHash = manifest.files[selectedPath];
    manifest.pending = {
      action: "write",
      path: selectedPath,
      before: selectedHash,
      after: selectedHash,
    };
    await writeFile(
      path.join(target, ".agent-toolkit/manifest.json"),
      JSON.stringify(manifest, null, 2) + "\n",
    );
    assert.equal(run(["install", ...args, "--dry-run"]).status, 1);
    assert.equal(run(["install", ...args]).status, 0);
    assert.equal((await readManifest(target)).pending, null);

    const unmanagedRepo = path.join(root, "unmanaged");
    const unmanaged = path.join(unmanagedRepo, ".claude/agents/coordinator.md");
    await mkdir(path.dirname(unmanaged), { recursive: true });
    await writeFile(unmanaged, "unmanaged\n");
    const unmanagedResult = run([
      "install",
      "--scope",
      "project",
      "--repo",
      unmanagedRepo,
      "--harness",
      "claude-code",
    ]);
    assert.equal(unmanagedResult.status, 1);
    assert.match(unmanagedResult.stderr, /existing unmanaged file/);

    const blockedRepo = path.join(root, "blocked");
    const external = path.join(root, "external");
    await mkdir(path.join(blockedRepo, ".claude"), { recursive: true });
    await mkdir(external);
    await symlink(external, path.join(blockedRepo, ".claude/skills"));
    const blocked = run([
      "install",
      "--scope",
      "project",
      "--repo",
      blockedRepo,
      "--harness",
      "claude-code",
    ]);
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /Symlink inside destination/);
  });
});

test("user scope follows a symlinked root but rejects nested symlinks", async () => {
  await withTemporaryRoot("agent-toolkit-test-", async (root) => {
    const physical = path.join(root, "physical");
    const link = path.join(root, "copilot-home");
    await mkdir(physical);
    await symlink(physical, link);

    const installed = run(["install", "--scope", "user"], {
      env: { COPILOT_HOME: link },
    });
    assert.equal(installed.status, 0, installed.stderr);
    assert.match(installed.stdout, /Target: .*\/physical/);
    assert.equal(Object.keys((await readManifest(physical)).files).length, 24);
    assert.equal(
      run(["status", "--scope", "user"], { env: { COPILOT_HOME: link } })
        .status,
      0,
    );
    assert.equal(
      run(["verify", "--scope", "user"], { env: { COPILOT_HOME: link } })
        .status,
      0,
    );
    assert.equal(
      run(["uninstall", "--scope", "user", "--dry-run"], {
        env: { COPILOT_HOME: link },
      }).status,
      0,
    );
    assert.equal(
      run(["uninstall", "--scope", "user"], { env: { COPILOT_HOME: link } })
        .status,
      0,
    );

    const blockedHome = path.join(root, "blocked");
    const external = path.join(root, "external");
    await mkdir(path.join(blockedHome, ".agent-toolkit"), { recursive: true });
    await mkdir(external);
    await symlink(external, path.join(blockedHome, "skills"));

    const blocked = run(["install", "--scope", "user"], {
      env: { COPILOT_HOME: blockedHome },
    });
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /Symlink inside destination/);
  });
});

test("installation protects unmanaged and locally modified files atomically", async (t) => {
  await t.test("unmanaged destination", async () => {
    await withTemporaryRoot("agent-toolkit-test-", async (root) => {
      const repo = path.join(root, "project");
      const conflict = path.join(repo, ".github/agents/coordinator.agent.md");
      await mkdir(path.dirname(conflict), { recursive: true });
      await writeFile(conflict, "user owned\n");

      const result = run(["install", "--scope", "project", "--repo", repo]);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /existing unmanaged file/);
      assert.equal(await readFile(conflict, "utf8"), "user owned\n");
      assert.equal(
        await exists(path.join(repo, ".github/skills/architecture-readiness")),
        false,
      );
      assert.equal(
        await exists(path.join(repo, ".github/.agent-toolkit/manifest.json")),
        false,
      );
    });
  });

  await t.test("modified managed destination", async () => {
    await withTemporaryRoot("agent-toolkit-test-", async (root) => {
      const repo = path.join(root, "project");
      await mkdir(repo);
      assert.equal(
        run(["install", "--scope", "project", "--repo", repo]).status,
        0,
      );

      const conflict = path.join(repo, ".github/agents/coordinator.agent.md");
      await writeFile(
        conflict,
        `${(await readFile(conflict)).toString()}local edit\n`,
      );

      const result = run(["install", "--scope", "project", "--repo", repo]);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /modified since installation/);
      assert.match(await readFile(conflict, "utf8"), /local edit/);
      assert.equal(
        run(["uninstall", "--scope", "project", "--repo", repo, "--dry-run"])
          .status,
        1,
      );
    });
  });

  await t.test("interrupted operation conflict", async () => {
    await withTemporaryRoot("agent-toolkit-test-", async (root) => {
      const repo = path.join(root, "project");
      await mkdir(repo);
      assert.equal(
        run(["install", "--scope", "project", "--repo", repo]).status,
        0,
      );

      const target = path.join(repo, ".github");
      const manifest = await readManifest(target);
      const [selectedPath, selectedHash] = Object.entries(manifest.files)[0];
      const file = path.join(target, selectedPath);
      await writeFile(file, "unexpected\n");
      manifest.pending = {
        action: "write",
        path: selectedPath,
        before: selectedHash,
        after: selectedHash,
      };
      await writeFile(
        path.join(target, ".agent-toolkit/manifest.json"),
        JSON.stringify(manifest, null, 2) + "\n",
      );

      const result = run(["install", "--scope", "project", "--repo", repo]);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Interrupted operation conflict/);
    });
  });
});

async function listFiles(
  directory: string,
  prefix = "",
): Promise<Array<[string, Buffer]>> {
  const files: Array<[string, Buffer]> = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = path.posix.join(prefix, entry.name);
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(full, relative)));
    else if (entry.isFile()) files.push([relative, await readFile(full)]);
  }
  return files;
}

async function currentArchive() {
  const entries: Array<[string, Buffer]> = [];

  for (const directory of ["agents", "standards", "skills"]) {
    entries.push(...(await listFiles(path.join(ROOT, directory), directory)));
  }

  entries.push([
    "scripts/install.mjs",
    Buffer.from("throw new Error('remote archive code executed');\n"),
  ]);

  return gzipSync(
    Buffer.concat([
      ...entries.map(([name, bytes]) => tarEntry(`fixture-ref/${name}`, bytes)),
      Buffer.alloc(1024),
    ]),
  );
}

test("downloaded single-file installer compiles a remote archive as data", async () => {
  await withTemporaryRoot("agent-toolkit-test-", async (root) => {
    const standalone = path.join(root, "install.mjs");
    const preload = path.join(root, "fetch-fixture.mjs");
    const repo = path.join(root, "project");
    await mkdir(repo);
    await cp(INSTALLER, standalone);

    const archive = await currentArchive();
    await writeFile(
      preload,
      `import { Readable } from "node:stream";
const bytes = Buffer.from("${archive.toString("base64")}", "base64");
globalThis.fetch = async () => ({
  ok: true,
  status: 200,
  body: Readable.from([bytes]),
});
`,
    );

    const result = spawnSync(
      process.execPath,
      [
        "--import",
        preload,
        standalone,
        "install",
        "--scope",
        "project",
        "--repo",
        repo,
        "--github",
        "Fixture/Toolkit",
        "--ref",
        "fixture-ref",
      ],
      { cwd: root, encoding: "utf8" },
    );

    assert.equal(result.status, 0, result.stderr);
    assert.match(
      result.stdout,
      /Source: Fixture\/Toolkit@fixture-ref \(commit unknown\)/,
    );
    assert.match(result.stdout, /24 change\(s\), 0 conflict\(s\)/);
    assert.doesNotMatch(result.stderr, /remote archive code executed/);
    assert.equal(
      Object.keys((await readManifest(path.join(repo, ".github"))).files)
        .length,
      24,
    );
  });
});
