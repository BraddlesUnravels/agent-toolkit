import type { CanonicalSource, CliOptions } from "../contracts/types";
import { hasLocalSources, localSource } from "../source/local";
import { remoteSource } from "../source/remote";

export const DEFAULT_GITHUB = "BraddlesUnravels/agent-toolkit";
export const DEFAULT_REF = "main";

/**
 * Use a complete local checkout unless a GitHub source was requested or the
 * checkout is absent (for example a downloaded standalone installer).

 */
export async function acquireSource(
  options: Pick<CliOptions, "github" | "ref">,
  {
    sourceRoot,
    fetchImpl,
  }: { sourceRoot: string; fetchImpl?: typeof fetch | undefined },
): Promise<{ source: CanonicalSource; description: string }> {
  const remote =
    Boolean(options.github || options.ref) ||
    !(await hasLocalSources(sourceRoot));

  if (!remote) {
    return { source: await localSource(sourceRoot), description: sourceRoot };
  }

  const repository = options.github ?? DEFAULT_GITHUB;
  const ref = options.ref ?? DEFAULT_REF;
  const source = await remoteSource(repository, ref, fetchImpl);

  return { source, description: `${repository}@${source.revision}` };
}
