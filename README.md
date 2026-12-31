# Agent Toolkit — Coding Agents, Skills & Standards

Portable engineering guidance for **GitHub Copilot CLI**, **Claude Code** and
**OpenAI Codex**: custom coding agents, on-demand agent skills and modular
coding standards. Install at user or repository scope with a standalone
Node.js script—**no Git clone or npm dependencies required**.

The toolkit aims to improve code quality and agent behaviour without loading every rule into every task. The canonical components compile into native files for each supported harness.

## Quick start (no clone)

Requires Node.js 24 LTS or newer and the selected coding CLI for use after installation. Review the installer before running it. Contributors: see [docs/development.md](docs/development.md); `scripts/install.mjs` is generated from `src/`.

Download the installer:

```bash
curl -fsSL https://raw.githubusercontent.com/BraddlesUnravels/agent-toolkit/main/scripts/install.mjs -o install.mjs
```

Preview a **personal installation**:

```bash
node install.mjs install --scope user --dry-run
```

Install:

```bash
node install.mjs install --scope user
```

For a **specific repository**, supply its absolute path instead:

```bash
node install.mjs install --scope project --repo /absolute/path/to/project --dry-run
node install.mjs install --scope project --repo /absolute/path/to/project
```

The standalone installer downloads the current `main` branch of this public repository and selects only the supported toolkit files for installation. It does **not** require a release tag or a manually maintained commit SHA. To choose another source repository or revision, use `--github OWNER/REPO` and/or `--ref BRANCH_TAG_OR_SHA`. Private repositories are unsupported.

`--harness` defaults to `copilot`. Pass `--harness claude-code` for native
Claude agents, rules and skills. Pass `--harness codex` for Codex custom-agent
TOML, Agent Skills and standard references. Codex has no native path-glob
standard equivalent, so a Codex install additionally requires
`--accept-degraded`; it never modifies `AGENTS.md` automatically.

Already cloned the toolkit? Run `node scripts/install.mjs install --scope user` from your checkout; the installer uses the local sources when available.

## What's included

| Component | Purpose | Location |
| --- | --- | --- |
| **3 custom agents** | Coordinator, independent reviewer and application-security specialist | [`agents/`](agents/) |
| **6 agent skills** | Architecture readiness, engineering investigation, database change, SSR response verification, repository scaffolding and Azure infrastructure | [`skills/`](skills/) |
| **15 modular standards** | Engineering conventions covering code quality, TypeScript, APIs, database changes, security, testing, reliability and agent operation | [`standards/`](standards/) |
| **Installer** | User/project installation, dry-run, updates, integrity checks and uninstall | [`scripts/install.mjs`](scripts/install.mjs) |

### Design principles

- **Relevant context, not blanket instructions:** Use file-scoped instructions and on-demand skills where appropriate.
- **Agents only when justified:** Add a distinct agent for a real responsibility, authority, toolset or context boundary.
- **Preserve review independence:** Keep security, review and verification boundaries meaningful.
- **One canonical source:** Maintain agents and standards in directory-per-component form; compile them into harness-native files for installation.

See [authoring principles](AUTHORING_PRINCIPLES.md), the
[canonical format](docs/canonical-format.md) and the
[adapter architecture](docs/adapters/architecture.md). This material is
maintenance guidance, not an always-on runtime instruction.

The Application Security Engineer inherits the assessment tools available in
the selected harness rather than relying on a closed tool allowlist. It must
report browser-dependent checks as untested when no browser tooling is
available and must not use inherited write-capable tools to modify the candidate
application.

## Installation destinations

| Harness | Agents | Skills | Rules/instructions |
| --- | --- | --- | --- |
| Copilot user | `~/.copilot/agents/` | `~/.copilot/skills/` | `~/.copilot/instructions/` |
| Copilot project | `.github/agents/` | `.github/skills/` | `.github/instructions/` |
| Claude Code user | `~/.claude/agents/` | `~/.claude/skills/` | `~/.claude/rules/agent-toolkit/` |
| Claude Code project | `.claude/agents/` | `.claude/skills/` | `.claude/rules/agent-toolkit/` |
| Codex user | `$CODEX_HOME/agents/` | `~/.agents/skills/` | `$CODEX_HOME/agent-toolkit/` references |
| Codex project | `.codex/agents/` | `.agents/skills/` | `.codex/agent-toolkit/` references |

The installer respects `COPILOT_HOME`, `CLAUDE_CONFIG_DIR` and `CODEX_HOME` and
follows a symlinked configuration root to its physical directory. It refuses
equivalent harness roots. It does not overwrite `copilot-instructions.md`,
`CLAUDE.md`, `AGENTS.md`, `config.toml`, settings, credentials or permission
configuration.

Avoid installing the same instructions at both user and project scope without reviewing duplication: Copilot can combine applicable instructions from both scopes.

## Updates, verification and removal

Rerun the same installation command to fetch the latest toolkit sources:

```bash
node install.mjs install --scope user --dry-run
node install.mjs install --scope user
```

To update the **installer itself**, download `install.mjs` again from `main`. A Git clone is not required.

Inspect the installed-file status or check integrity:

```bash
node install.mjs status --scope user
node install.mjs verify --scope user
```

Preview and uninstall toolkit-owned files:

```bash
node install.mjs uninstall --scope user --dry-run
node install.mjs uninstall --scope user
```

For project scope, replace `--scope user` with `--scope project --repo /absolute/path/to/project`.

### Safety and ownership

The installer refuses to overwrite existing unmanaged or locally modified files. It records managed destination paths and content hashes in `.agent-toolkit/manifest.json` under the selected Copilot configuration directory. Updates and uninstall operate on tracked files, preserving files owned by someone else. An installation preview does not change files.

The common lifecycle validates explicit target sets before writing and supports
adapter tests with more than one physical root. It protects `AGENTS.md`,
`CLAUDE.md`, settings, symlinked managed paths and per-root ownership manifests.
Interrupted multi-root operations are recoverable on rerun, but are not a global
filesystem transaction.

The installer checks source frontmatter and managed paths; it does not prove that GitHub Copilot will automatically select or load every component. If a conflicting custom agent or instruction already exists, review it before removing or replacing it. Do not run multiple installers concurrently.

## Check discovery in Copilot CLI

Start a fresh Copilot CLI session after installation and check:

1. `/agent` — the three custom agent profiles.
2. `/skills list` and `/skills get azure-infrastructure` — skill discovery and locations.
3. `/instructions` — modular instructions and their applicability.

These checks distinguish *files installed* from *components discovered*. Automatic agent delegation or task-specific instruction activation requires behavioural verification and may depend on the installed Copilot CLI version.

## Repository guidance

- Source files under `agents/<id>/AGENT.md`, `standards/<id>/STANDARD.md` and
  `skills/<name>/SKILL.md` are authoritative; do not edit installed copies and
  expect those edits to persist through updates.
- Preserve approved component content and avoid adding agents or globally loaded instructions without a clear benefit.
- See [installation documentation](docs/installation.md) and [activation matrix](docs/activation-matrix.md) for further context. Confirm platform-specific details against your installed Copilot CLI version.

**Current support:** GitHub Copilot CLI, Claude Code and OpenAI Codex. Codex
standard references require manual `AGENTS.md` opt-in and runtime discovery
remains separately verifiable.

## License

Licensed under the [MIT License](LICENCE.md).