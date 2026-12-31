# Installation

Install the [Agent Toolkit](../README.md) for GitHub Copilot CLI, Claude Code
or OpenAI Codex. The installer is a single Node.js script. It supports all
three harnesses at user and project scope, previews, repeatable updates and
managed removal. Copilot is the default; a Codex standards install requires
`--accept-degraded`.

## Requirements

- **Node.js 24 LTS or newer** to run the installer.
- The selected **Copilot CLI, Claude Code or Codex CLI** to use the installed
  components. The installer does not install or authenticate those CLIs.
- A network connection for standalone remote installation, or a complete local
  toolkit checkout.

No npm dependencies, Git clone, GitHub Release or manually maintained commit
SHA are required for the public-repository `main` workflow. Review third-party
scripts before executing them.

## Quick start — without cloning the repository

Download the installer from the current `main` branch:

```bash
curl -fsSL https://raw.githubusercontent.com/BraddlesUnravels/agent-toolkit/main/scripts/install.mjs -o install.mjs
```

Preview and run a personal Copilot installation:

```bash
node install.mjs install --scope user --dry-run
node install.mjs install --scope user
```

To pin the installer and toolkit content to v1.0.0, use matching installer and
source refs:

```bash
curl -fsSL https://raw.githubusercontent.com/BraddlesUnravels/agent-toolkit/v1.0.0/scripts/install.mjs -o install.mjs
node install.mjs install --scope user --ref v1.0.0
```

> [!NOTE]
> The pinned URL and ref become available once the v1.0.0 tag is published.

After downloading a pinned installer, compare its checksum with the SHA-256
published in the v1.0.0 release notes:

```bash
shasum -a 256 install.mjs
```

`--harness` defaults to `copilot`. Claude Code and Codex can be selected
explicitly:

```bash
node install.mjs install --scope user --harness claude-code
node install.mjs install --scope user --harness codex --accept-degraded
```

The standalone script retrieves the selected GitHub archive as data. It never
imports or executes repository scripts from that archive.

### Check installer version and help

```bash
node install.mjs --version
node install.mjs --help
```

The verified base artifact printed:

```text
0.5.0
agent-toolkit installer 0.5.0
```

The version identifies the downloaded installer, not the selected source ref.
The help header has the same version and the usage line documents
`--ref BRANCH_TAG_OR_FULL_SHA`.

### Project-scope installation

Use an existing target directory specified by its absolute path:

```bash
node install.mjs install --scope project --repo /absolute/path/to/project --dry-run
node install.mjs install --scope project --repo /absolute/path/to/project
```

The Copilot example installs under `/absolute/path/to/project/.github/`.
Claude Code uses `.claude/`; Codex uses `.codex/` and `.agents/`. The command
does not require the target directory to be a Git repository, but committing
generated files is the consuming project's decision.

### Use a local toolkit checkout

From a genuine toolkit checkout:

```bash
node scripts/install.mjs install --scope user --dry-run
node scripts/install.mjs install --scope user
```

Automatic local mode is allowed only when the installer belongs to a complete
toolkit checkout with the required `package.json`, `src/main.ts` and canonical
source directories. A standalone installer never treats arbitrary nearby
directories as toolkit content. If canonical-looking directories fail the
checkout checks, it prints a note and uses the remote source:

```text
NOTE: Ignoring canonical-looking directories at <directory>: not an agent-toolkit checkout. Using BraddlesUnravels/agent-toolkit@main.
```

A party able to provide a complete fake checkout, including valid markers and
the installer or source code being executed, already controls executable code;
the checkout marker is a trust boundary for accidental or malicious data, not
a substitute for inspecting code before running it.

Supply `--github` or `--ref` to force remote mode.

### Override the remote source

The default is `BraddlesUnravels/agent-toolkit` at `main`. For another public
repository or ref:

```bash
node install.mjs install --scope user --github BraddlesUnravels/agent-toolkit --ref main --dry-run
```

`--github OWNER/REPO` and `--ref BRANCH_TAG_OR_FULL_SHA` are install-only
options. A branch follows its latest pushed state; a tag is useful for
reproducible releases. GitHub commit identifiers must be full, 40-character
SHAs. Abbreviated SHAs are rejected after a missing archive response:

```text
GitHub ref "1f40100" was not found. Abbreviated commit SHAs are not supported; pass the full 40-character SHA.
```

Private repository installation is unsupported. The remote path uses GitHub's
archive URL and does not attach an authentication token.

## What gets installed

The compiler inventory is three agents, 15 standards and six skills. Physical
destinations determine manifest locations.

### Copilot destinations

| Component | User scope | Project scope |
| --- | --- | --- |
| Agents | `<COPILOT_HOME>/agents/*.agent.md` | `<repo>/.github/agents/*.agent.md` |
| Skills | `<COPILOT_HOME>/skills/<name>/SKILL.md` | `<repo>/.github/skills/<name>/SKILL.md` |
| Instructions | `<COPILOT_HOME>/instructions/**/*.instructions.md` | `<repo>/.github/instructions/**/*.instructions.md` |
| Manifest | `<COPILOT_HOME>/.agent-toolkit/manifest.json` | `<repo>/.github/.agent-toolkit/manifest.json` |

`COPILOT_HOME` defaults to `~/.copilot`. Its physical root contains one
manifest.

### Claude Code destinations

| Component | User scope | Project scope |
| --- | --- | --- |
| Agents | `$CLAUDE_CONFIG_DIR/agents/*.md` or `~/.claude/agents/*.md` | `<repo>/.claude/agents/*.md` |
| Skills | `$CLAUDE_CONFIG_DIR/skills/<name>/SKILL.md` or `~/.claude/skills/<name>/SKILL.md` | `<repo>/.claude/skills/<name>/SKILL.md` |
| Rules | `$CLAUDE_CONFIG_DIR/rules/agent-toolkit/**/*.md` or `~/.claude/rules/agent-toolkit/**/*.md` | `<repo>/.claude/rules/agent-toolkit/**/*.md` |
| Manifest | `<physical Claude root>/.agent-toolkit/manifest.json` | `<repo>/.claude/.agent-toolkit/manifest.json` |

`CLAUDE_CONFIG_DIR` must be absolute when explicitly set. Its physical root
contains one manifest.

### Codex destinations

| Component | User scope | Project scope |
| --- | --- | --- |
| Agents | `$CODEX_HOME/agents/*.toml` | `<repo>/.codex/agents/*.toml` |
| Skills | `~/.agents/skills/<name>/SKILL.md` | `<repo>/.agents/skills/<name>/SKILL.md` |
| Standard references | `$CODEX_HOME/agent-toolkit/standards/` | `<repo>/.codex/agent-toolkit/standards/` |
| Index | `$CODEX_HOME/agent-toolkit/INDEX.md` | `<repo>/.codex/agent-toolkit/INDEX.md` |
| Manifests | One in the physical `$CODEX_HOME` root and one in `~/.agents` | One in `<repo>/.codex` and one in `<repo>/.agents` |

`CODEX_HOME` defaults to `~/.codex` and must be absolute when explicitly set.
Codex has two physical roots and therefore two independent ownership
manifests.

The installer resolves symlinks at a target root but rejects symlinks inside
managed destination paths. A broken root symlink is an error.

The installer does not install canonical `AGENT.md` or `STANDARD.md` source
files, `AUTHORING_PRINCIPLES.md`, documentation, or the installer itself. It
does not create or overwrite `copilot-instructions.md`, `CLAUDE.md`,
`AGENTS.md`, `config.toml`, settings, credentials, MCP servers, hooks,
permissions or sessions.

### Codex acknowledgement and activation

Codex's agent and skill destinations are native. Its standard files are
inactive references because Codex has no equivalent of Copilot's `applyTo` or
Claude Code's `paths`. Install with explicit acknowledgement:

```bash
node install.mjs install --scope user --harness codex --accept-degraded
```

Read the generated index and copy only selected standard bodies into an
`AGENTS.md` you control. Check the directory scope carefully: an `AGENTS.md`
applies by directory chain, not by filename glob. Remove manually copied text
when uninstalling or changing scope.

## Inspect, update, verify and uninstall

All lifecycle commands use the same `--scope` and, for project scope, `--repo`.

| Operation | Example |
| --- | --- |
| Preview install or update | `node install.mjs install --scope user --dry-run` |
| Install or update | `node install.mjs install --scope user` |
| Explicit Copilot selection | `node install.mjs install --scope user --harness copilot` |
| Explicit Codex selection | `node install.mjs install --scope user --harness codex --accept-degraded` |
| Report managed-file status | `node install.mjs status --scope user` |
| Check managed-file integrity | `node install.mjs verify --scope user` |
| Preview removal | `node install.mjs uninstall --scope user --dry-run` |
| Remove owned files | `node install.mjs uninstall --scope user` |
| Print CLI usage | `node install.mjs --help` |

Installation is idempotent. In a verified disposable root, an unchanged second
install printed:

```text
0 change(s), 0 conflict(s)
install complete (filesystem checks only; validate copilot discovery separately).
```

An install and later `status` report the recorded source:

```text
Source: local checkout, installer 0.5.0
```

A GitHub source reports its repository, requested ref, resolved 40-character
archive commit and installer version:

```text
Source: <owner>/<repo>@<ref> (commit <40-character-sha>), installer <version>
```

An empty target reports the absence explicitly:

```text
No toolkit installation recorded
```

`status` exits successfully with that diagnostic. `verify` also fails:

```text
Verify failed: no installation recorded
```

Missing or modified managed files and a pending operation produce a
`Verify failed: …` summary with the reason.

### Shared adapter safety

The trusted renderer returns explicit target roots, allowlisted paths, native
bytes and a compatibility report. Before any multi-root write, the lifecycle
preflights roots and paths for conflicts, permissions, case collisions,
symlinks, unmanaged or modified files, and manifest compatibility. A conflict
rejects every planned write.

Compatibility is separate for **rendered**, **discovered**, **activated** and
**enforced**. Required unsupported semantics fail. Required degraded semantics
continue only when the adapter permits acknowledgement and `--accept-degraded`
is supplied. Codex uses that acknowledgement for standards and per-agent
capability degradation.

### Ownership and conflict protection

The installer records managed paths and SHA-256 hashes in a version 1 manifest
under each physical root. Existing files absent from that manifest are
unmanaged, even if their content resembles a toolkit file. It refuses to
overwrite unmanaged files or overwrite/remove modified managed files, reports
all conflicts and applies none of the planned changes. There is no `--force`.

In a verified disposable root, a modified managed file produced:

```text
0 change(s), 1 conflict(s)
CONFLICT agents/coordinator.agent.md: modified since installation
```

`status` and `verify` inspect recorded installed content; they do not determine
whether the remote source is newer or whether a harness loaded a component.

### Recovering from a modified managed file

1. Run `status` and identify the file marked `MODIFIED`.
2. Compare the file with the source, and preserve any local work in a backup or
   under your own source control.
3. Restore the file to its recorded content, move your version elsewhere and
   let the installer recreate the managed path, or intentionally keep the
   manual version and stop using the toolkit for that path.
4. Rerun the original install command, then run `verify`.

Do not edit a manifest to bypass ownership, and do not delete an entire
Copilot, Claude Code, Codex or home configuration directory.

### Recovering from an interrupted operation

1. Run `status`. A journalled operation appears as `PENDING <path>`, when the
   pending record is otherwise consistent. If needed, inspect the `pending`
   object in that physical root's `.agent-toolkit/manifest.json`; confirm its
   target path before recovery and do not modify its hashes.
2. Rerun the original non-dry-run `install` or `uninstall` command. The
   installer adopts a completed write/delete or discards a file that is still
   at its recorded pre-operation hash.
3. Run `status` and `verify` to confirm the pending entry is gone and the
   resulting installation is consistent.

If the destination no longer matches either recorded hash, the installer
fails safely. A captured error was:

```text
Interrupted operation conflict on target copilot at <root>: pending write agents/coordinator.agent.md. See docs/installation.md#recovering-from-an-interrupted-operation
```

Compare the file with its source and your backup. Restore or move the modified
file, then rerun. Never delete whole harness directories to clear a pending
entry. `--dry-run` does not reconcile pending writes.

### Recovering from a damaged manifest

1. Stop further installer runs and keep the physical target root unchanged.
2. Restore the latest trusted `manifest.json` from your backup, or recover an
   equivalent version 1 manifest that you independently validated.
3. Do not copy a manifest from a different physical root. Codex's two roots
   have separate ownership records.
4. Rerun `status`, resolve any reported modified or missing file, then rerun
   `verify`.

A captured damaged-manifest error was:

```text
ERROR: Invalid ownership manifest at <root>/.agent-toolkit/manifest.json: <parse error>. The installer will not modify this target until the manifest is repaired or restored. See docs/installation.md#recovering-from-a-damaged-manifest
```

If no trusted backup exists, seek maintainer guidance rather than hand-editing
hashes or deleting the whole configuration directory. The installer will not
modify a target with an invalid manifest.

The multi-root journal is per physical root. It provides idempotent recovery,
not a global filesystem transaction: an interruption can leave one Codex root
updated and another unchanged. Rerun reconciliation before further use.

## Upgrading from earlier versions

1. Run `status` and `verify` with the same scope and harness as the existing
   installation.
2. Resolve every `MODIFIED`, `MISSING` or `PENDING` result before updating.
3. Preview with the new installer and the original source options, then run
   the corresponding non-dry-run install.
4. Rerun `verify` and perform the harness-specific discovery checks.

Copilot-only installations made by v0.4.x or v0.5.x upgrade in place. Their
version 1 manifest remains compatible. Modified managed files block an update
until resolved. Removed toolkit components are deleted only when their files
remain unmodified.

Installing a second harness creates separate roots and manifests; ownership
never transfers between harnesses. On the next successful install, a
manifest can gain a `source` record containing the repository/ref, resolved
commit and installer version. An older installer that rewrites that manifest
can drop the unknown `source` record without changing file ownership.

Files installed before v1.0.0 can retain mode `0600`. The installer does not
change modes on existing unchanged files. To repair them, list the affected
managed content files with `status`, then run `chmod 644` on only those files.
The manifest itself remains private at `0600`.

## Verify installation and workflow policy separately

The [Stage 06 cross-harness record](verification/stage-06.md) documents
six-scope filesystem smoke coverage and remaining runtime gates. The
dependency-free smoke suite can be run from a checkout:

```bash
node --test tests/cross-harness-smoke.test.mjs
```

It checks dry-run, ownership, upgrade, verify, conflict prevention, uninstall
and generated harness assets. It does not prove model discovery, activation or
compliance. Run the repository's `npm ci` and `npm run check` gates separately
for maintainer validation.

New or modified `test(...)` and `it(...)` descriptions must start with
lowercase `should `.

## Confirm discovery in Copilot CLI

Start a fresh Copilot CLI session after installation:

```text
/agent
/skills list
/skills get azure-infrastructure
/instructions
```

`/agent` checks the three custom profiles; the skill commands check discovery
and locations; `/instructions` shows discovered applicability. Copilot CLI
1.0.129 discovery was observed in isolated user and project configurations.
Files being rendered or installed is still not proof that a model selects a
skill or agent.

## Confirm discovery in Claude Code

Claude Code runtime discovery and activation remain **unverified by this
project**. To inspect the current platform's documented configuration:

```text
/context all
/skills
/memory
/agents
```

- `/context all` shows custom agents and the Memory files/rules loaded into the
  session. Inspect the toolkit agent names and rules.
- `/skills` lists skills, and a toolkit skill can be invoked directly as
  `/architecture-readiness`.
- `/memory` opens the memory-file view; installed rules remain separate from
  `CLAUDE.md` and auto memory.
- `/agents` currently prints a reminder to ask Claude to manage subagents or
  edit the agent files directly; do not treat it as a complete runtime
  discovery list.

These instructions are based on current official Claude Code documentation:
[memory and rules](https://code.claude.com/docs/en/memory),
[skills](https://code.claude.com/docs/en/skills),
[subagents](https://code.claude.com/docs/en/sub-agents) and
[commands](https://code.claude.com/docs/en/commands), accessed 31 December
2026. They describe how to inspect configuration, not an observation from a
Claude CLI run in this project.

## Confirm discovery in Codex

Codex runtime discovery, delegation and skill selection remain **unverified by
this project**. In an isolated authenticated session:

1. Inspect custom-agent discovery and delegate one representative task.
2. Check `/skills` or explicitly invoke a toolkit skill with `$name`.
3. Inspect active `AGENTS.md` instruction sources.
4. Use matching and nonmatching path controls when manually adopting a
   reference standard.

The generated `INDEX.md` and `REFERENCE.md` files are never proof of automatic
standard activation. See [Codex adapter evidence](adapters/codex.md).

## Scope overlaps and limitations

- Personal and project instructions can apply in the same session; project
  instructions do not generally override personal ones.
- When a personal and project agent share an ID, the personal or project
  precedence is harness-specific and should be checked. Prefer one scope.
- Broad instruction globs can add guidance outside a task's immediate subject.
- Pruning removes only empty directories **below** each top-level allowlist
  directory: `agents/`, `skills/`, `instructions/`, `rules/` and
  `agent-toolkit/`. It never removes those top-level directories or the
  target root. A directory containing user files, including `.DS_Store`, is
  not empty and is kept. Pruning is best-effort and leaves at most empty
  directories if interrupted.
- Multi-root operations are recoverable but not globally atomic. Codex can
  leave one physical root updated and one unchanged after interruption.
- Do not run installers concurrently against the same or overlapping roots.
- Harness configuration roots must differ. Conflicting `COPILOT_HOME`,
  `CLAUDE_CONFIG_DIR` or `CODEX_HOME` resolutions are refused.
- `--ref` accepts a branch, a tag or a full 40-character commit SHA. Short
  SHAs are not supported.
- A recorded commit comes from GitHub's archive metadata and is informational;
  it is not a signature and does not verify the code's authenticity.
- Private GitHub archives and automatic behavioural verification are outside
  the installer's current guarantees.
- Filesystem verification does not establish runtime discovery, activation or
  enforcement. Claude Code and Codex runtime columns remain unverified.
- Codex agent metadata cannot enforce the canonical per-agent tool allowlist;
  parent sandbox and approval settings control enforcement.
- Codex project custom agents can be unavailable until the project is trusted.

## References

- [Copilot CLI custom agents](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/create-custom-agents-for-cli)
- [Copilot CLI agent skills](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills)
- [Copilot CLI custom instructions](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-custom-instructions)
- [Copilot CLI command reference](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference)
- [Claude Code memory and rules](https://code.claude.com/docs/en/memory)
- [Claude Code skills](https://code.claude.com/docs/en/skills)
- [Claude Code subagents](https://code.claude.com/docs/en/sub-agents)
- [Codex custom agents](https://learn.chatgpt.com/docs/agent-configuration/subagents)
- [Codex `AGENTS.md`](https://learn.chatgpt.com/docs/agent-configuration/agents-md)
- [Codex skills](https://learn.chatgpt.com/docs/build-skills)
