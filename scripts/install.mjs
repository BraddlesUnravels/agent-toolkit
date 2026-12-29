import { createHash, randomUUID } from "node:crypto";
import {
  link,
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  rmdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const SOURCE = fileURLToPath(new URL("..", import.meta.url));
const DEFAULT_GITHUB = "BraddlesUnravels/agent-toolkit";
const DEFAULT_REF = "main";

const AGENTS = ["coordinator", "independent-reviewer", "appsec-engineer"];

const SKILLS = [
  "architecture-readiness",
  "engineering-investigation",
  "database-change",
  "ssr-response-verification",
  "repository-scaffolding",
  "azure-infrastructure",
];

const MANIFEST = ".agent-toolkit/manifest.json";
const SHA256 = /^[a-f0-9]{64}$/;
const SHA1 = /^[a-f0-9]{40}$/;

const help = `Usage:
  node install.mjs install --scope user|project [--repo ABSOLUTE_PATH] [--dry-run]
  node install.mjs install --scope user|project [--repo ABSOLUTE_PATH] [--github OWNER/REPO] [--ref TAG_OR_SHA] [--dry-run]
  node install.mjs status|verify|uninstall --scope user|project [--repo ABSOLUTE_PATH] [--dry-run for uninstall]

A complete local checkout is used when present; otherwise files are fetched from
BraddlesUnravels/agent-toolkit@main. Override with --github and/or --ref.
GITHUB_TOKEN is optional for private repositories or higher API limits.`;

function parseArgs(argv) {
  const [command, ...args] = argv;

  if (command === "help" || command === "--help" || !command) {
    return { command: "help" };
  }

  if (!["install", "status", "verify", "uninstall"].includes(command)) {
    throw Error(help);
  }

  const options = { command, dryRun: false };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (["--scope", "--repo", "--github", "--ref"].includes(arg)) {
      const value = args[++i];

      if (!value || value.startsWith("--")) {
        throw Error(`Missing value for ${arg}`);
      }

      const key = arg === "--ref" ? "ref" : arg.slice(2);

      if (options[key] !== undefined) {
        throw Error(`Duplicate argument: ${arg}`);
      }

      options[key] = value;
    } else {
      throw Error(`Unknown argument: ${arg}`);
    }
  }

  if (!["user", "project"].includes(options.scope)) {
    throw Error("--scope must be user or project");
  }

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

  if (options.command !== "install" && (options.github || options.ref)) {
    throw Error("--github and --ref only apply to install");
  }

  if (options.github) {
    const [owner, repository] = options.github.split("/");

    if (
      !/^[A-Za-z0-9-]+$/.test(owner ?? "") ||
      !/^[A-Za-z0-9_.-]+$/.test(repository ?? "") ||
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

async function statOrNull(location) {
  try {
    return await lstat(location);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function physicalDirectory(location) {
  let cursor = path.resolve(location);
  const missing = [];

  while (true) {
    try {
      const resolved = await realpath(cursor);

      if (!(await lstat(resolved)).isDirectory()) {
        throw Error(`Not a directory: ${cursor}`);
      }

      return path.join(resolved, ...missing.reverse());
    } catch (error) {
      if (error.code !== "ENOENT") throw error;

      const entry = await statOrNull(cursor);

      if (entry?.isSymbolicLink()) {
        throw Error(`Broken directory symlink: ${cursor}`);
      }

      const parent = path.dirname(cursor);

      if (parent === cursor) {
        throw Error(`Cannot resolve directory: ${location}`);
      }

      missing.push(path.basename(cursor));
      cursor = parent;
    }
  }
}

async function targetRoot(options) {
  if (options.scope === "project") {
    const repo = path.resolve(options.repo);

    if (!(await statOrNull(repo))?.isDirectory()) {
      throw Error(`Repository directory does not exist: ${repo}`);
    }

    return physicalDirectory(path.join(repo, ".github"));
  }

  const home = process.env.COPILOT_HOME || path.join(homedir(), ".copilot");

  if (!path.isAbsolute(home)) {
    throw Error("COPILOT_HOME must be an absolute path");
  }

  return physicalDirectory(home);
}

function managedPath(name) {
  if (
    typeof name !== "string" ||
    !/^(agents|skills|instructions)\//.test(name) ||
    name.includes("\\") ||
    name.includes("\0") ||
    name
      .split("/")
      .some(
        (part) => !part || part === "." || part === ".." || part.includes(":"),
      )
  ) {
    throw Error(`Unsafe file path: ${name}`);
  }

  return name;
}

async function destination(root, relative) {
  if (relative !== MANIFEST) managedPath(relative);

  const full = path.resolve(root, ...relative.split("/"));
  let cursor = path.parse(full).root;

  for (const part of path.relative(cursor, full).split(path.sep)) {
    if (!part) continue;

    cursor = path.join(cursor, part);

    if ((await statOrNull(cursor))?.isSymbolicLink()) {
      throw Error(`Symlink inside destination: ${cursor}`);
    }
  }

  return full;
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function gitBlobSha(bytes) {
  return createHash("sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");
}

function frontmatter(bytes, location) {
  const value = bytes
    .toString("utf8")
    .replace(/^\uFEFF/, "")
    .replace(/^(?:[ \t]*\r?\n)+(?=---\r?\n)/, "");

  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(value);

  if (!match) {
    throw Error(`Missing frontmatter: ${location}`);
  }

  const fields = new Map();

  for (const line of match[1].split(/\r?\n/)) {
    const field = /^([\w-]+):\s*(.*?)\s*$/.exec(line);

    if (field) {
      fields.set(field[1], field[2].replace(/^(['"])(.*)\1$/, "$2"));
    }
  }

  return { bytes: Buffer.from(value), fields };
}

function wantedSource(name) {
  if (name.startsWith("agents/")) {
    return AGENTS.some((id) => name === `agents/${id}.agent.md`);
  }

  if (name.startsWith("skills/")) {
    return SKILLS.some((id) => name.startsWith(`skills/${id}/`));
  }

  return name.startsWith("instructions/") && name.endsWith(".instructions.md");
}

async function readLocalTree(directory, prefix = "") {
  const info = await statOrNull(directory);

  if (!info?.isDirectory() || info.isSymbolicLink()) {
    throw Error(`Missing or unsafe source directory: ${directory}`);
  }

  const results = new Map();

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === ".DS_Store" || entry.name.startsWith("._")) {
      continue;
    }

    const name = path.posix.join(prefix, entry.name);
    const file = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      for (const [key, bytes] of await readLocalTree(file, name)) {
        results.set(key, bytes);
      }
    } else if (entry.isFile()) {
      results.set(name, await readFile(file));
    } else {
      throw Error(`Unsupported source entry: ${file}`);
    }
  }

  return results;
}

async function hasLocalSources() {
  const sources = await Promise.all(
    ["agents", "skills", "instructions"].map((name) =>
      statOrNull(path.join(SOURCE, name)),
    ),
  );

  return sources.every((info) => info?.isDirectory() && !info.isSymbolicLink());
}

async function localSource() {
  const files = new Map();

  for (const dir of ["agents", "skills", "instructions"]) {
    for (const [name, bytes] of await readLocalTree(
      path.join(SOURCE, dir),
      dir,
    )) {
      if (wantedSource(name)) {
        files.set(name, bytes);
      }
    }
  }

  return { files, revision: "local" };
}


function tarText(block, start, length) {
  return block.toString("utf8", start, start + length).split("\0", 1)[0];
}

function paxFields(data) {
  const fields = {};

  for (let at = 0; at < data.length; ) {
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

function archiveFiles(tar) {
  const files = new Map();
  let extended = {};
  let longName;

  for (let at = 0; at + 512 <= tar.length; ) {
    const header = tar.subarray(at, at + 512);
    if (header.every((byte) => byte === 0)) break;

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

    if (type === "x") {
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
          managedPath(relative);

          if (files.has(relative)) {
            throw Error(`Duplicate archive file: ${relative}`);
          }

          files.set(relative, Buffer.from(data));
        }
      }
    }

    at = start + Math.ceil(size / 512) * 512;
  }

  return files;
}

async function remoteSource(repo, ref) {
  const refs =
    /^[0-9a-f]{40}$/.test(ref) || ref.startsWith("refs/")
      ? [ref]
      : [`refs/heads/${ref}`, `refs/tags/${ref}`];

  let response;

  for (const candidate of refs) {
    const archiveRef = candidate.split("/").map(encodeURIComponent).join("/");

    const url = `https://github.com/${repo}/archive/${archiveRef}.tar.gz`;

    response = await fetch(url);

    if (response.ok || response.status !== 404) break;
  }

  if (!response.ok) {
    throw Error(`GitHub archive HTTP ${response.status}`);
  }

  const chunks = [];
  let total = 0;

  for await (const chunk of response.body) {
    total += chunk.byteLength;

    if (total > 20 * 1024 * 1024) {
      throw Error("Compressed archive exceeds 20 MB");
    }

    chunks.push(Buffer.from(chunk));
  }

  const tar = gunzipSync(Buffer.concat(chunks), {
    maxOutputLength: 100 * 1024 * 1024,
  });

  return {
    files: archiveFiles(tar),
    revision: ref,
  };
}


function validateSources(source) {
  const result = new Map();

  for (const id of AGENTS) {
    const name = `agents/${id}.agent.md`;

    if (!source.files.has(name)) {
      throw Error(`Required agent missing: ${name}`);
    }

    const { bytes, fields } = frontmatter(source.files.get(name), name);

    if (
      !fields.get("name") ||
      !fields.get("description") ||
      !["true", "false"].includes(fields.get("disable-model-invocation"))
    ) {
      throw Error(`Invalid agent: ${name}`);
    }

    result.set(name, bytes);
  }

  for (const id of SKILLS) {
    const name = `skills/${id}/SKILL.md`;

    if (!source.files.has(name)) {
      throw Error(`Required skill missing: ${name}`);
    }

    const { fields } = frontmatter(source.files.get(name), name);

    if (fields.get("name") !== id || !fields.get("description")) {
      throw Error(`Invalid skill: ${name}`);
    }

    for (const [file, bytes] of source.files) {
      if (file.startsWith(`skills/${id}/`)) {
        result.set(file, bytes);
      }
    }
  }

  const instructions = [...source.files].filter(([name]) =>
    name.startsWith("instructions/"),
  );

  if (!instructions.length) {
    throw Error("No instruction files found");
  }

  for (const [name, bytes] of instructions) {
    const { bytes: cleaned, fields } = frontmatter(bytes, name);
    const patterns = fields.get("applyTo");

    if (!patterns || patterns.split(",").some((pattern) => !pattern.trim())) {
      throw Error(`Invalid applyTo: ${name}`);
    }

    result.set(name, cleaned);
  }

  return result;
}

async function installedHash(root, name) {
  const file = await destination(root, name);
  const info = await statOrNull(file);

  if (!info) return null;

  if (!info.isFile()) {
    throw Error(`Not a file: ${file}`);
  }

  return sha256(await readFile(file));
}

async function readManifest(root) {
  const file = await destination(root, MANIFEST);

  if (!(await statOrNull(file))) {
    return { version: 1, files: {}, pending: null };
  }

  const value = JSON.parse(await readFile(file, "utf8"));

  if (
    value.version !== 1 ||
    !value.files ||
    typeof value.files !== "object" ||
    Array.isArray(value.files)
  ) {
    throw Error("Invalid ownership manifest");
  }

  for (const [name, digest] of Object.entries(value.files)) {
    managedPath(name);

    if (!SHA256.test(digest)) {
      throw Error(`Invalid manifest hash: ${name}`);
    }
  }

  if (value.pending) {
    managedPath(value.pending.path);

    if (
      !["write", "delete"].includes(value.pending.action) ||
      (value.pending.before !== null && !SHA256.test(value.pending.before)) ||
      (value.pending.after !== null && !SHA256.test(value.pending.after))
    ) {
      throw Error("Invalid pending operation");
    }
  }

  return {
    version: 1,
    files: value.files,
    pending: value.pending ?? null,
  };
}

async function atomicWrite(file, bytes) {
  await mkdir(path.dirname(file), { recursive: true });

  const temp = path.join(
    path.dirname(file),
    `.${path.basename(file)}.${randomUUID()}.tmp`,
  );

  try {
    await writeFile(temp, bytes, {
      flag: "wx",
      mode: 0o600,
    });

    await rename(temp, file);
  } finally {
    if (await statOrNull(temp)) {
      await unlink(temp);
    }
  }
}

async function saveManifest(root, manifest) {
  await atomicWrite(
    await destination(root, MANIFEST),
    Buffer.from(JSON.stringify(manifest, null, 2) + "\n"),
  );
}

async function resume(root, manifest) {
  const { pending } = manifest;
  if (!pending) return;

  const found = await installedHash(root, pending.path);

  if (found === pending.after) {
    if (pending.after === null) {
      delete manifest.files[pending.path];
    } else {
      manifest.files[pending.path] = pending.after;
    }
  } else if (found !== pending.before) {
    throw Error(`Interrupted operation conflict: ${pending.path}`);
  }

  manifest.pending = null;
  await saveManifest(root, manifest);
}

async function installPlan(root, manifest, sources) {
  const actions = [];
  const conflicts = [];

  for (const [name, bytes] of sources) {
    const before = await installedHash(root, name);
    const owned = manifest.files[name] ?? null;
    const after = sha256(bytes);

    if (owned && before !== owned && before !== null) {
      conflicts.push(`${name}: modified since installation`);
    } else if (!owned && before !== null) {
      conflicts.push(`${name}: existing unmanaged file`);
    } else if (before !== after) {
      actions.push({
        action: "write",
        path: name,
        before,
        after,
        bytes,
      });
    }
  }

  for (const [name, owned] of Object.entries(manifest.files)) {
    if (sources.has(name)) continue;

    const before = await installedHash(root, name);

    if (before !== null && before !== owned) {
      conflicts.push(`${name}: modified; cannot remove`);
    } else {
      actions.push({
        action: "delete",
        path: name,
        before,
        after: null,
      });
    }
  }

  return { actions, conflicts };
}

async function uninstallPlan(root, manifest) {
  const actions = [];
  const conflicts = [];

  for (const [name, digest] of Object.entries(manifest.files)) {
    const before = await installedHash(root, name);

    if (before !== null && before !== digest) {
      conflicts.push(`${name}: modified since installation`);
    } else {
      actions.push({
        action: "delete",
        path: name,
        before,
        after: null,
      });
    }
  }

  return { actions, conflicts };
}

async function applyPlan(root, manifest, plan) {
  for (const item of plan.actions) {
    const target = await destination(root, item.path);

    if ((await installedHash(root, item.path)) !== item.before) {
      throw Error(`Destination changed: ${item.path}`);
    }

    manifest.pending = {
      action: item.action,
      path: item.path,
      before: item.before,
      after: item.after,
    };

    await saveManifest(root, manifest);

    if (item.action === "delete") {
      if (item.before !== null) {
        await unlink(target);
      }

      delete manifest.files[item.path];
    } else {
      await mkdir(path.dirname(target), { recursive: true });

      if (item.before === null) {
        const temp = path.join(
          path.dirname(target),
          `.${path.basename(target)}.${randomUUID()}.tmp`,
        );

        try {
          await writeFile(temp, item.bytes, {
            flag: "wx",
            mode: 0o600,
          });

          // Never replace an existing unmanaged destination.
          await link(temp, target);
        } finally {
          if (await statOrNull(temp)) {
            await unlink(temp);
          }
        }
      } else {
        await atomicWrite(target, item.bytes);
      }

      manifest.files[item.path] = item.after;
    }

    manifest.pending = null;
    await saveManifest(root, manifest);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.command === "help") {
    console.log(help);
    return;
  }

  const root = await targetRoot(options);
  const manifest = await readManifest(root);

  if (options.command === "status" || options.command === "verify") {
    let ok = !manifest.pending && Object.keys(manifest.files).length > 0;

    console.log(`Target: ${root}`);

    if (manifest.pending) {
      console.log(`PENDING ${manifest.pending.path}`);
    }

    for (const [name, digest] of Object.entries(manifest.files)) {
      const current = await installedHash(root, name);

      const state =
        current === digest ? "OK" : current === null ? "MISSING" : "MODIFIED";

      console.log(`${state.padEnd(8)} ${name}`);

      if (state !== "OK") ok = false;
    }

    if (options.command === "verify" && !ok) {
      process.exitCode = 1;
    }

    return;
  }

  if (manifest.pending) {
    if (options.dryRun) {
      throw Error("Pending operation; rerun without --dry-run to reconcile");
    }

    await resume(root, manifest);
  }

  let plan;

  if (options.command === "install") {
    const useRemote =
      Boolean(options.github || options.ref) || !(await hasLocalSources());

    const repository = options.github ?? DEFAULT_GITHUB;
    const ref = options.ref ?? DEFAULT_REF;

    const source = useRemote
      ? await remoteSource(repository, ref)
      : await localSource();

    const files = validateSources(source);

    console.log(
      `Source: ${useRemote ? `${repository}@${source.revision}` : SOURCE}`,
    );

    plan = await installPlan(root, manifest, files);
  } else {
    plan = await uninstallPlan(root, manifest);
  }

  console.log(`Target: ${root}`);

  for (const item of plan.actions) {
    console.log(
      `${
        item.action === "delete" ? "REMOVE" : item.before ? "UPDATE" : "CREATE"
      } ${item.path}`,
    );
  }

  for (const conflict of plan.conflicts) {
    console.error(`CONFLICT ${conflict}`);
  }

  console.log(
    `${plan.actions.length} change(s), ` +
      `${plan.conflicts.length} conflict(s)`,
  );

  if (plan.conflicts.length) {
    process.exitCode = 1;
    return;
  }

  if (options.dryRun) return;

  await applyPlan(root, manifest, plan);

  if (options.command === "uninstall" && !Object.keys(manifest.files).length) {
    await unlink(await destination(root, MANIFEST));

    try {
      await rmdir(path.join(root, ".agent-toolkit"));
    } catch (error) {
      if (!["ENOENT", "ENOTEMPTY"].includes(error.code)) {
        throw error;
      }
    }
  }

  console.log(
    `${options.command} complete ` +
      "(filesystem checks only; validate Copilot discovery separately).",
  );
}

main().catch((error) => {
  console.error(`ERROR: ${error.message}`);
  process.exitCode = 1;
});
