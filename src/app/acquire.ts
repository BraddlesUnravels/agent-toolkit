import type {
  CanonicalSource,
  CliOptions,
  ManifestSource,
} from "../contracts/types";
import {
  hasLocalSources,
  isToolkitCheckout,
  localSource,
} from "../source/local";
import { remoteSource } from "../source/remote";
import { INSTALLER_VERSION } from "../version";

export const DEFAULT_GITHUB = "BraddlesUnravels/agent-toolkit";
export const DEFAULT_REF = "main";

interface AcquisitionEnvironment {
  sourceRoot: string;
  installerPath?: string;
  fetchImpl?: typeof fetch | undefined;
  log?: ((line: string) => void) | undefined;
}

interface AcquiredSource {
  source: CanonicalSource;
  description: string;
  provenance: ManifestSource;
}

/**
 * Use a complete local checkout unless a GitHub source was requested or the
 * checkout is absent (for example a downloaded standalone installer).
 */
export async function acquireSource(
  options: Pick<CliOptions, "github" | "ref">,
  { sourceRoot, installerPath, fetchImpl, log }: AcquisitionEnvironment,
): Promise<AcquiredSource> {
  const explicitlyRemote = Boolean(options.github || options.ref);
  const canonicalDirectories =
    !explicitlyRemote && (await hasLocalSources(sourceRoot));
  const trustedCheckout =
    canonicalDirectories &&
    (await isToolkitCheckout(sourceRoot, installerPath));

  if (trustedCheckout) {
    return {
      source: await localSource(sourceRoot),
      description: sourceRoot,
      provenance: {
        kind: "local",
        commit: null,
        installer: INSTALLER_VERSION,
      },
    };
  }

  const repository = options.github ?? DEFAULT_GITHUB;
  const ref = options.ref ?? DEFAULT_REF;
  if (canonicalDirectories && log)
    log(
      `NOTE: Ignoring canonical-looking directories at ${sourceRoot}: not an agent-toolkit checkout. Using ${repository}@${ref}.`,
    );

  const source = await remoteSource(repository, ref, fetchImpl);
  const commit = source.commit ?? null;

  return {
    source,
    description: `${repository}@${source.revision} (commit ${commit ?? "unknown"})`,
    provenance: {
      kind: "github",
      repository,
      ref: source.revision,
      commit,
      installer: INSTALLER_VERSION,
    },
  };
}
