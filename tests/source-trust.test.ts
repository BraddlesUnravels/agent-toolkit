import assert from "node:assert/strict";
import { mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { gzipSync } from "node:zlib";

import { acquireSource } from "../src/app/acquire";
import { parseArgs } from "../src/cli/args";
import { runCli } from "../src/cli/main";
import { presentReport } from "../src/cli/report";
import type { LifecycleReport } from "../src/contracts/types";
import { parseManifest } from "../src/lifecycle/manifest";
import {
  extractToolkitArchive,
  readArchiveCommit,
} from "../src/source/archive";
import { readCanonicalTree } from "../src/source/local";
import { remoteSource } from "../src/source/remote";
import {
  tarEntry,
  withTemporaryRoot,
  writeToolkitCheckoutMarker,
} from "./helpers";

const ROOT = path.resolve(import.meta.dirname, "..");
const SHA = "738107e99eaf287600c16c11bce40aca3c2d6ddf";
const UPPER_SHA = SHA.toUpperCase();

function paxRecord(key: string, value: string) {
  const body = `${key}=${value}\n`;
  const minimum = Buffer.byteLength(body, "utf8") + 3;
  let length = minimum;
  while (length !== Buffer.byteLength(`${length} ${body}`, "utf8"))
    length = Buffer.byteLength(`${length} ${body}`, "utf8");
  return Buffer.from(`${length} ${body}`);
}

function tarWithEntries(
  files: ReadonlyMap<string, Buffer>,
  comment?: string | null,
) {
  const entries: Buffer[] = [];
  if (comment !== null)
    entries.push(
      tarEntry("pax_global_header", paxRecord("comment", comment ?? SHA), "g"),
    );
  for (const [name, bytes] of files)
    entries.push(tarEntry(`fixture-ref/${name}`, bytes));
  entries.push(Buffer.alloc(1024));
  return Buffer.concat(entries);
}

async function currentArchive(comment: string | null = SHA) {
  return gzipSync(tarWithEntries(await readCanonicalTree(ROOT), comment));
}

function archiveFetch(archive: Buffer, requests: string[] = []) {
  return ((input: Parameters<typeof fetch>[0]) => {
    const request =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    requests.push(request);
    return Promise.resolve(new Response(archive, { status: 200 }));
  }) as typeof fetch;
}

async function canonicalLookingRoot(root: string) {
  for (const directory of ["agents", "skills", "standards"])
    await mkdir(path.join(root, directory), { recursive: true });
}

async function checkoutRoot(root: string, packageName = "agent-toolkit") {
  await canonicalLookingRoot(root);
  await writeToolkitCheckoutMarker(root);
  if (packageName !== "agent-toolkit")
    await writeFile(
      path.join(root, "package.json"),
      JSON.stringify({ name: packageName }),
    );
  await writeFile(path.join(root, "scripts/install.mjs"), "// installer\n");
  return path.join(root, "scripts/install.mjs");
}

const reportFor = (target: Record<string, unknown>): LifecycleReport =>
  ({
    harness: "copilot",
    targets: [target],
    actions: [],
    conflicts: [],
    ok: target.ok as boolean,
  }) as unknown as LifecycleReport;

test("should ignore a canonical-looking non-checkout and log the trust decision", async () => {
  await withTemporaryRoot("agent-toolkit-source-trust-", async (root) => {
    await canonicalLookingRoot(root);
    await writeFile(path.join(root, "agents/injected.md"), "untrusted\n");
    const calls: string[] = [];
    const notes: string[] = [];
    const result = await acquireSource(
      { github: undefined, ref: undefined },
      {
        sourceRoot: root,
        fetchImpl: archiveFetch(await currentArchive(), calls),
        log: (line: string) => notes.push(line),
        installerPath: path.join(root, "dl/install.mjs"),
      },
    );

    assert.equal(calls.length, 1);
    assert.equal(result.source.revision, "main");
    assert.deepEqual(notes, [
      `NOTE: Ignoring canonical-looking directories at ${root}: not an agent-toolkit checkout. Using BraddlesUnravels/agent-toolkit@main.`,
    ]);
  });
});

test("should accept only a complete local checkout marker", async () => {
  await withTemporaryRoot("agent-toolkit-source-marker-", async (root) => {
    const installerPath = await checkoutRoot(root);
    const calls: string[] = [];
    const result = await acquireSource(
      { github: undefined, ref: undefined },
      {
        sourceRoot: root,
        fetchImpl: archiveFetch(await currentArchive(), calls),
        installerPath,
      },
    );
    assert.equal(calls.length, 0);
    assert.equal(result.source.revision, "local");
  });
});

test("should enforce the package.json size boundary before reading it", async () => {
  await withTemporaryRoot("agent-toolkit-package-limit-", async (root) => {
    const installerPath = await checkoutRoot(root);
    const packagePath = path.join(root, "package.json");
    const marker = JSON.stringify({ name: "agent-toolkit" });
    await writeFile(
      packagePath,
      marker + " ".repeat(64 * 1024 - Buffer.byteLength(marker)),
    );

    const boundaryCalls: string[] = [];
    const boundary = await acquireSource(
      { github: undefined, ref: undefined },
      {
        sourceRoot: root,
        installerPath,
        fetchImpl: archiveFetch(await currentArchive(), boundaryCalls),
      },
    );
    assert.equal(boundary.source.revision, "local");
    assert.equal(boundaryCalls.length, 0);

    await writeFile(packagePath, `${marker}${" ".repeat(64 * 1024)}`);
    const oversizedCalls: string[] = [];
    const oversized = await acquireSource(
      { github: undefined, ref: undefined },
      {
        sourceRoot: root,
        installerPath,
        fetchImpl: archiveFetch(await currentArchive(), oversizedCalls),
      },
    );
    assert.equal(oversized.source.revision, "main");
    assert.equal(oversizedCalls.length, 1);
  });
});

test("should reject duplicate package.json keys", async () => {
  await withTemporaryRoot("agent-toolkit-package-duplicates-", async (root) => {
    const installerPath = await checkoutRoot(root);
    for (const packageJson of [
      '{"name":"other","name":"agent-toolkit"}',
      '{"name":"agent-toolkit","nested":{"value":1,"val\\u0075e":2}}',
      '{"name":"other","na\\u006de":"agent-toolkit"}',
    ]) {
      await writeFile(path.join(root, "package.json"), packageJson);
      const calls: string[] = [];
      const result = await acquireSource(
        { github: undefined, ref: undefined },
        {
          sourceRoot: root,
          installerPath,
          fetchImpl: archiveFetch(await currentArchive(), calls),
        },
      );
      assert.equal(result.source.revision, "main");
      assert.equal(calls.length, 1);
    }
  });
});

test("should reject each missing or unsafe local checkout marker independently", async () => {
  const variants = [
    ["wrong package name", async (root: string) => checkoutRoot(root, "other")],
    [
      "malformed package json",
      async (root: string) => {
        const installer = await checkoutRoot(root);
        await writeFile(path.join(root, "package.json"), "{");
        return installer;
      },
    ],
    [
      "symlinked package json",
      async (root: string) => {
        const installer = await checkoutRoot(root);
        const external = path.join(root, "real-package.json");
        await writeFile(external, JSON.stringify({ name: "agent-toolkit" }));
        await rm(path.join(root, "package.json"));
        await symlink(external, path.join(root, "package.json"));
        return installer;
      },
    ],
    [
      "symlinked src directory",
      async (root: string) => {
        const installer = await checkoutRoot(root);
        await rm(path.join(root, "src"), { recursive: true });
        const realSource = path.join(root, "real-src");
        await mkdir(realSource);
        await writeFile(path.join(realSource, "main.ts"), "export {};\n");
        await symlink(realSource, path.join(root, "src"));
        return installer;
      },
    ],
    [
      "missing src main",
      async (root: string) => {
        const installer = await checkoutRoot(root);
        await rm(path.join(root, "src/main.ts"));
        return installer;
      },
    ],
    [
      "installer outside scripts and src",
      async (root: string) => {
        await checkoutRoot(root);
        const installer = path.join(root, "dl/install.mjs");
        await mkdir(path.dirname(installer), { recursive: true });
        await writeFile(installer, "// installer\n");
        return installer;
      },
    ],
  ] as const;

  for (const [name, arrange] of variants) {
    await test(name, async () => {
      await withTemporaryRoot("agent-toolkit-source-invalid-", async (root) => {
        const installerPath = await arrange(root);
        const calls: string[] = [];
        const result = await acquireSource(
          { github: undefined, ref: undefined },
          {
            sourceRoot: root,
            fetchImpl: archiveFetch(await currentArchive(), calls),
            installerPath,
          },
        );
        assert.equal(calls.length, 1, name);
        assert.equal(result.source.revision, "main", name);
      });
    });
  }
});

test("should force remote acquisition inside a valid checkout for --github or --ref", async () => {
  await withTemporaryRoot("agent-toolkit-source-override-", async (root) => {
    const installerPath = await checkoutRoot(root);
    for (const options of [{ github: "Fixture/Toolkit" }, { ref: "fixture" }]) {
      const calls: string[] = [];
      await acquireSource(options, {
        sourceRoot: root,
        fetchImpl: archiveFetch(await currentArchive(), calls),
        installerPath,
      });
      assert.equal(calls.length, 1);
    }
  });
});

test("should read only a valid SHA from the first pax global header", () => {
  assert.equal(readArchiveCommit(tarWithEntries(new Map(), SHA)), SHA);
  assert.equal(readArchiveCommit(tarWithEntries(new Map(), "unknown")), null);
  assert.equal(
    readArchiveCommit(
      Buffer.concat([
        tarEntry("pax_global_header", paxRecord("mtime", "1770000000"), "g"),
        Buffer.alloc(1024),
      ]),
    ),
    null,
  );
  assert.equal(readArchiveCommit(tarWithEntries(new Map(), null)), null);
  assert.equal(
    readArchiveCommit(
      tarWithEntries(new Map([["agents/demo.md", Buffer.from("x")]]), null),
    ),
    null,
  );
});

test("should ignore pax global entries while extracting canonical files", () => {
  const tar = tarWithEntries(
    new Map([["agents/demo.md", Buffer.from("demo\n")]]),
    SHA,
  );
  assert.deepEqual(
    [...extractToolkitArchive(tar)].map(([name, bytes]) => [
      name,
      bytes.toString(),
    ]),
    [["agents/demo.md", "demo\n"]],
  );
});

test("should include resolved remote provenance in output and the manifest", async () => {
  await withTemporaryRoot("agent-toolkit-provenance-", async (root) => {
    const repo = path.join(root, "project");
    await mkdir(repo);
    const out: string[] = [];
    const err: string[] = [];
    const exitCode = await runCli(
      [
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
      {
        sourceRoot: ROOT,
        fetchImpl: archiveFetch(await currentArchive()),
        log: (line) => out.push(line),
        error: (line) => err.push(line),
      },
    );
    assert.equal(exitCode, 0, err.join("\n"));
    assert.ok(
      out.some(
        (line) =>
          line === `Source: Fixture/Toolkit@fixture-ref (commit ${SHA})`,
      ),
    );
    const manifest = JSON.parse(
      await readFile(
        path.join(repo, ".github/.agent-toolkit/manifest.json"),
        "utf8",
      ),
    ) as Record<string, unknown>;
    assert.deepEqual(manifest.source, {
      kind: "github",
      repository: "Fixture/Toolkit",
      ref: "fixture-ref",
      commit: SHA,
      installer: "0.0.0-dev",
    });
  });
});

test("should load a legacy manifest and add only source during a zero-change reinstall", async () => {
  await withTemporaryRoot("agent-toolkit-legacy-source-", async (root) => {
    const repo = path.join(root, "project");
    await mkdir(repo);
    const first: string[] = [];
    assert.equal(
      await runCli(["install", "--scope", "project", "--repo", repo], {
        sourceRoot: ROOT,
        log: (line) => first.push(line),
      }),
      0,
    );
    const manifestPath = path.join(
      repo,
      ".github/.agent-toolkit/manifest.json",
    );
    const current = JSON.parse(await readFile(manifestPath, "utf8")) as {
      version: 1;
      files: Record<string, string>;
      pending: null;
      source?: unknown;
    };
    const legacy = {
      version: current.version,
      files: current.files,
      pending: current.pending,
    };
    await writeFile(manifestPath, JSON.stringify(legacy, null, 2) + "\n");

    const output: string[] = [];
    assert.equal(
      await runCli(["install", "--scope", "project", "--repo", repo], {
        sourceRoot: ROOT,
        log: (line) => output.push(line),
      }),
      0,
    );
    assert.ok(output.includes("0 change(s), 0 conflict(s)"));
    const updated = JSON.parse(await readFile(manifestPath, "utf8")) as {
      files: Record<string, string>;
      source: Record<string, unknown>;
    };
    assert.deepEqual(updated.files, legacy.files);
    assert.deepEqual(updated.source, {
      kind: "local",
      commit: null,
      installer: "0.0.0-dev",
    });
    assert.equal(JSON.stringify(updated.source).includes(ROOT), false);
  });
});

test("should reject every invalid manifest source shape", () => {
  const target = { allowedPaths: ["agents/"], protectedPaths: [] };
  const base = {
    version: 1,
    files: {},
    pending: null,
  };
  const valid = {
    kind: "github",
    repository: "owner/repo",
    ref: "main",
    commit: SHA,
    installer: "0.0.0-dev",
  };
  const invalid = [
    { ...valid, kind: "file" },
    { ...valid, repository: "not-a-repository" },
    { ...valid, ref: "../main" },
    { ...valid, commit: "abc" },
    { ...valid, installer: "" },
    { ...valid, installer: "x".repeat(65) },
    { ...valid, installer: "bad\u0000version" },
    { ...valid, unexpected: true },
    { kind: "local", commit: SHA, installer: "0.0.0-dev" },
    {
      kind: "local",
      repository: "owner/repo",
      commit: null,
      installer: "0.0.0-dev",
    },
    {
      kind: "github",
      ref: "main",
      commit: null,
      installer: "0.0.0-dev",
    },
    null,
  ];

  for (const source of invalid)
    assert.throws(
      () => parseManifest({ ...base, source }, target),
      /Invalid manifest source record/,
    );
  assert.doesNotThrow(() => parseManifest({ ...base, source: valid }, target));
  assert.doesNotThrow(() => parseManifest({ ...base }, target));
});

test("should match CLI and manifest GitHub repository validation", () => {
  const target = { allowedPaths: ["agents/"], protectedPaths: [] };
  const base = {
    version: 1,
    files: {},
    pending: null,
  };
  const valid = ["owner/repo", "Owner-1/repo.name_1", "owner/.agent-toolkit"];
  const invalid = [
    "../repo",
    "owner/.",
    "owner/..",
    "owner//repo",
    "owner/repo/extra",
    "owner_name/repo",
    "not-a-repository",
    "/repo",
    "owner/",
  ];

  const args = (repository: string) => [
    "install",
    "--scope",
    "user",
    "--github",
    repository,
  ];
  const manifest = (repository: string) => ({
    ...base,
    source: {
      kind: "github",
      repository,
      ref: "main",
      commit: null,
      installer: "0.0.0-dev",
    },
  });

  for (const repository of valid) {
    assert.doesNotThrow(() => parseArgs(args(repository)));
    assert.doesNotThrow(() => parseManifest(manifest(repository), target));
  }
  for (const repository of invalid) {
    assert.throws(() => parseArgs(args(repository)), /--github must be/);
    assert.throws(
      () => parseManifest(manifest(repository), target),
      /Invalid manifest source record/,
    );
  }
});

test("should print the installer version in --version and help", async () => {
  const versionOutput: string[] = [];
  assert.equal(
    await runCli(["--version"], {
      sourceRoot: ROOT,
      log: (line) => versionOutput.push(line),
    }),
    0,
  );
  assert.deepEqual(versionOutput, ["0.0.0-dev"]);

  const helpOutput: string[] = [];
  assert.equal(
    await runCli(["--help"], {
      sourceRoot: ROOT,
      log: (line) => helpOutput.push(line),
    }),
    0,
  );
  assert.match(helpOutput[0] ?? "", /^agent-toolkit installer 0\.0\.0-dev\n/);
  assert.match(helpOutput[0] ?? "", /--ref BRANCH_TAG_OR_FULL_SHA/);
  assert.match(helpOutput[0] ?? "", /--version/);
});

test("should report empty targets, verify reasons, and source provenance", () => {
  const empty = reportFor({
    id: "copilot",
    root: "/repo/.github",
    pending: null,
    files: [],
    source: null,
    ok: false,
  });
  const emptyStatus = presentReport(
    { command: "status", dryRun: false },
    empty,
  );
  assert.ok(emptyStatus.out.includes("No toolkit installation recorded"));
  const emptyVerify = presentReport(
    { command: "verify", dryRun: false },
    empty,
  );
  assert.ok(
    emptyVerify.err.includes("Verify failed: no installation recorded"),
  );

  const modified = reportFor({
    id: "copilot",
    root: "/repo/.github",
    pending: { action: "write", path: "agents/a.md", before: null, after: SHA },
    files: [
      { path: "agents/a.md", status: "MODIFIED" },
      { path: "agents/b.md", status: "MISSING" },
    ],
    source: {
      kind: "github",
      repository: "Fixture/Toolkit",
      ref: "main",
      commit: SHA,
      installer: "0.0.0-dev",
    },
    ok: false,
  });
  const failed = presentReport({ command: "verify", dryRun: false }, modified);
  assert.ok(
    failed.err.includes(
      `Verify failed: pending operation on agents/a.md, 1 missing, 1 modified`,
    ),
  );
  assert.ok(
    failed.out.includes(
      `Source: Fixture/Toolkit@main (commit ${SHA}), installer 0.0.0-dev`,
    ),
  );

  const local = presentReport(
    { command: "status", dryRun: false },
    reportFor({
      id: "copilot",
      root: "/repo/.github",
      pending: null,
      files: [{ path: "agents/a.md", status: "OK" }],
      source: {
        kind: "local",
        commit: null,
        installer: "0.0.0-dev",
      },
      ok: true,
    }),
  );
  assert.ok(local.out.includes("Source: local checkout, installer 0.0.0-dev"));

  const legacy = presentReport(
    { command: "status", dryRun: false },
    reportFor({
      id: "copilot",
      root: "/repo/.github",
      pending: null,
      files: [{ path: "agents/a.md", status: "OK" }],
      source: null,
      ok: true,
    }),
  );
  assert.ok(
    legacy.out.includes(
      "Source: not recorded (installed by an earlier installer version)",
    ),
  );
});

test("should normalize uppercase full SHAs in archive requests and provenance", async () => {
  const requests: string[] = [];
  const source = await remoteSource(
    "Fixture/Toolkit",
    UPPER_SHA,
    archiveFetch(await currentArchive(), requests),
  );
  assert.equal(requests.length, 1);
  assert.match(requests[0] ?? "", new RegExp(`/archive/${SHA}\\.tar\\.gz$`));
  assert.equal(source.revision, SHA);
  const withCommit = source as typeof source & { commit?: string | null };
  assert.equal(withCommit.commit, SHA);
});

test("should explain that abbreviated SHAs are unsupported", async () => {
  const notFound = (() =>
    Promise.resolve(new Response(null, { status: 404 }))) as typeof fetch;
  await assert.rejects(
    remoteSource("Fixture/Toolkit", SHA.slice(0, 12), notFound),
    (error: Error) => {
      assert.equal(
        error.message,
        `GitHub ref "${SHA.slice(0, 12)}" was not found. Abbreviated commit SHAs are not supported; pass the full 40-character SHA.`,
      );
      return true;
    },
  );
});

test("should reject GitHub archives with a null response body", async () => {
  const noBody = (() =>
    Promise.resolve(new Response(null, { status: 200 }))) as typeof fetch;
  await assert.rejects(
    remoteSource("Fixture/Toolkit", "main", noBody),
    /GitHub archive response had no body/,
  );
});
