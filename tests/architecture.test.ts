import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { renderCopilot } from "../src/adapters/copilot/index";
import { renderCodex } from "../src/adapters/codex/index";
import { resolveAdapter } from "../src/adapters/index";
import { compileToolkitDirectory } from "../src/app/prepare";
import { extractToolkitArchive } from "../src/source/archive";
import { remoteSource, unpackGithubArchive } from "../src/source/remote";
import { digest, tarEntry } from "./helpers";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "src");

interface Golden {
  files: Record<string, string>;
  resources: string[];
  allowedPaths: string[];
  coverage: unknown;
  activationRequirements: unknown;
  compatibility: unknown;
}

async function sourceFiles(directory: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await sourceFiles(full)));
    else if (entry.name.endsWith(".ts")) files.push(full);
  }
  return files;
}

async function importsOf(file: string): Promise<string[]> {
  const text = await readFile(file, "utf8");
  return [...text.matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1]);
}

// Layers each src/ directory may import from. Lifecycle never sees adapters.
const ALLOWED_LAYERS: Record<string, string[]> = {
  shared: [],
  contracts: ["shared"],
  compiler: ["shared", "contracts"],
  policy: ["shared", "contracts"],
  adapters: ["shared", "contracts"],
  lifecycle: ["shared", "contracts", "policy"],
  source: ["shared", "contracts", "compiler"],
  app: ["shared", "contracts", "compiler", "source", "adapters", "lifecycle"],
  cli: [
    "shared",
    "contracts",
    "compiler",
    "source",
    "adapters",
    "lifecycle",
    "policy",
    "app",
  ],
};

test("Copilot render matches the golden snapshot for the live toolkit", async () => {
  const golden = JSON.parse(
    await readFile(
      path.join(ROOT, "tests/fixtures/copilot-render-golden.json"),
      "utf8",
    ),
  ) as Golden;
  const ir = await compileToolkitDirectory(ROOT, { revision: "golden" });
  const result = resolveAdapter("copilot").render(ir, {});
  const target = result.targets[0];
  assert.ok(target);

  const hashes = Object.fromEntries(
    [...target.files].map(([name, bytes]) => [name, digest(bytes)]),
  );
  assert.deepEqual(hashes, golden.files);
  assert.deepEqual([...target.resources], golden.resources);
  assert.deepEqual(target.allowedPaths, golden.allowedPaths);
  assert.deepEqual(result.coverage, golden.coverage);
  assert.deepEqual(
    result.activationRequirements,
    golden.activationRequirements,
  );
  assert.deepEqual(result.compatibility, golden.compatibility);
});

test("the live canonical inventory is 3 agents, 15 standards and 6 skills", async () => {
  const ir = await compileToolkitDirectory(ROOT, { revision: "inventory" });
  assert.deepEqual(
    [ir.agents.length, ir.standards.length, ir.skills.length],
    [3, 15, 6],
  );
});

test("module layers only import from permitted lower layers", async () => {
  for (const file of await sourceFiles(SRC)) {
    const relative = path.relative(SRC, file);
    const layer = relative.split(path.sep)[0] ?? "";
    if (!(layer in ALLOWED_LAYERS)) continue;
    const allowed = new Set([layer, ...(ALLOWED_LAYERS[layer] ?? [])]);

    for (const specifier of await importsOf(file)) {
      if (!specifier.startsWith(".")) continue;
      const target = path.relative(
        SRC,
        path.resolve(path.dirname(file), specifier),
      );
      const targetLayer = target.split(path.sep)[0] ?? "";
      if (target.split(path.sep).length === 1) continue; // src/ root modules
      assert.ok(
        allowed.has(targetLayer),
        `${relative} must not import ${specifier} (${targetLayer})`,
      );
    }
  }
});

test("relative imports never carry file extensions", async () => {
  for (const file of await sourceFiles(SRC)) {
    for (const specifier of await importsOf(file)) {
      if (specifier.startsWith(".")) {
        assert.doesNotMatch(
          specifier,
          /\.[cm]?[jt]s$/,
          `${file}: ${specifier}`,
        );
      }
    }
  }
});

test("should keep adapters filesystem-free and render deterministically from ToolkitIR", async () => {
  for (const file of await sourceFiles(path.join(SRC, "adapters"))) {
    for (const specifier of await importsOf(file)) {
      assert.ok(
        !specifier.startsWith("node:fs"),
        `${file} must stay filesystem-free`,
      );
    }
  }
  const ir = await compileToolkitDirectory(ROOT, { revision: "pure" });
  const first = renderCopilot(ir);
  const second = renderCopilot(structuredClone(ir));
  assert.deepEqual([...first.files.keys()], [...second.files.keys()]);
  const firstCodex = renderCodex(ir);
  const secondCodex = renderCodex(structuredClone(ir));
  assert.deepEqual(
    firstCodex.targets.map((target) => [...target.files.keys()]),
    secondCodex.targets.map((target) => [...target.files.keys()]),
  );
});

test("should select a harness independently and reject unknown adapters", () => {
  assert.equal(resolveAdapter("copilot").id, "copilot");
  assert.equal(resolveAdapter("claude-code").id, "claude-code");
  assert.equal(resolveAdapter("codex").id, "codex");
  assert.throws(() => resolveAdapter("nope"), /Unsupported harness/);
});

test("archive negatives: checksum, truncation, corruption, traversal and links fail closed", () => {
  const good = Buffer.concat([
    tarEntry("repo/skills/demo/SKILL.md", Buffer.from("x\n")),
    Buffer.alloc(1024),
  ]);
  assert.ok(extractToolkitArchive(good).size > 0);

  const badChecksum = Buffer.from(good);
  badChecksum[0] = badChecksum[0] ^ 0xff;
  assert.throws(() => extractToolkitArchive(badChecksum), /checksum/i);

  assert.throws(() => extractToolkitArchive(good.subarray(0, 513)));
  assert.throws(() => unpackGithubArchive(Buffer.from("not gzip data")));

  const traversal = Buffer.concat([
    tarEntry("repo/skills/../../evil.md", Buffer.from("x")),
    Buffer.alloc(1024),
  ]);
  assert.throws(() => extractToolkitArchive(traversal));

  const link = Buffer.concat([
    tarEntry("repo/skills/demo/SKILL.md", Buffer.alloc(0), "2"),
    Buffer.alloc(1024),
  ]);
  assert.throws(() => extractToolkitArchive(link));

  const noEndMarker = tarEntry("repo/skills/demo/SKILL.md", Buffer.from("x\n"));
  assert.throws(
    () => extractToolkitArchive(noEndMarker),
    /Missing GitHub archive end marker/,
  );
});

test("remote acquisition bounds stalled fetches and stalled response bodies", async () => {
  const neverFetch = (() =>
    new Promise<Response>(() => undefined)) as typeof fetch;
  await assert.rejects(
    remoteSource("owner/repo", "main", neverFetch, 5),
    /timed out after 5 ms/,
  );

  const stalledBody = new Response(
    new ReadableStream<Uint8Array>({
      pull() {},
    }),
    { status: 200 },
  );
  await assert.rejects(
    remoteSource("owner/repo", "main", () => Promise.resolve(stalledBody), 5),
    /timed out after 5 ms/,
  );
});
