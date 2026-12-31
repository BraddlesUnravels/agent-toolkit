import { validateRelativeResource } from "../compiler/validate";
import { wantedSource } from "../compiler/constants";

export function tarText(block: Buffer, start: number, length: number): string {
  return block.toString("utf8", start, start + length).split("\0", 1)[0] ?? "";
}

export function paxFields(data: Buffer): Record<string, string> {
  const fields: Record<string, string> = {};

  for (let at = 0; at < data.length;) {
    const space = data.indexOf(32, at);
    const length = Number(data.toString("ascii", at, space));

    if (
      space < at ||
      !Number.isSafeInteger(length) ||
      length < 5 ||
      at + length > data.length
    ) {
      throw Error("Invalid PAX archive entry");
    }

    const record = data.toString("utf8", space + 1, at + length - 1);
    const equal = record.indexOf("=");

    if (equal > 0) {
      fields[record.slice(0, equal)] = record.slice(equal + 1);
    }

    at += length;
  }

  return fields;
}

export function readArchiveCommit(tar: Buffer): string | null {
  if (tar.length < 512) return null;

  const header = tar.subarray(0, 512);
  if (String.fromCharCode(header[156]) !== "g") return null;

  const rawSize = tarText(header, 124, 12).trim();
  if (!/^[0-7]+$/.test(rawSize)) return null;

  const size = Number.parseInt(rawSize, 8);
  const end = 512 + size;
  if (!Number.isSafeInteger(size) || end > tar.length) return null;

  try {
    const commit = paxFields(tar.subarray(512, end)).comment;
    return /^[0-9a-f]{40}$/.test(commit) ? commit : null;
  } catch {
    return null;
  }
}

function assertHeaderChecksum(header: Buffer) {
  const stored = tarText(header, 148, 8).trim();

  if (!/^[0-7]+$/.test(stored)) throw Error("Invalid tar header checksum");

  let sum = 0;
  for (let index = 0; index < 512; index++) {
    sum += index >= 148 && index < 156 ? 32 : header[index];
  }

  if (sum !== Number.parseInt(stored, 8)) {
    throw Error("Tar header checksum mismatch");
  }
}

export function extractToolkitArchive(tar: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  let extended: Partial<Record<string, string>> = {};
  let longName: string | undefined;
  let foundEnd = false;

  for (let at = 0; at + 512 <= tar.length;) {
    const header = tar.subarray(at, at + 512);
    if (header.every((byte) => byte === 0)) {
      const end = tar.subarray(at, at + 1024);
      if (end.length < 1024 || !end.every((byte) => byte === 0)) {
        throw Error("Truncated GitHub archive end marker");
      }
      foundEnd = true;
      break;
    }

    assertHeaderChecksum(header);

    const rawSize = tarText(header, 124, 12).trim();

    if (!/^[0-7]+$/.test(rawSize)) {
      throw Error("Invalid tar file size");
    }

    const size = Number.parseInt(rawSize, 8);
    if (!Number.isSafeInteger(size)) {
      throw Error("Archive file too large");
    }

    const start = at + 512;
    const end = start + size;

    if (end > tar.length) {
      throw Error("Truncated GitHub archive");
    }

    const type = String.fromCharCode(header[156]);
    const data = tar.subarray(start, end);
    const prefix = tarText(header, 345, 155);

    const originalName = `${prefix ? `${prefix}/` : ""}${tarText(header, 0, 100)}`;

    if (type === "g") {
      // GitHub's global PAX header carries archive metadata, not a file.
    } else if (type === "x") {
      extended = paxFields(data);
    } else if (type === "L") {
      longName = data.toString("utf8").replace(/\0.*$/s, "").trimEnd();
    } else {
      const archivedName = extended.path ?? longName ?? originalName;

      extended = {};
      longName = undefined;

      if (type === "0" || type === "\0") {
        // GitHub archives contain one repository root directory.
        const separator = archivedName.indexOf("/");

        if (separator < 0) {
          throw Error("Unexpected GitHub archive layout");
        }

        const relative = archivedName.slice(separator + 1);

        if (wantedSource(relative)) {
          validateRelativeResource(relative, "archive");

          if (files.has(relative)) {
            throw Error(`Duplicate archive file: ${relative}`);
          }

          files.set(relative, Buffer.from(data));
        }
      } else if (type !== "5") {
        const separator = archivedName.indexOf("/");
        const relative = separator < 0 ? "" : archivedName.slice(separator + 1);

        if (wantedSource(relative)) {
          throw Error(`Unsupported canonical archive entry: ${relative}`);
        }
      }
    }

    at = start + Math.ceil(size / 512) * 512;
  }

  if (!foundEnd) throw Error("Missing GitHub archive end marker");

  return files;
}
