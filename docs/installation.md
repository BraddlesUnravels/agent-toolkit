# Installation — GitHub Copilot CLI

Install the [Agent Toolkit](../README.md) as native GitHub Copilot CLI agents, skills and path-specific instructions. The installer is a single Node.js script; it supports user and project scope, local or public-GitHub sources, previews, repeatable updates and managed removal.

`--harness` selects the renderer. It defaults to `copilot`; `--harness copilot`
is explicit but otherwise identical. `claude-code` and `codex` currently fail
closed as unsupported adapters. Installation never targets several harnesses
implicitly.

## Requirements

- **Node.js 24 LTS or newer** to run the installer.
- **GitHub Copilot CLI** to use the installed components (the installer does not install Copilot CLI).
- A network connection for standalone remote installation, or a complete local toolkit checkout.

No npm dependencies, Git clone, GitHub Release or fixed commit SHA are needed for the **public-repository remote workflow**. Review third-party scripts before executing them.

## Quick start — without cloning the repository

Download the installer from the current `main` branch:

```bash
curl -fsSL https://raw.githubusercontent.com/BraddlesUnravels/agent-toolkit/main/scripts/install.mjs -o install.mjs
```

Preview user-scope installation:

```bash
node install.mjs install --scope user --dry-run
```

Install:

```bash
node install.mjs install --scope user
```

The standalone script automatically retrieves the latest `main` branch archive
from this public GitHub repository and compiles its canonical agents, standards
and skills. **The archive contains the repository snapshot**, but it is data:
the installer never imports or executes repository scripts from it. Only
adapter-rendered native component files are written to Copilot destinations. No
manual SHA maintenance is required.

The installer itself is **not self-updating**. Download `install.mjs` again when the installer's code changes; rerunning an already downloaded copy updates the toolkit content it fetches.

### Project-scope installation

Use an existing target directory, specified by its **absolute path**:

```bash
node install.mjs install --scope project --repo /absolute/path/to/my-project --dry-run
node install.mjs install --scope project --repo /absolute/path/to/my-project
```

This installs into `/absolute/path/to/my-project/.github/`. The command does not require the target directory to be a Git repository, but committing those generated files is the consuming project's decision.

### Use a local toolkit checkout

From the toolkit repository:

```bash
node scripts/install.mjs install --scope user --dry-run
node scripts/install.mjs install --scope user
```

When the script finds `agents/`, `standards/` and `skills/` next to its parent
directory, it compiles those local sources. Otherwise it uses the remote source.
To **force remote mode**, supply `--github` or `--ref`.

### Override the remote source

The default is `BraddlesUnravels/agent-toolkit` at `main`. Other public repositories/branches or a tag can be specified:

```bash
node install.mjs install --scope user --github OWNER/REPO --ref main --dry-run
```

`--github OWNER/REPO` and `--ref BRANCH_OR_TAG` are optional **install-only** arguments. A branch follows its latest pushed state; a tag is useful for reproducible releases. The current remote implementation uses GitHub's public branch/tag archive URL, **not GitHub REST API requests**, and does not attach an authentication token. Private repository installation is not supported by this remote path.

## What gets installed

The compiler requires the Stage 01 live inventory of three agents, 15 standards
and six skills. The Copilot adapter keeps the baseline native relative layout;
canonical source paths are different:

| Component | User scope | Project scope |
| --- | --- | --- |
| Agents | `<COPILOT_HOME>/agents/*.agent.md` | `<repo>/.github/agents/*.agent.md` |
| Skills | `<COPILOT_HOME>/skills/<name>/SKILL.md` | `<repo>/.github/skills/<name>/SKILL.md` |
| Instructions | `<COPILOT_HOME>/instructions/**/*.instructions.md` | `<repo>/.github/instructions/**/*.instructions.md` |
| Installer ownership | `<COPILOT_HOME>/.agent-toolkit/manifest.json` | `<repo>/.github/.agent-toolkit/manifest.json` |

`<COPILOT_HOME>` is the value of `COPILOT_HOME` if set, otherwise `~/.copilot`. The installer resolves symlinks at the installation **root** to their physical directory (including an external drive), while rejecting symlinks **inside** managed destination paths. A broken root symlink is an error.

The installer does **not** install canonical `AGENT.md`/`STANDARD.md` source
files, `AUTHORING_PRINCIPLES.md`, other docs, `README.md`, the installer itself,
or overwrite/create `copilot-instructions.md`. It does not manage CLI
credentials, `AGENTS.md`, `CLAUDE.md`, settings, MCP servers, hooks, permissions
or sessions.

## Inspect, update, verify and uninstall

All lifecycle commands use the same `--scope` and (for project scope) `--repo`.

| Operation | Example |
| --- | --- |
| Preview install/update | `node install.mjs install --scope user --dry-run` |
| Install/update | `node install.mjs install --scope user` |
| Explicit Copilot selection | `node install.mjs install --scope user --harness copilot` |
| Report managed-file status | `node install.mjs status --scope user` |
| Check managed-file integrity | `node install.mjs verify --scope user` |
| Preview removal | `node install.mjs uninstall --scope user --dry-run` |
| Remove owned files | `node install.mjs uninstall --scope user` |
| Print CLI usage | `node install.mjs --help` |

Installation is **idempotent**: unchanged managed files are skipped. Rerun `install` after a source update. Files previously owned by the installer but absent from the selected source are scheduled for removal, provided their contents remain unchanged.

### Shared adapter safety

The trusted renderer returns explicit target roots, allowlisted relative paths,
native bytes/resources and a compatibility report. Before any multi-target
write, the lifecycle resolves and checks all roots and all paths for
permissions, case collisions, symlinks, unmanaged/modified ownership and
incompatible manifests. One conflict rejects every planned write.

Compatibility is reported separately for render, discovery, activation and
enforcement. Required unsupported semantics fail. Required degraded semantics
can proceed only when the adapter explicitly permits acknowledgement and the
caller passes:

```bash
node install.mjs install --scope user --accept-degraded
```

Copilot currently has no required degraded or unsupported semantics, so normal
commands do not need this flag. `--accept-degraded` is install-only.

### Ownership and conflict protection

The installer records managed paths and SHA-256 hashes in its local ownership manifest. Existing files not recorded there are **unmanaged**, even if their content resembles a source file. The installer refuses to overwrite unmanaged files or overwrite/remove locally modified managed files; it reports conflicts and applies **none of the planned changes**. There is no `--force` flag.

When a conflict occurs, compare the local file with the toolkit source. Preserve or back up user modifications before manually removing a conflicting file, then rerun the preview. Do **not** hand-edit the manifest to bypass conflicts.

An interrupted operation is recorded as pending and can be reconciled on the next non-dry-run invocation. Rerun without `--dry-run` to attempt recovery. Do not run multiple installer instances simultaneously or modify their targets during installation.

The multi-target journal is per physical root. It provides idempotent recovery,
not a global transaction: an interruption can leave one root updated and
another unchanged. A rerun reconciles completed journals before continuing.

`status` and `verify` inspect **recorded installed content**; they do not prove that the current remote branch is newer or that Copilot has loaded the files. `verify` returns a failure status for missing/modified managed files or an empty/pending installation.

## Confirm discovery in Copilot CLI

Start a new Copilot CLI session in a consuming project. Use:

```bash
copilot version
copilot skill list
copilot instruction list
```

In an interactive session:

- `/agent` — check the three agent profiles.
- `/skills list`, then `/skills get azure-infrastructure` — check the skills and their source locations.
- `/instructions` — inspect discovered instruction files and enabled state.

After updating an instruction file, start a new session (or resume one after exiting). For skill changes in an existing session, use `/skills reload`.

**Installed ≠ discovered ≠ applied ≠ automatically invoked.** Use [the activation matrix](activation-matrix.md) and representative tasks to assess instruction applicability and skill/agent routing. Copilot's decision to invoke an eligible agent or skill is not deterministic.

## Scope overlaps and limitations

- Personal and project instructions can both apply in one session; **project instructions do not generally override personal instructions**. Installing the toolkit at both scopes may increase prompt context or create conflicting guidance.
- When a personal and project agent share a filename-derived ID, the **personal agent takes precedence**.
- Some instruction globs deliberately match broad code categories, not just relevant task semantics. The activation matrix documents their actual coverage and known pattern issues.
- Frontmatter validation checks required fields and nonempty `applyTo` entries; it does not establish the semantic correctness of a glob or prove runtime activation.
- Canonical metadata validation rejects unknown or contradictory fields before
  Copilot rendering. Copilot `applyTo` exists only in generated output.
- Private GitHub archives, concurrent destination modification and automatic behavioural verification are outside this installer's current guarantees.

## References

- [Copilot CLI custom agents](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/create-custom-agents-for-cli)
- [Copilot CLI agent skills](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills)
- [Copilot CLI custom instructions](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-custom-instructions)
- [Copilot CLI command reference](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference)
