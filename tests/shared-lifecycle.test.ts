import assert from "node:assert/strict";
import {
  chmod,
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rmdir,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { validateRenderResult } from "../src/contracts/render-result";
import type {
  CompatibilityCoverage,
  CompatibilityDiagnostic,
  RenderResult,
  RenderTarget,
} from "../src/contracts/types";
import { executeLifecycle } from "../src/lifecycle/execute";
import { assertCompatibilityPolicy } from "../src/policy/compatibility";
import { digest, exists, readManifest, withTemporaryRoot } from "./helpers";

function diagnostic(
  overrides: Partial<CompatibilityDiagnostic> = {},
): CompatibilityDiagnostic {
  return {
    component: { kind: "agent", id: "synthetic" },
    feature: "definition",
    state: "native",
    phase: "render",
    required: true,
    acknowledgement: "not-required",
    detail: "Synthetic adapter output.",
    ...overrides,
  };
}

function target(
  id: string,
  root: string,
  entries: Record<string, string> = {},
  overrides: Partial<RenderTarget> = {},
): RenderTarget {
  return {
    id,
    root,
    allowedPaths: ["managed/"],
    files: new Map(
      Object.entries(entries).map(([name, bytes]) => [
        name,
        Buffer.from(bytes),
      ]),
    ),
    resources: new Set(),
    protectedPaths: [],
    ...overrides,
  };
}

function rendered(
  targets: RenderTarget[],
  compatibility: CompatibilityDiagnostic[] = [],
): RenderResult {
  const reports = compatibility.length ? compatibility : [diagnostic()];
  const grouped = new Map<string, CompatibilityCoverage>();

  for (const report of reports) {
    const key = `${report.component.kind}:${report.component.id}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        component: { ...report.component },
        features: [],
      });
    }
    grouped.get(key)?.features.push({
      feature: report.feature,
      phase: report.phase,
      required: report.required,
      acknowledgement: report.acknowledgement,
    });
  }

  return {
    harness: "synthetic",
    targets,
    coverage: [...grouped.values()],
    activationRequirements: [...grouped.values()].map(({ component }) => ({
      component: { ...component },
      requirement: "activation" as const,
      detail: "Synthetic component must be activated.",
    })),
    compatibility: reports,
  };
}

test("multi-target lifecycle installs, verifies, updates and uninstalls independently", async () => {
  await withTemporaryRoot("agent-toolkit-shared-", async (root) => {
    const firstRoot = path.join(root, "first");
    const secondRoot = path.join(root, "second");
    const initial = rendered([
      target("first", firstRoot, { "managed/value.txt": "first-v1" }),
      target("second", secondRoot, { "managed/value.txt": "second-v1" }),
    ]);

    const preview = await executeLifecycle("install", initial, {
      dryRun: true,
    });
    assert.equal(preview.actions.length, 2);
    assert.equal(await exists(firstRoot), false);
    assert.equal(await exists(secondRoot), false);

    await executeLifecycle("install", initial);
    assert.equal(
      await readFile(path.join(firstRoot, "managed/value.txt"), "utf8"),
      "first-v1",
    );
    assert.equal(
      await readFile(path.join(secondRoot, "managed/value.txt"), "utf8"),
      "second-v1",
    );

    const repeated = await executeLifecycle("install", initial);
    assert.equal(repeated.actions.length, 0);

    const verified = await executeLifecycle("verify", initial);
    assert.equal(verified.ok, true);
    assert.deepEqual(
      verified.targets.map(({ id }) => id),
      ["first", "second"],
    );

    const updated = rendered([
      target("first", firstRoot, { "managed/value.txt": "first-v2" }),
      target("second", secondRoot, { "managed/value.txt": "second-v2" }),
    ]);
    assert.equal(
      (await executeLifecycle("install", updated)).actions.length,
      2,
    );

    await writeFile(path.join(firstRoot, "AGENTS.md"), "user owned\n");
    await executeLifecycle("uninstall", updated);
    assert.equal(
      await exists(path.join(firstRoot, "managed/value.txt")),
      false,
    );
    assert.equal(
      await exists(path.join(secondRoot, "managed/value.txt")),
      false,
    );
    assert.equal(
      await readFile(path.join(firstRoot, "AGENTS.md"), "utf8"),
      "user owned\n",
    );
    assert.equal(
      (await executeLifecycle("uninstall", updated)).actions.length,
      0,
    );
  });
});

test("all target conflicts are planned before any multi-root write", async () => {
  await withTemporaryRoot("agent-toolkit-shared-", async (root) => {
    const firstRoot = path.join(root, "first");
    const secondRoot = path.join(root, "second");
    const conflict = path.join(firstRoot, "managed/value.txt");
    await mkdir(path.dirname(conflict), { recursive: true });
    await writeFile(conflict, "unmanaged\n");

    const report = await executeLifecycle(
      "install",
      rendered([
        target("first", firstRoot, { "managed/value.txt": "toolkit\n" }),
        target("second", secondRoot, { "managed/value.txt": "toolkit\n" }),
      ]),
    );

    assert.equal(report.conflicts.length, 1);
    assert.equal(await readFile(conflict, "utf8"), "unmanaged\n");
    assert.equal(
      await exists(path.join(secondRoot, "managed/value.txt")),
      false,
    );
    assert.equal(
      await exists(path.join(secondRoot, ".agent-toolkit/manifest.json")),
      false,
    );
  });
});

test("planned file/ancestor and overlapping-root collisions fail before writes", async () => {
  await withTemporaryRoot("agent-toolkit-shared-", async (root) => {
    const ancestorRoot = path.join(root, "ancestor");
    const ancestorPlan = rendered([
      target("ancestor", ancestorRoot, {
        "managed/item": "file\n",
        "managed/item/child.txt": "child\n",
      }),
    ]);

    await assert.rejects(
      executeLifecycle("install", ancestorPlan),
      /File\/directory planned destination collision/,
    );
    assert.equal(await exists(ancestorRoot), false);

    const parentRoot = path.join(root, "parent");
    const nestedRoot = path.join(parentRoot, "nested");
    await assert.rejects(
      executeLifecycle(
        "install",
        rendered([
          target("parent", parentRoot, { "managed/parent.txt": "parent\n" }),
          target("nested", nestedRoot, { "managed/nested.txt": "nested\n" }),
        ]),
      ),
      /Overlapping target roots/,
    );
    assert.equal(await exists(parentRoot), false);
  });
});

test("modified ownership and unmanaged case collisions stop every target", async () => {
  await withTemporaryRoot("agent-toolkit-shared-", async (root) => {
    const firstRoot = path.join(root, "first");
    const secondRoot = path.join(root, "second");
    const initial = rendered([
      target("first", firstRoot, { "managed/value.txt": "v1" }),
      target("second", secondRoot, { "managed/value.txt": "v1" }),
    ]);
    await executeLifecycle("install", initial);
    await writeFile(
      path.join(firstRoot, "managed/value.txt"),
      "local modification\n",
    );

    const updated = rendered([
      target("first", firstRoot, { "managed/value.txt": "v2" }),
      target("second", secondRoot, { "managed/value.txt": "v2" }),
    ]);
    const report = await executeLifecycle("install", updated);
    assert.equal(report.conflicts.length, 1);
    assert.equal(
      await readFile(path.join(secondRoot, "managed/value.txt"), "utf8"),
      "v1",
    );

    const collidingRoot = path.join(root, "case");
    await mkdir(path.join(collidingRoot, "Managed"), { recursive: true });
    await assert.rejects(
      executeLifecycle(
        "install",
        rendered([
          target("case", collidingRoot, { "managed/value.txt": "value\n" }),
        ]),
      ),
      /Case-colliding destination/,
    );
  });
});

test("root aliases, nested symlinks and protected paths are handled safely", async () => {
  await withTemporaryRoot("agent-toolkit-shared-", async (root) => {
    const physical = path.join(root, "physical");
    const alias = path.join(root, "alias");
    await mkdir(physical);
    await symlink(physical, alias);

    const installed = await executeLifecycle(
      "install",
      rendered([target("primary", alias, { "managed/value.txt": "value\n" })]),
    );
    assert.equal(installed.targets[0].root, await realpath(physical));

    const external = path.join(root, "external");
    const blocked = path.join(root, "blocked");
    await mkdir(external);
    await mkdir(blocked);
    await symlink(external, path.join(blocked, "managed"));

    await assert.rejects(
      executeLifecycle(
        "install",
        rendered([
          target("blocked", blocked, { "managed/value.txt": "value\n" }),
        ]),
      ),
      /Symlink inside destination/,
    );

    await assert.rejects(
      executeLifecycle(
        "install",
        rendered([
          target("protected", path.join(root, "protected"), {
            "managed/CLAUDE.md": "must not be managed\n",
          }),
        ]),
      ),
      /protected path/,
    );
    await assert.rejects(
      executeLifecycle(
        "install",
        rendered([
          target("settings", path.join(root, "settings"), {
            "managed/settings.yaml": "must not be managed\n",
          }),
        ]),
      ),
      /protected path/,
    );
  });
});

test("version 1 manifests remain compatible and malformed manifests fail closed", async () => {
  await withTemporaryRoot("agent-toolkit-shared-", async (root) => {
    const targetRoot = path.join(root, "target");
    const file = path.join(targetRoot, "managed/legacy.txt");
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, "legacy\n");
    await mkdir(path.join(targetRoot, ".agent-toolkit"));
    await writeFile(
      path.join(targetRoot, ".agent-toolkit/manifest.json"),
      JSON.stringify(
        {
          version: 1,
          files: { "managed/legacy.txt": digest(Buffer.from("legacy\n")) },
          pending: null,
        },
        null,
        2,
      ) + "\n",
    );

    const result = rendered([
      target("compatible", targetRoot, { "managed/legacy.txt": "legacy\n" }),
    ]);
    assert.equal((await executeLifecycle("install", result)).actions.length, 0);
    assert.deepEqual((await readManifest(targetRoot)).files, {
      "managed/legacy.txt": digest(Buffer.from("legacy\n")),
    });

    await writeFile(
      path.join(targetRoot, ".agent-toolkit/manifest.json"),
      JSON.stringify({ version: 2, files: {}, pending: null }) + "\n",
    );
    await assert.rejects(
      executeLifecycle("status", result),
      /Invalid ownership manifest/,
    );
  });
});

test("multi-target preflight checks writable destinations before writes", async () => {
  await withTemporaryRoot("agent-toolkit-shared-", async (root) => {
    const writable = path.join(root, "writable");
    const readOnly = path.join(root, "read-only");
    await mkdir(readOnly);
    await chmod(readOnly, 0o555);

    try {
      await assert.rejects(
        executeLifecycle(
          "install",
          rendered([
            target("writable", writable, { "managed/value.txt": "value\n" }),
            target("read-only", readOnly, { "managed/value.txt": "value\n" }),
          ]),
        ),
        /EACCES|permission denied/i,
      );
      assert.equal(await exists(writable), false);
    } finally {
      await chmod(readOnly, 0o755);
    }
  });
});

test("pending operations across roots recover before continuing the plan", async () => {
  await withTemporaryRoot("agent-toolkit-shared-", async (root) => {
    const firstRoot = path.join(root, "first");
    const secondRoot = path.join(root, "second");
    const initial = rendered([
      target("first", firstRoot, { "managed/value.txt": "v1" }),
      target("second", secondRoot, { "managed/value.txt": "v1" }),
    ]);
    await executeLifecycle("install", initial);

    const updated = rendered([
      target("first", firstRoot, { "managed/value.txt": "v2" }),
      target("second", secondRoot, { "managed/value.txt": "v2" }),
    ]);
    const firstManifest = await readManifest(firstRoot);
    firstManifest.pending = {
      action: "write",
      path: "managed/value.txt",
      before: digest(Buffer.from("v1")),
      after: digest(Buffer.from("v2")),
    };
    await writeFile(path.join(firstRoot, "managed/value.txt"), "v2");
    await writeFile(
      path.join(firstRoot, ".agent-toolkit/manifest.json"),
      JSON.stringify(firstManifest, null, 2) + "\n",
    );
    await writeFile(path.join(secondRoot, "managed/value.txt"), "local edit\n");

    await assert.rejects(
      executeLifecycle("install", updated, { dryRun: true }),
      /Pending operation/,
    );

    const conflicted = await executeLifecycle("install", updated);
    assert.equal(conflicted.conflicts.length, 1);
    assert.notEqual((await readManifest(firstRoot)).pending, null);

    await writeFile(path.join(secondRoot, "managed/value.txt"), "v1");
    const recovered = await executeLifecycle("install", updated);
    assert.equal((await readManifest(firstRoot)).pending, null);
    assert.equal(
      await readFile(path.join(firstRoot, "managed/value.txt"), "utf8"),
      "v2",
    );
    assert.equal(
      await readFile(path.join(secondRoot, "managed/value.txt"), "utf8"),
      "v2",
    );
    assert.equal(
      recovered.actions.filter((action) => action.target === "second").length,
      1,
    );
  });
});

test("required compatibility cannot be silently unsupported or degraded", async () => {
  await withTemporaryRoot("agent-toolkit-shared-", async (root) => {
    const rootPath = path.join(root, "target");
    const unsupported = rendered(
      [target("adapter", rootPath, { "managed/value.txt": "value\n" })],
      [
        diagnostic({
          state: "unsupported",
          acknowledgement: "forbidden",
          detail: "Required semantics are unavailable.",
        }),
      ],
    );
    assert.throws(
      () => assertCompatibilityPolicy(unsupported),
      /Unsupported required semantic/,
    );
    await assert.rejects(
      executeLifecycle("install", unsupported),
      /Unsupported required semantic/,
    );
    assert.equal(await exists(rootPath), false);

    const degraded = rendered(unsupported.targets, [
      diagnostic({
        state: "degraded",
        acknowledgement: "permitted",
        detail: "Semantics are degraded but explicitly acknowledgeable.",
      }),
    ]);
    await assert.rejects(
      executeLifecycle("install", degraded),
      /--accept-degraded/,
    );
    await executeLifecycle("install", degraded, { acceptDegraded: true });
    assert.equal(
      await readFile(path.join(rootPath, "managed/value.txt"), "utf8"),
      "value\n",
    );

    const forbidden = rendered(unsupported.targets, [
      diagnostic({
        state: "degraded",
        acknowledgement: "forbidden",
      }),
    ]);
    assert.throws(
      () => assertCompatibilityPolicy(forbidden, { acceptDegraded: true }),
      /cannot be acknowledged/,
    );
  });
});

test("missing compatibility coverage fails closed before writes", async () => {
  await withTemporaryRoot("agent-toolkit-shared-", async (root) => {
    const rootPath = path.join(root, "target");
    const missingCoverage = rendered([
      target("adapter", rootPath, { "managed/value.txt": "value\n" }),
    ]);
    missingCoverage.coverage = [];

    await assert.rejects(
      executeLifecycle("install", missingCoverage),
      /component compatibility coverage/,
    );
    assert.equal(await exists(rootPath), false);

    const missingDiagnostic = rendered([
      target("adapter", rootPath, { "managed/value.txt": "value\n" }),
    ]);
    missingDiagnostic.compatibility = [];
    await assert.rejects(
      executeLifecycle("install", missingDiagnostic),
      /Missing compatibility diagnostic/,
    );
    assert.equal(await exists(rootPath), false);

    const missingActivation = rendered([
      target("adapter", rootPath, { "managed/value.txt": "value\n" }),
    ]);
    missingActivation.activationRequirements = [];
    await assert.rejects(
      executeLifecycle("install", missingActivation),
      /no activation requirement/,
    );
    assert.equal(await exists(rootPath), false);
  });
});

test("render validation rejects path escapes, collisions and duplicate roots", async () => {
  const root = path.join(os.tmpdir(), "agent-toolkit-validation");

  assert.throws(
    () =>
      validateRenderResult(
        rendered([target("bad", root, { "../escape.txt": "x" })]),
      ),
    /Unsafe file path/,
  );
  assert.throws(
    () =>
      validateRenderResult(
        rendered([
          target(
            "bad",
            root,
            {},
            {
              files: new Map([
                ["managed/File.txt", Buffer.from("a")],
                ["managed/file.txt", Buffer.from("b")],
              ]),
            },
          ),
        ]),
      ),
    /Case-colliding rendered targets/,
  );

  await withTemporaryRoot("agent-toolkit-shared-", async (temporary) => {
    const first = path.join(temporary, "same");
    const second = path.join(temporary, "SAME");
    await assert.rejects(
      executeLifecycle(
        "install",
        rendered([
          target("first", first, { "managed/value.txt": "one" }),
          target("second", second, { "managed/value.txt": "two" }),
        ]),
      ),
      /same or case-colliding root/,
    );
  });
});

test(
  "WS2 fresh installs use readable content and a private manifest",
  {
    skip: process.platform === "win32",
  },
  async () => {
    await withTemporaryRoot("agent-toolkit-modes-", async (root) => {
      const originalUmask = process.umask(0o022);

      try {
        const targetRoot = path.join(root, "target");
        const initial = rendered([
          target("modes", targetRoot, { "managed/value.txt": "v1" }),
        ]);
        await executeLifecycle("install", initial);

        assert.equal(
          (await lstat(path.join(targetRoot, "managed/value.txt"))).mode &
            0o777,
          0o644,
        );
        assert.equal(
          (await lstat(path.join(targetRoot, ".agent-toolkit/manifest.json")))
            .mode & 0o777,
          0o600,
        );
      } finally {
        process.umask(originalUmask);
      }
    });
  },
);

test(
  "WS2 updates use readable content modes",
  {
    skip: process.platform === "win32",
  },
  async () => {
    await withTemporaryRoot("agent-toolkit-modes-", async (root) => {
      const originalUmask = process.umask(0o022);

      try {
        const targetRoot = path.join(root, "target");
        await executeLifecycle(
          "install",
          rendered([
            target("modes", targetRoot, { "managed/value.txt": "v1" }),
          ]),
        );
        const updated = rendered([
          target("modes", targetRoot, { "managed/value.txt": "v2" }),
        ]);
        await executeLifecycle("install", updated);
        assert.equal(
          (await lstat(path.join(targetRoot, "managed/value.txt"))).mode &
            0o777,
          0o644,
        );
      } finally {
        process.umask(originalUmask);
      }
    });
  },
);

test(
  "WS2 restrictive umask still limits fresh content",
  {
    skip: process.platform === "win32",
  },
  async () => {
    await withTemporaryRoot("agent-toolkit-modes-", async (root) => {
      const originalUmask = process.umask(0o077);

      try {
        const targetRoot = path.join(root, "target");
        await executeLifecycle(
          "install",
          rendered([
            target("modes", targetRoot, { "managed/value.txt": "v1" }),
          ]),
        );
        assert.equal(
          (await lstat(path.join(targetRoot, "managed/value.txt"))).mode &
            0o777,
          0o600,
        );
      } finally {
        process.umask(originalUmask);
      }
    });
  },
);

test(
  "WS2 updated content remains readable after restrictive old install",
  {
    skip: process.platform === "win32",
  },
  async () => {
    await withTemporaryRoot("agent-toolkit-modes-", async (root) => {
      const originalUmask = process.umask(0o077);

      try {
        const targetRoot = path.join(root, "target");
        await executeLifecycle(
          "install",
          rendered([
            target("modes", targetRoot, { "managed/value.txt": "v1" }),
          ]),
        );
        process.umask(0o022);
        await executeLifecycle(
          "install",
          rendered([
            target("modes", targetRoot, { "managed/value.txt": "v2" }),
          ]),
        );
        assert.equal(
          (await lstat(path.join(targetRoot, "managed/value.txt"))).mode &
            0o777,
          0o644,
        );
      } finally {
        process.umask(originalUmask);
      }
    });
  },
);

test("WS2 uninstall prunes only empty directories below allowlist prefixes", async () => {
  await withTemporaryRoot("agent-toolkit-prune-", async (root) => {
    const targetRoot = path.join(root, "target");
    const result = rendered([
      target("prune", targetRoot, {
        "managed/skill/one/SKILL.md": "one",
        "managed/instructions/core/standard.md": "standard",
      }),
    ]);
    await executeLifecycle("install", result);
    await executeLifecycle("uninstall", result);

    assert.deepEqual(await readdir(path.join(targetRoot, "managed")), []);
    assert.equal(await exists(path.join(targetRoot, "managed")), true);
    assert.equal(await exists(targetRoot), true);

    const nestedRoot = path.join(root, "nested");
    const nested = rendered([
      target(
        "nested",
        nestedRoot,
        { "managed/special/item/value.txt": "value" },
        { allowedPaths: ["managed/", "managed/special/"] },
      ),
    ]);
    await executeLifecycle("install", nested);
    await executeLifecycle("uninstall", nested);
    assert.equal(
      await exists(path.join(nestedRoot, "managed/special/item")),
      false,
    );
    assert.equal(await exists(path.join(nestedRoot, "managed/special")), true);
  });
});

test("WS2 pruning preserves user files and removes stale empty directories", async () => {
  await withTemporaryRoot("agent-toolkit-prune-", async (root) => {
    const preservedRoot = path.join(root, "preserved");
    const preserved = rendered([
      target("preserved", preservedRoot, {
        "managed/skill/one/SKILL.md": "one",
      }),
    ]);
    await executeLifecycle("install", preserved);
    const notes = path.join(preservedRoot, "managed/skill/one/notes.md");
    await writeFile(notes, "user owned\n");
    await executeLifecycle("uninstall", preserved);
    assert.equal(await readFile(notes, "utf8"), "user owned\n");

    const staleRoot = path.join(root, "stale");
    await executeLifecycle(
      "install",
      rendered([
        target("stale", staleRoot, {
          "managed/skills/one/SKILL.md": "one",
          "managed/skills/two/SKILL.md": "two",
        }),
      ]),
    );
    await executeLifecycle(
      "install",
      rendered([
        target("stale", staleRoot, {
          "managed/skills/one/SKILL.md": "one",
        }),
      ]),
    );
    assert.equal(
      await exists(path.join(staleRoot, "managed/skills/two")),
      false,
    );
  });
});

test("WS2 pruning never follows a replaced symlinked directory", async () => {
  await withTemporaryRoot("agent-toolkit-prune-", async (root) => {
    const targetRoot = path.join(root, "target");
    const external = path.join(root, "external");
    const installed = rendered([
      target("symlink", targetRoot, {
        "managed/skill/SKILL.md": "managed",
      }),
    ]);
    await executeLifecycle("install", installed);
    await mkdir(external);
    await writeFile(path.join(external, "user.txt"), "keep\n");
    await unlink(path.join(targetRoot, "managed/skill/SKILL.md"));
    await rmdir(path.join(targetRoot, "managed/skill"));
    await symlink(external, path.join(targetRoot, "managed/skill"));

    await assert.rejects(
      executeLifecycle("uninstall", installed),
      /Symlink inside destination/,
    );
    assert.equal(
      await readFile(path.join(external, "user.txt"), "utf8"),
      "keep\n",
    );
  });
});

test("WS2 damaged manifest errors provide path and recovery context", async () => {
  await withTemporaryRoot("agent-toolkit-errors-", async (root) => {
    const targetRoot = path.join(root, "target");
    const result = rendered([
      target("errors", targetRoot, { "managed/value.txt": "v1" }),
    ]);
    await executeLifecycle("install", result);
    const manifestPath = path.join(targetRoot, ".agent-toolkit/manifest.json");
    await writeFile(manifestPath, "{x");
    await assert.rejects(
      executeLifecycle("status", result),
      (error: unknown) => {
        assert.match(String(error), /Invalid ownership manifest/);
        assert.ok(String(error).includes(manifestPath));
        assert.match(
          String(error),
          /installation\.md#recovering-from-a-damaged-manifest/,
        );
        return true;
      },
    );
  });
});

test("WS2 schema-invalid manifest errors provide path and recovery context", async () => {
  await withTemporaryRoot("agent-toolkit-errors-", async (root) => {
    const targetRoot = path.join(root, "target");
    const result = rendered([
      target("errors", targetRoot, { "managed/value.txt": "v1" }),
    ]);
    await executeLifecycle("install", result);
    const manifestPath = path.join(targetRoot, ".agent-toolkit/manifest.json");
    const manifest = {
      version: 1,
      files: { "managed/value.txt": "bad-hash" },
      pending: null,
    };
    await writeFile(manifestPath, JSON.stringify(manifest));
    await assert.rejects(
      executeLifecycle("status", result),
      (error: unknown) => {
        assert.match(String(error), /Invalid ownership manifest/);
        assert.ok(String(error).includes(manifestPath));
        assert.match(
          String(error),
          /installation\.md#recovering-from-a-damaged-manifest/,
        );
        return true;
      },
    );
  });
});

test("WS2 interrupted-operation errors provide root, action and recovery context", async () => {
  await withTemporaryRoot("agent-toolkit-errors-", async (root) => {
    const targetRoot = path.join(root, "target");
    const result = rendered([
      target("errors", targetRoot, { "managed/value.txt": "v1" }),
    ]);
    await executeLifecycle("install", result);
    const manifestPath = path.join(targetRoot, ".agent-toolkit/manifest.json");
    const pendingManifest = await readManifest(targetRoot);
    pendingManifest.pending = {
      action: "write",
      path: "managed/value.txt",
      before: digest(Buffer.from("v1")),
      after: digest(Buffer.from("v1")),
    };
    await writeFile(path.join(targetRoot, "managed/value.txt"), "unexpected");
    await writeFile(manifestPath, JSON.stringify(pendingManifest));

    await assert.rejects(
      executeLifecycle("install", result),
      (error: unknown) => {
        assert.match(String(error), /Interrupted operation conflict/);
        assert.ok(String(error).includes(targetRoot));
        assert.match(String(error), /write managed\/value\.txt/);
        assert.match(
          String(error),
          /installation\.md#recovering-from-an-interrupted-operation/,
        );
        return true;
      },
    );
  });
});
