import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export function digest(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

export async function exists(location: string) {
  try {
    await lstat(location);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export async function withTemporaryRoot(
  prefix: string,
  action: (root: string) => Promise<void>,
) {
  const root = await mkdtemp(path.join(os.tmpdir(), prefix));
  try {
    await action(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

export async function readManifest(root: string) {
  return JSON.parse(
    await readFile(path.join(root, ".agent-toolkit/manifest.json"), "utf8"),
  ) as { files: Record<string, string>; pending: unknown; source?: unknown };
}

export async function writeToolkitCheckoutMarker(root: string) {
  await mkdir(path.join(root, "src"), { recursive: true });
  await mkdir(path.join(root, "scripts"), { recursive: true });
  await writeFile(
    path.join(root, "package.json"),
    JSON.stringify({ name: "agent-toolkit" }),
  );
  await writeFile(path.join(root, "src/main.ts"), "export {};\n");
}

export function tarEntry(name: string, bytes: Buffer, type = "0"): Buffer {
  const header = Buffer.alloc(512);
  header.write(name, 0, 100, "utf8");
  header.write("0000644\0", 100, 8, "ascii");
  header.write("0000000\0", 108, 8, "ascii");
  header.write("0000000\0", 116, 8, "ascii");
  header.write(
    bytes.length.toString(8).padStart(11, "0") + "\0",
    124,
    12,
    "ascii",
  );
  header.write("00000000000\0", 136, 12, "ascii");
  header.fill(32, 148, 156);
  header.write(type, 156, 1, "ascii");
  header.write("ustar\0", 257, 6, "ascii");
  header.write("00", 263, 2, "ascii");
  const checksum = [...header].reduce((sum, byte) => sum + byte, 0);
  header.write(checksum.toString(8).padStart(6, "0") + "\0 ", 148, 8, "ascii");

  return Buffer.concat([
    header,
    bytes,
    Buffer.alloc((512 - (bytes.length % 512)) % 512),
  ]);
}

export function at<K, V>(map: ReadonlyMap<K, V>, key: K): V {
  const value = map.get(key);
  if (value === undefined) throw Error(`Missing fixture entry: ${String(key)}`);
  return value;
}
