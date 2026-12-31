import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

import { withTemporaryRoot } from "./helpers";

const ROOT = path.resolve(import.meta.dirname, "..");
const ARTIFACT = path.join(ROOT, "scripts/install.mjs");

test("the generated installer is a single file with only node: imports", async () => {
  const text = await readFile(ARTIFACT, "utf8");
  const specifiers = [...text.matchAll(/^\s*import[^"']*["']([^"']+)["']/gm)];

  assert.match(text, /GENERATED FILE/);
  assert.ok(specifiers.length > 0);
  for (const [, specifier] of specifiers) {
    assert.match(specifier, /^node:/, `unexpected import ${specifier}`);
  }
});

test("the generated installer runs from an isolated directory without node_modules or sources", async () => {
  await withTemporaryRoot("agent-toolkit-artifact-", async (root) => {
    const isolated = path.join(root, "isolated");
    const target = path.join(root, "target");
    await mkdir(isolated);
    await mkdir(target);
    await copyFile(ARTIFACT, path.join(isolated, "install.mjs"));

    const result = spawnSync(
      process.execPath,
      [path.join(isolated, "install.mjs"), "--help"],
      { cwd: isolated, encoding: "utf8", env: { ...process.env, HOME: root } },
    );

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^agent-toolkit installer 0\.5\.0\n/m);
    const version = spawnSync(
      process.execPath,
      [path.join(isolated, "install.mjs"), "--version"],
      { cwd: isolated, encoding: "utf8", env: { ...process.env, HOME: root } },
    );
    assert.equal(version.status, 0, version.stderr);
    assert.equal(version.stdout, "0.5.0\n");
    assert.deepEqual(await readdir(isolated), ["install.mjs"]);
  });
});

test("the generated installer rebuilds byte-identically", () => {
  const result = spawnSync("npm", ["run", "--silent", "build:check"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test("the generated installer preserves its historical module exports", async () => {
  const module = (await import(pathToFileURL(ARTIFACT).href)) as Record<
    string,
    unknown
  >;
  assert.deepEqual(
    Object.keys(module).sort(),
    [
      "assertCompatibilityPolicy",
      "compileToolkit",
      "compileToolkitDirectory",
      "executeLifecycle",
      "extractToolkitArchive",
      "matchesToolkitGlob",
      "render",
      "renderCopilot",
      "validateRenderResult",
    ].sort(),
  );
});
