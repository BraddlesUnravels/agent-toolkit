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

    const emptyVerify = run(["verify", "--scope", "project", "--repo", repo]);
    assert.equal(emptyVerify.status, 1);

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

test("harness selection retains Copilot and rejects unimplemented adapters", async () => {
  await withTemporaryRoot("agent-toolkit-test-", async (root) => {
    const repo = path.join(root, "project");
    await mkdir(repo);

    const explicit = run([
      "install",
      "--scope",
      "project",
      "--repo",
      repo,
      "--harness",
      "copilot",
      "--dry-run",
    ]);
    assert.equal(explicit.status, 0, explicit.stderr);
    assert.match(explicit.stdout, /24 change\(s\), 0 conflict\(s\)/);

    for (const harness of ["claude-code", "codex"]) {
      const unsupported = run([
        "install",
        "--scope",
        "project",
        "--repo",
        repo,
        "--harness",
        harness,
        "--dry-run",
      ]);
      assert.equal(unsupported.status, 1);
      assert.match(unsupported.stderr, /Unsupported harness/);
      assert.match(unsupported.stderr, /Stage 02 implements only copilot/);
    }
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
    assert.match(result.stdout, /Source: Fixture\/Toolkit@fixture-ref/);
    assert.match(result.stdout, /24 change\(s\), 0 conflict\(s\)/);
    assert.doesNotMatch(result.stderr, /remote archive code executed/);
    assert.equal(
      Object.keys((await readManifest(path.join(repo, ".github"))).files)
        .length,
      24,
    );
  });
});
