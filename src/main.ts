import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { runCli } from "./cli/main";

export { render } from "./adapters/index";
export { renderCopilot } from "./adapters/copilot/index";
export { compileToolkitDirectory } from "./app/prepare";
export { compileToolkit } from "./compiler/compile";
export { matchesToolkitGlob } from "./compiler/glob";
export { validateRenderResult } from "./contracts/render-result";
export { executeLifecycle } from "./lifecycle/execute";
export { assertCompatibilityPolicy } from "./policy/compatibility";
export { extractToolkitArchive } from "./source/archive";

// Both src/main.js and the bundled scripts/install.mjs sit one directory below
// the repository root that holds the canonical sources.
const SOURCE_ROOT = fileURLToPath(new URL("..", import.meta.url));

async function isInvokedDirectly() {
  if (!process.argv[1]) return false;

  try {
    return (
      (await realpath(process.argv[1])) ===
      (await realpath(fileURLToPath(import.meta.url)))
    );
  } catch {
    return false;
  }
}

if (await isInvokedDirectly()) {
  try {
    process.exitCode = await runCli(process.argv.slice(2), {
      sourceRoot: SOURCE_ROOT,
      installerPath: fileURLToPath(import.meta.url),
    });
  } catch (cause) {
    console.error(
      `ERROR: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
    process.exitCode = 1;
  }
}
