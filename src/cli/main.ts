import { homedir } from "node:os";

import { emptyRenderResult, resolveAdapter } from "../adapters/index";
import { acquireSource } from "../app/acquire";
import { renderSource } from "../app/prepare";
import { executeLifecycle } from "../lifecycle/execute";
import type { ManifestSource } from "../contracts/types";
import { INSTALLER_VERSION } from "../version";
import { help, parseArgs } from "./args";
import { presentReport } from "./report";
import { resolveTargetRoots } from "./target-root";

/**
 * Run the installer CLI. All process-level inputs and outputs are injected so
 * the command flow can be tested without spawning a process.
 * Resolves with the process exit code.
 */
export interface CliEnvironment {
  sourceRoot: string;
  installerPath?: string;
  env?: Record<string, string | undefined>;
  homeDirectory?: string;
  fetchImpl?: typeof fetch;
  log?: (line: string) => void;
  error?: (line: string) => void;
}

export async function runCli(
  argv: string[],
  environment: CliEnvironment,
): Promise<number> {
  const {
    sourceRoot,
    installerPath,
    env = process.env,
    homeDirectory = homedir(),
    fetchImpl,
    log = console.log,
    error = console.error,
  } = environment;
  const options = parseArgs(argv);

  if (options.command === "help") {
    log(help);
    return 0;
  }
  if (options.command === "version") {
    log(INSTALLER_VERSION);
    return 0;
  }

  const adapter = resolveAdapter(options.harness);
  const targetLocations = await resolveTargetRoots(adapter, options, {
    env,
    homeDirectory,
  });
  let rendered = emptyRenderResult(adapter.id, targetLocations);
  let provenance: ManifestSource | undefined;

  if (options.command === "install") {
    const acquired = await acquireSource(options, {
      sourceRoot,
      installerPath,
      fetchImpl,
      log,
    });

    rendered = renderSource(acquired.source, {
      harness: adapter.id,
      targetLocations,
    });
    provenance = acquired.provenance;
    for (const diagnostic of rendered.diagnostics ?? []) {
      error(`DIAGNOSTIC ${diagnostic}`);
    }
    log(`Source: ${acquired.description}`);
  }

  const report = await executeLifecycle(options.command, rendered, {
    dryRun: options.dryRun,
    acceptDegraded: options.acceptDegraded,
    provenance,
  });
  const { out, err, exitCode } = presentReport(options, report);

  for (const line of out) log(line);
  for (const line of err) error(line);

  return exitCode;
}
