import path from "node:path";

import type { CliOptions, LifecycleCommand } from "../contracts/types";
import { INSTALLER_VERSION } from "../version";

export const help = `agent-toolkit installer ${INSTALLER_VERSION}

Usage:
  node install.mjs --version
  node install.mjs install --scope user|project [--harness copilot|claude-code|codex] [--repo ABSOLUTE_PATH] [--dry-run] [--accept-degraded]
  node install.mjs install --scope user|project [--harness copilot|claude-code|codex] [--repo ABSOLUTE_PATH] [--github OWNER/REPO] [--ref BRANCH_TAG_OR_FULL_SHA] [--dry-run] [--accept-degraded]
  node install.mjs status|verify|uninstall --scope user|project [--harness copilot|claude-code|codex] [--repo ABSOLUTE_PATH] [--dry-run for uninstall]

A complete local checkout is used when present; otherwise files are fetched from
BraddlesUnravels/agent-toolkit@main. Override with --github and/or --ref.
Implemented harnesses are copilot, claude-code and codex; --harness defaults
to copilot. Codex standards require explicit --accept-degraded because their
references are not natively path-activated. Private repositories are not
supported.`;

export type ParsedArgs =
  { command: "help" } | { command: "version" } | CliOptions;

const COMMANDS = ["install", "status", "verify", "uninstall"];
const VALUE_FLAGS = ["--scope", "--repo", "--github", "--ref", "--harness"];

export function parseArgs(argv: string[]): ParsedArgs {
  const [command, ...args] = argv;

  if (command === "help" || command === "--help" || !command) {
    return { command: "help" };
  }

  if (command === "--version") {
    if (args.length) throw Error(`Unknown argument: ${args[0]}`);
    return { command: "version" };
  }

  if (!COMMANDS.includes(command)) {
    throw Error(help);
  }

  const values: Partial<Record<string, string>> = {};
  let dryRun = false;
  let acceptDegraded = false;
  const supplied = new Set<string>();

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (supplied.has(arg)) {
      throw Error(`Duplicate argument: ${arg}`);
    }
    supplied.add(arg);

    if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--accept-degraded") {
      acceptDegraded = true;
    } else if (VALUE_FLAGS.includes(arg)) {
      const value = args[++i];

      if (!value || value.startsWith("--")) {
        throw Error(`Missing value for ${arg}`);
      }

      values[arg.slice(2)] = value;
    } else {
      throw Error(`Unknown argument: ${arg}`);
    }
  }

  const { scope, repo, github, ref } = values;

  if (scope !== "user" && scope !== "project") {
    throw Error("--scope must be user or project");
  }

  const options: CliOptions = {
    command: command as LifecycleCommand,
    dryRun,
    harness: values.harness ?? "copilot",
    acceptDegraded,
    scope,
    repo,
    github,
    ref,
  };

  if (options.scope === "project" && !options.repo) {
    throw Error("--repo is required for project scope");
  }

  if (options.repo && !path.isAbsolute(options.repo)) {
    throw Error("--repo must be an absolute path");
  }

  if (options.scope === "user" && options.repo) {
    throw Error("--repo only applies to project scope");
  }

  if (options.dryRun && !["install", "uninstall"].includes(command)) {
    throw Error("--dry-run only applies to install/uninstall");
  }

  if (options.acceptDegraded && command !== "install") {
    throw Error("--accept-degraded only applies to install");
  }

  if (options.command !== "install" && (options.github || options.ref)) {
    throw Error("--github and --ref only apply to install");
  }

  if (options.github) {
    const [owner, repository] = options.github.split("/");

    if (
      !/^[A-Za-z0-9-]+$/.test(owner) ||
      !/^[A-Za-z0-9_.-]+$/.test(repository) ||
      repository === "." ||
      repository === ".."
    ) {
      throw Error("--github must be OWNER/REPO");
    }
  }

  if (
    options.ref &&
    (!/^[\w./-]+$/.test(options.ref) || options.ref.includes(".."))
  ) {
    throw Error("Invalid Git ref");
  }

  return options;
}
