import { gunzipSync } from "node:zlib";

import type { CanonicalSource } from "../contracts/types";
import { extractToolkitArchive, readArchiveCommit } from "./archive";

export const MAX_COMPRESSED_BYTES = 20 * 1024 * 1024;
export const MAX_TAR_BYTES = 100 * 1024 * 1024;
export const REMOTE_TIMEOUT_MS = 30_000;

function normalizedRef(ref: string) {
  return /^[0-9a-fA-F]{40}$/.test(ref) ? ref.toLowerCase() : ref;
}

function archiveRefs(ref: string) {
  return /^[0-9a-f]{40}$/.test(ref) || ref.startsWith("refs/")
    ? [ref]
    : [`refs/heads/${ref}`, `refs/tags/${ref}`];
}

async function fetchArchive(
  repo: string,
  ref: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal,
): Promise<Buffer> {
  let response: Response | undefined;

  for (const candidate of archiveRefs(ref)) {
    const archiveRef = candidate.split("/").map(encodeURIComponent).join("/");
    const url = `https://github.com/${repo}/archive/${archiveRef}.tar.gz`;

    response = await fetchImpl(url, { signal });

    if (response.ok || response.status !== 404) break;
  }

  if (!response?.ok) {
    if (response?.status === 404 && /^[0-9a-fA-F]{7,39}$/.test(ref)) {
      throw Error(
        `GitHub ref "${ref}" was not found. Abbreviated commit SHAs are not supported; pass the full 40-character SHA.`,
      );
    }
    throw Error(`GitHub archive HTTP ${response?.status}`);
  }
  if (response.body === null)
    throw Error("GitHub archive response had no body");

  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    total += chunk.byteLength;

    if (total > MAX_COMPRESSED_BYTES) {
      throw Error("Compressed archive exceeds 20 MB");
    }

    chunks.push(Buffer.from(chunk));
  }

  return Buffer.concat(chunks);
}

function inflateGithubArchive(compressed: Buffer) {
  return gunzipSync(compressed, { maxOutputLength: MAX_TAR_BYTES });
}

/**
 * Inflate and parse a repository archive as data. gzip integrity (CRC-32 and
 * length) is enforced by zlib; the decompressed size is bounded.
 */
export function unpackGithubArchive(compressed: Buffer): Map<string, Buffer> {
  return extractToolkitArchive(inflateGithubArchive(compressed));
}

/** `repo` is OWNER/REPO. */
export async function remoteSource(
  repo: string,
  ref: string,
  fetchImpl: typeof fetch = globalThis.fetch,
  timeoutMs = REMOTE_TIMEOUT_MS,
): Promise<CanonicalSource> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const revision = normalizedRef(ref);

  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(Error(`Remote archive request timed out after ${timeoutMs} ms`));
    }, timeoutMs);
  });

  let compressed: Buffer;
  try {
    compressed = await Promise.race([
      fetchArchive(repo, revision, fetchImpl, controller.signal),
      deadline,
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }

  const tar = inflateGithubArchive(compressed);
  return {
    files: extractToolkitArchive(tar),
    revision,
    commit: /^[0-9a-f]{40}$/.test(revision) ? revision : readArchiveCommit(tar),
  };
}
